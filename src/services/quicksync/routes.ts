/** Mounted at /api/quicksync behind requireRole('seller', 'admin'). */
import crypto from 'crypto';
import express from 'express';
import { poolProxy, getActiveDatabaseInfo, isDatabaseConfigured } from '../../db/index';
import { DatasheetService } from '../datasheet.service';
import type { Product } from '../../types';
import { normalizeSellerId } from '../../utils/seller';
import { QUICKSYNC_SCHEMA } from './schema';
import type { Platform } from './channel';
import { channels, createChannelForSellerCredentials, type Channel } from './registry';
import { pushProducts, importProducts, emptyResult, SyncResult, SyncStore } from './sync';
import {
  PLATFORM_CREDENTIAL_FIELDS,
  encryptSecrets,
  isCredentialEncryptionPersistent,
  resolveStoredRow,
  sanitizeAndMergeCredentialInput,
  type ResolvedSellerCredential,
  type StoredSellerCredentialRow,
} from './credentials';

const BATCH = 5; // small enough to finish inside the 30s serverless limit

const query = (sql: string, params: unknown[] = []) => (poolProxy as any).query(sql, params);

let schemaReady: Promise<unknown> | null = null;
function ensureSchema() {
  schemaReady ??= query(QUICKSYNC_SCHEMA).catch((err: unknown) => {
    schemaReady = null;
    throw err;
  });
  return schemaReady;
}

const isPlatform = (v: string): v is Platform => Object.prototype.hasOwnProperty.call(channels, v);

/**
 * Sellers are ALWAYS strictly isolated to their own keys & products.
 * Admins use platform env-level keys by default, or their own seller-level keys when `?scope=seller` (or body.scope === 'seller') is passed.
 */
function resolveScope(req: any): { scope: 'seller' | 'admin'; sellerId: string | null } {
  const actor = req.authUser;
  const role = actor?.role;
  const actorId = normalizeSellerId(actor?.sub || '');
  if (role === 'seller') {
    return { scope: 'seller', sellerId: actorId };
  }
  const requestedScope = String(req.query?.scope || req.body?.scope || '').trim().toLowerCase();
  if (requestedScope === 'seller') {
    return { scope: 'seller', sellerId: actorId };
  }
  return { scope: 'admin', sellerId: null };
}

async function connectionId(platform: Platform, channel: Channel, ownerSellerId: string | null): Promise<string> {
  const { account } = channel.config();
  const id = ownerSellerId ? `seller:${ownerSellerId}:${platform}:${account}` : `${platform}:${account}`;
  await query(
    `INSERT INTO qs_connections(id, platform, display_name, seller_id)
     VALUES($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET seller_id = COALESCE(qs_connections.seller_id, EXCLUDED.seller_id)`,
    [id, platform, account || platform, ownerSellerId]
  );
  return id;
}

function makeStore(connection: string): SyncStore {
  return {
    async getMapping(productId) {
      const r = await query(
        'SELECT external_id, last_quantity, updated_at FROM qs_entity_mappings WHERE connection_id=$1 AND internal_id=$2',
        [connection, productId]
      );
      return r.rows[0] ? { externalId: r.rows[0].external_id, lastQuantity: r.rows[0].last_quantity, updatedAt: new Date(r.rows[0].updated_at) } : null;
    },
    async saveMapping(productId, externalId, lastQuantity) {
      await query(
        `INSERT INTO qs_entity_mappings(connection_id, internal_id, external_id, last_quantity)
         VALUES($1,$2,$3,$4)
         ON CONFLICT (connection_id, internal_id)
         DO UPDATE SET external_id=$3, last_quantity=$4, updated_at=now()`,
        [connection, productId, externalId, lastQuantity]
      );
    },
    async closeConflict(productId) {
      await query(
        `UPDATE qs_sync_conflicts SET status='resolved', resolution='values_matched', resolved_at=now()
         WHERE connection_id=$1 AND internal_id=$2 AND status='open'`,
        [connection, productId]
      );
    },
    async openConflict(productId, sku, internal, external) {
      await query(
        `INSERT INTO qs_sync_conflicts(id, connection_id, internal_id, sku, internal_value, external_value)
         VALUES($1,$2,$3,$4,$5,$6)
         ON CONFLICT (connection_id, internal_id) WHERE status = 'open'
         DO UPDATE SET internal_value=$5, external_value=$6`,
        [crypto.randomUUID(), connection, productId, sku, internal, external]
      );
    },
  };
}

async function loadProducts(): Promise<Product[]> {
  await DatasheetService.syncProductsFromPostgreSQLIfNeeded(0, true);
  const { items } = DatasheetService.listRecords('products', undefined, undefined, 1, Number.MAX_SAFE_INTEGER);
  return [...(items as Product[])].sort((a, b) => a.id.localeCompare(b.id));
}

async function loadSellerCredential(sellerId: string, platform: Platform): Promise<ResolvedSellerCredential> {
  const r = await query(
    `SELECT seller_id, platform, config_json, secrets_enc, key_hints_json, updated_at
     FROM qs_seller_credentials
     WHERE seller_id = $1 AND platform = $2`,
    [sellerId, platform]
  );
  return resolveStoredRow(platform, sellerId, (r.rows[0] as StoredSellerCredentialRow) || null);
}

async function loadAllSellerCredentials(sellerId: string): Promise<Record<Platform, ResolvedSellerCredential>> {
  const r = await query(
    `SELECT seller_id, platform, config_json, secrets_enc, key_hints_json, updated_at
     FROM qs_seller_credentials
     WHERE seller_id = $1`,
    [sellerId]
  );
  const byPlatform = new Map<string, StoredSellerCredentialRow>();
  for (const row of r.rows as StoredSellerCredentialRow[]) {
    byPlatform.set(row.platform, row);
  }
  return {
    shopify: resolveStoredRow('shopify', sellerId, byPlatform.get('shopify') || null),
    woocommerce: resolveStoredRow('woocommerce', sellerId, byPlatform.get('woocommerce') || null),
    amazon: resolveStoredRow('amazon', sellerId, byPlatform.get('amazon') || null),
    flipkart: resolveStoredRow('flipkart', sellerId, byPlatform.get('flipkart') || null),
  };
}

function assertWritten() {
  const status = DatasheetService.getLastWriteStatus();
  if (!status.synced && getActiveDatabaseInfo().isPrimaryConfigured) {
    throw new Error(status.error || 'Database write failed');
  }
}

export function createQuickSyncRouter(onCatalogChange: (action: 'created' | 'stock-updated', id: string) => void) {
  const router = express.Router();

  const getMissingEnv = (platform: string): string[] => {
    const has = (k: string) => Boolean((process.env[k] || '').trim());
    if (platform === 'shopify') {
      const missing: string[] = [];
      const domain = (process.env.SHOPIFY_STORE_DOMAIN || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain)) {
        missing.push(domain ? 'SHOPIFY_STORE_DOMAIN (must end with .myshopify.com)' : 'SHOPIFY_STORE_DOMAIN');
      }
      if (!has('SHOPIFY_ACCESS_TOKEN') && !(has('SHOPIFY_CLIENT_ID') && has('SHOPIFY_CLIENT_SECRET'))) {
        missing.push('SHOPIFY_ACCESS_TOKEN (or SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET)');
      }
      return missing;
    }
    if (platform === 'woocommerce') {
      const missing: string[] = [];
      const url = (process.env.WOOCOMMERCE_URL || '').trim();
      if (!/^https:\/\//.test(url)) {
        missing.push(url ? 'WOOCOMMERCE_URL (must start with https://)' : 'WOOCOMMERCE_URL');
      }
      if (!has('WOOCOMMERCE_CONSUMER_KEY')) missing.push('WOOCOMMERCE_CONSUMER_KEY');
      if (!has('WOOCOMMERCE_CONSUMER_SECRET')) missing.push('WOOCOMMERCE_CONSUMER_SECRET');
      return missing;
    }
    if (platform === 'amazon') {
      return ['AMAZON_SELLER_ID', 'AMAZON_LWA_CLIENT_ID', 'AMAZON_LWA_CLIENT_SECRET', 'AMAZON_REFRESH_TOKEN'].filter((k) => !has(k));
    }
    if (platform === 'flipkart') {
      return ['FLIPKART_APP_ID', 'FLIPKART_APP_SECRET'].filter((k) => !has(k));
    }
    return [];
  };

  router.get('/status', async (req: any, res) => {
    const dbReady = isDatabaseConfigured();
    res.setHeader('X-QuickSync-Db', dbReady ? 'configured' : 'unconfigured');
    res.setHeader('X-QuickSync-Encryption', isCredentialEncryptionPersistent() ? 'persistent' : 'ephemeral');
    const { scope, sellerId } = resolveScope(req);

    if (scope === 'seller' && sellerId) {
      let creds: Record<Platform, ResolvedSellerCredential> | null = null;
      if (dbReady) {
        try {
          await ensureSchema();
          creds = await loadAllSellerCredentials(sellerId);
        } catch (err: any) {
          console.error('[QuickSync] seller status error:', err?.message || err);
        }
      }
      return res.json(
        (Object.keys(channels) as Platform[]).map((platform) => {
          const base = channels[platform];
          const cred = creds?.[platform] || resolveStoredRow(platform, sellerId, null);
          const channel = createChannelForSellerCredentials(cred);
          return {
            platform,
            label: base.label,
            configured: cred.configured,
            canCreate: Boolean(base.api.createProduct),
            pricesEnabled: channel.rules().priceRate !== null,
            keySource: 'seller',
            needsReentry: cred.needsReentry,
            missingFields: cred.missingFields,
            config: cred.config,
            secretHints: cred.hints,
            fields: PLATFORM_CREDENTIAL_FIELDS[platform],
            updatedAt: cred.updatedAt,
            encryptionPersistent: isCredentialEncryptionPersistent(),
          };
        })
      );
    }

    // Admin platform-level env status (unchanged behavior)
    res.json(
      Object.entries(channels).map(([platform, c]) => {
        const configured = c.config().configured;
        return {
          platform,
          label: c.label,
          configured,
          canCreate: Boolean(c.api.createProduct),
          pricesEnabled: c.rules().priceRate !== null,
          keySource: 'env',
          missingEnv: configured ? [] : getMissingEnv(platform),
        };
      })
    );
  });

  router.use(async (req, res, next) => {
    if (!isDatabaseConfigured()) {
      if (req.method === 'GET' && (req.path === '/jobs' || req.path === '/conflicts' || req.path === '/credentials')) {
        return res.json(req.path === '/credentials' ? {} : []);
      }
      return res.status(503).json({ message: 'QuickSync needs a configured PostgreSQL connection.' });
    }
    // Sync state must be durable; refuse to run without PostgreSQL.
    try {
      await ensureSchema();
      next();
    } catch (err: any) {
      console.error('[QuickSync] schema error:', err?.message || err);
      res.status(503).json({ message: 'QuickSync needs a working PostgreSQL connection.' });
    }
  });

  /** Returns sanitized credential metadata (NEVER raw secret values) for the authenticated seller. */
  router.get('/credentials', async (req: any, res) => {
    const { sellerId } = resolveScope(req);
    const targetSellerId = sellerId || normalizeSellerId(req.authUser?.sub || '');
    if (!targetSellerId) return res.status(401).json({ message: 'Authentication required.' });
    try {
      const creds = await loadAllSellerCredentials(targetSellerId);
      const out: Record<string, unknown> = {};
      for (const platform of Object.keys(channels) as Platform[]) {
        const cred = creds[platform];
        out[platform] = {
          platform,
          label: channels[platform].label,
          configured: cred.configured,
          needsReentry: cred.needsReentry,
          missingFields: cred.missingFields,
          config: cred.config,
          secretHints: cred.hints,
          fields: PLATFORM_CREDENTIAL_FIELDS[platform],
          updatedAt: cred.updatedAt,
          encryptionPersistent: isCredentialEncryptionPersistent(),
        };
      }
      res.json(out);
    } catch (err: any) {
      console.error('[QuickSync] load credentials failed:', err?.message || err);
      res.status(500).json({ message: 'Could not load marketplace credentials.' });
    }
  });

  /** Saves encrypted marketplace API keys for the authenticated seller (or admin in seller mode). */
  router.put('/credentials/:platform', async (req: any, res) => {
    const platform = req.params.platform;
    if (!isPlatform(platform)) return res.status(404).json({ message: 'Unknown platform' });
    const targetSellerId = normalizeSellerId(req.authUser?.sub || '');
    if (!targetSellerId) return res.status(401).json({ message: 'Authentication required.' });

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ message: 'Invalid credentials payload.' });
    }

    try {
      const existing = await loadSellerCredential(targetSellerId, platform);
      const merged = sanitizeAndMergeCredentialInput(
        platform,
        body as Record<string, unknown>,
        existing.config,
        existing.secrets
      );
      if (merged.error || !merged.config || !merged.secrets || !merged.hints) {
        return res.status(400).json({ message: merged.error || 'Invalid credentials.' });
      }

      const secretsEnc = encryptSecrets(merged.secrets);
      const saved = await query(
        `INSERT INTO qs_seller_credentials(seller_id, platform, config_json, secrets_enc, key_hints_json, updated_at)
         VALUES($1, $2, $3, $4, $5, now())
         ON CONFLICT (seller_id, platform)
         DO UPDATE SET config_json = $3, secrets_enc = $4, key_hints_json = $5, updated_at = now()
         RETURNING seller_id, platform, config_json, secrets_enc, key_hints_json, updated_at`,
        [targetSellerId, platform, JSON.stringify(merged.config), secretsEnc, JSON.stringify(merged.hints)]
      );

      const resolved = resolveStoredRow(platform, targetSellerId, saved.rows[0] as StoredSellerCredentialRow);
      const channel = createChannelForSellerCredentials(resolved);
      res.json({
        success: true,
        platform,
        label: channels[platform].label,
        configured: resolved.configured,
        pricesEnabled: channel.rules().priceRate !== null,
        config: resolved.config,
        secretHints: resolved.hints,
        updatedAt: resolved.updatedAt,
        encryptionPersistent: isCredentialEncryptionPersistent(),
        message: `${channels[platform].label} API keys saved. QuickSync is now enabled.`,
      });
    } catch (err: any) {
      console.error('[QuickSync] save credentials failed:', err?.message || err);
      res.status(500).json({ message: 'Could not save marketplace credentials.' });
    }
  });

  /** Removes saved marketplace API keys for the authenticated seller. */
  router.delete('/credentials/:platform', async (req: any, res) => {
    const platform = req.params.platform;
    if (!isPlatform(platform)) return res.status(404).json({ message: 'Unknown platform' });
    const targetSellerId = normalizeSellerId(req.authUser?.sub || '');
    if (!targetSellerId) return res.status(401).json({ message: 'Authentication required.' });

    try {
      await query(
        'DELETE FROM qs_seller_credentials WHERE seller_id = $1 AND platform = $2',
        [targetSellerId, platform]
      );
      res.json({
        success: true,
        platform,
        message: `${channels[platform].label} API keys disconnected.`,
      });
    } catch (err: any) {
      console.error('[QuickSync] delete credentials failed:', err?.message || err);
      res.status(500).json({ message: 'Could not remove marketplace credentials.' });
    }
  });

  router.get('/jobs', async (req: any, res) => {
    const { scope, sellerId } = resolveScope(req);
    const r =
      scope === 'seller' && sellerId
        ? await query(
            'SELECT id, platform, direction, status, processed_items, failed_items, error_summary, created_at FROM qs_sync_jobs WHERE seller_id = $1 ORDER BY created_at DESC LIMIT 20',
            [sellerId]
          ).catch(() => null)
        : await query(
            'SELECT id, platform, direction, status, processed_items, failed_items, error_summary, created_at FROM qs_sync_jobs WHERE seller_id IS NULL ORDER BY created_at DESC LIMIT 20'
          ).catch(() => null);
    r ? res.json(r.rows) : res.status(503).json({ message: 'Could not load sync history' });
  });

  /** Runs one batch. The client repeats with `next` until it is null. */
  router.post('/:platform/sync', async (req: any, res) => {
    const platform = req.params.platform;
    if (!isPlatform(platform)) return res.status(404).json({ message: 'Unknown platform' });
    const { direction, cursor, dryRun = true } = req.body || {};
    if (direction !== 'push' && direction !== 'import') {
      return res.status(400).json({ message: 'direction must be "push" or "import"' });
    }

    const { scope, sellerId } = resolveScope(req);
    let channel: Channel;
    if (scope === 'seller' && sellerId) {
      const cred = await loadSellerCredential(sellerId, platform);
      if (cred.needsReentry) {
        return res.status(409).json({
          message: `Your saved ${channels[platform].label} keys could not be decrypted after a server restart. Please re-enter and save them.`,
        });
      }
      if (!cred.configured) {
        return res.status(409).json({
          message: `Submit your ${channels[platform].label} API keys first to enable QuickSync.`,
        });
      }
      channel = createChannelForSellerCredentials(cred);
    } else {
      channel = channels[platform];
      if (!channel.config().configured) {
        return res.status(409).json({ message: `${channel.label} credentials are not configured on the server.` });
      }
    }

    try {
      const store = makeStore(await connectionId(platform, channel, scope === 'seller' ? sellerId : null));
      const allProducts = await loadProducts();
      const targetProducts =
        scope === 'seller' && sellerId
          ? allProducts.filter((p) => normalizeSellerId(p.sellerId) === sellerId)
          : allProducts;
      let result: SyncResult = emptyResult();
      let next: string | null = null;

      if (direction === 'push') {
        if (scope === 'seller' && targetProducts.length === 0) {
          return res.json({
            ...emptyResult(),
            changes: ['No products found under your seller account to push.'],
            next: null,
          });
        }
        const offset = Math.max(0, Number(cursor) || 0);
        result = await pushProducts(
          targetProducts.slice(offset, offset + BATCH),
          targetProducts,
          channel.api,
          channel.rules(),
          store,
          dryRun !== false
        );
        if (offset + BATCH < targetProducts.length) next = String(offset + BATCH);
      } else {
        const page = await channel.api.list(typeof cursor === 'string' ? cursor : undefined);
        result = await importProducts(
          page.items,
          {
            label: channel.label,
            priceRate: channel.rules().priceRate,
            sellerId: scope === 'seller' && sellerId ? sellerId : 'user_seller',
          },
          allProducts,
          async (data) => {
            const created = (await DatasheetService.createRecordAsync('products', data)) as Product;
            assertWritten();
            onCatalogChange('created', created.id);
            return created;
          },
          store,
          dryRun !== false
        );
        next = page.nextCursor;
      }

      if (dryRun === false) {
        await query(
          `INSERT INTO qs_sync_jobs(id, platform, direction, status, processed_items, failed_items, error_summary, requested_by, seller_id)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            crypto.randomUUID(),
            platform,
            direction,
            result.failed ? (result.processed ? 'partial' : 'failed') : 'succeeded',
            result.processed,
            result.failed,
            result.errors.join('\n').slice(0, 2000) || null,
            req.authUser?.sub || null,
            scope === 'seller' ? sellerId : null,
          ]
        );
      }
      res.json({ ...result, next });
    } catch (err: any) {
      console.error('[QuickSync] sync failed:', err?.message || err);
      res.status(502).json({ message: err?.message || 'Sync failed' });
    }
  });

  router.get('/conflicts', async (req: any, res) => {
    const { scope, sellerId } = resolveScope(req);
    const r =
      scope === 'seller' && sellerId
        ? await query(
            `SELECT k.id, k.connection_id, k.internal_id, k.sku, k.internal_value, k.external_value, k.created_at
             FROM qs_sync_conflicts k
             JOIN qs_connections c ON c.id = k.connection_id
             WHERE k.status = 'open' AND c.seller_id = $1
             ORDER BY k.created_at DESC
             LIMIT 100`,
            [sellerId]
          ).catch(() => null)
        : await query(
            `SELECT k.id, k.connection_id, k.internal_id, k.sku, k.internal_value, k.external_value, k.created_at
             FROM qs_sync_conflicts k
             JOIN qs_connections c ON c.id = k.connection_id
             WHERE k.status = 'open' AND c.seller_id IS NULL
             ORDER BY k.created_at DESC
             LIMIT 100`
          ).catch(() => null);
    r ? res.json(r.rows) : res.status(503).json({ message: 'Could not load conflicts' });
  });

  router.post('/conflicts/:id/resolve', async (req: any, res) => {
    const { resolution } = req.body || {};
    if (resolution !== 'keep_internal' && resolution !== 'accept_external') {
      return res.status(400).json({ message: 'Invalid resolution' });
    }
    const { scope, sellerId } = resolveScope(req);
    try {
      const r = await query(
        `SELECT k.*, c.platform AS conn_platform, c.seller_id AS conn_seller_id
         FROM qs_sync_conflicts k
         JOIN qs_connections c ON c.id = k.connection_id
         WHERE k.id = $1 AND k.status = 'open'`,
        [req.params.id]
      );
      const conflict = r.rows[0];
      if (!conflict) return res.status(404).json({ message: 'Open conflict not found' });

      if (scope === 'seller' && conflict.conn_seller_id !== sellerId) {
        return res.status(403).json({ message: 'Forbidden: you can only resolve your own sync conflicts.' });
      }
      if (scope === 'admin' && conflict.conn_seller_id) {
        return res.status(403).json({ message: 'Forbidden: seller-owned conflicts must be resolved by the owning seller.' });
      }

      const platform = String(conflict.conn_platform || String(conflict.connection_id).split(':')[0]);
      if (!isPlatform(platform)) return res.status(409).json({ message: 'Unknown platform' });

      let channel: Channel;
      if (conflict.conn_seller_id) {
        const cred = await loadSellerCredential(conflict.conn_seller_id, platform);
        if (!cred.configured) {
          return res.status(409).json({ message: `Reconnect your ${channels[platform].label} API keys before resolving this conflict.` });
        }
        channel = createChannelForSellerCredentials(cred);
      } else {
        channel = channels[platform];
      }

      // Read channel again: the number stored with the conflict may be out of date.
      const mapping = await makeStore(conflict.connection_id).getMapping(conflict.internal_id);
      const live = mapping ? (await channel.api.getItem(mapping.externalId))?.available : null;
      if (live == null) return res.status(409).json({ message: 'Could not read current channel stock' });

      if (resolution === 'accept_external') {
        await DatasheetService.syncProductsFromPostgreSQLIfNeeded(0, true);
        const existingProd = DatasheetService.getRecord('products', conflict.internal_id) as Product | null;
        if (!existingProd) return res.status(404).json({ message: 'Product no longer exists' });
        if (scope === 'seller' && sellerId && normalizeSellerId(existingProd.sellerId) !== sellerId) {
          return res.status(403).json({ message: 'Forbidden: cannot modify another seller product.' });
        }
        const updated = await DatasheetService.updateRecordAsync('products', conflict.internal_id, {
          stock: Math.max(0, live),
        });
        if (!updated) return res.status(404).json({ message: 'Product no longer exists' });
        assertWritten();
        onCatalogChange('stock-updated', conflict.internal_id);
      }
      // Either way the channel's value is now "seen". With keep_internal the next push overwrites it.
      await query(
        `UPDATE qs_entity_mappings SET last_quantity=$3, updated_at=now() WHERE connection_id=$1 AND internal_id=$2`,
        [conflict.connection_id, conflict.internal_id, live]
      );
      await query(
        `UPDATE qs_sync_conflicts SET status='resolved', resolution=$2, resolved_by=$3, resolved_at=now() WHERE id=$1`,
        [conflict.id, resolution, req.authUser?.sub || null]
      );
      res.json({ success: true });
    } catch (err: any) {
      console.error('[QuickSync] resolve failed:', err?.message || err);
      res.status(500).json({ message: 'Could not resolve the conflict' });
    }
  });

  return router;
}
