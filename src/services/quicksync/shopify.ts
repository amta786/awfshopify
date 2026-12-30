/** Minimal Shopify Admin GraphQL client for QuickSync. Server-side only. */
import crypto from 'crypto';
import type { ChannelApi, ChannelItem } from './channel';

export interface ShopifyConfig {
  domain: string;
  token: string;
  clientId: string;
  clientSecret: string;
  locationId?: string;
  apiVersion?: string;
  configured: boolean;
}

export interface ShopifyVariant extends ChannelItem {
  productId: string;
  inventoryItemId: string;
}

export function normalizeShopifyStoreDomain(raw?: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
}

export function shopifyConfig(): ShopifyConfig {
  const domain = normalizeShopifyStoreDomain(process.env.SHOPIFY_STORE_DOMAIN);
  const token = (process.env.SHOPIFY_ACCESS_TOKEN || '').trim();
  const clientId = (process.env.SHOPIFY_CLIENT_ID || '').trim();
  const clientSecret = (process.env.SHOPIFY_CLIENT_SECRET || '').trim();
  const locationId = (process.env.SHOPIFY_LOCATION_ID || '').trim() || undefined;
  const apiVersion = (process.env.SHOPIFY_API_VERSION || '2026-10').trim();
  const configured =
    /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain) && Boolean(token || (clientId && clientSecret));
  return { domain, token, clientId, clientSecret, locationId, apiVersion, configured };
}

const tokenCache = new Map<string, { value: string; expiresAt: number }>();
const locationCache = new Map<string, string>();

const fingerprint = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

const VARIANT_FIELDS = `
  id sku price compareAtPrice
  product { id title description status vendor productType featuredMedia { preview { image { url } } } }
  inventoryItem { id inventoryLevel(locationId: $locationId) { quantities(names: ["available"]) { quantity } } }
`;

function toVariant(n: any): ShopifyVariant {
  return {
    id: n.id,
    sku: (n.sku || '').trim(),
    price: Number(n.price),
    compareAtPrice: n.compareAtPrice == null ? null : Number(n.compareAtPrice),
    productId: n.product.id,
    title: n.product.title,
    description: n.product.description || '',
    status: n.product.status,
    vendor: n.product.vendor || '',
    productType: n.product.productType || '',
    imageUrl: n.product.featuredMedia?.preview?.image?.url || null,
    inventoryItemId: n.inventoryItem.id,
    available: n.inventoryItem.inventoryLevel?.quantities?.[0]?.quantity ?? null,
  };
}

export function createShopifyApi(getConfig: () => ShopifyConfig): ChannelApi {
  async function accessToken(): Promise<string> {
    const c = getConfig();
    if (c.token) return c.token;
    const key = fingerprint(`${c.domain}:${c.clientId}:${c.clientSecret}`);
    const cached = tokenCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const res = await fetch(`https://${c.domain}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: c.clientId,
        client_secret: c.clientSecret,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const rawText = await res.text().catch(() => '');
    let data: any = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = {};
    }
    if (!res.ok) {
      const htmlTitleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const htmlHeadingMatch = rawText.match(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/i);
      const fallbackText = (htmlHeadingMatch?.[1] || htmlTitleMatch?.[1] || rawText)
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const rawDetail =
        (typeof data.error_description === 'string' && data.error_description) ||
        (typeof data.error === 'string' && data.error) ||
        (typeof data.errors === 'string' && data.errors) ||
        fallbackText;
      const safeDetail = rawDetail.replace(/\s+/g, ' ').trim().slice(0, 180);
      const hint =
        res.status === 400
          ? ' Verify Store Domain, Client ID, and Client Secret (and that the app is installed on this store), or use an Admin API Access Token (shpat_...) instead.'
          : '';
      throw new Error(
        `Shopify authentication failed (HTTP ${res.status}${safeDetail ? `: ${safeDetail}` : ''}).${hint}`
      );
    }
    if (!data?.access_token || typeof data.access_token !== 'string') {
      throw new Error('Shopify authentication response did not include an access_token.');
    }
    const expiresAt = Date.now() + Math.max(0, Number(data.expires_in || 3600) - 300) * 1000;
    tokenCache.set(key, { value: data.access_token, expiresAt });
    return data.access_token;
  }

  async function gql(query: string, variables: Record<string, unknown> = {}): Promise<any> {
    const c = getConfig();
    if (!c.configured) throw new Error('Shopify is not configured');
    const apiVersion = c.apiVersion || '2026-10';
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`https://${c.domain}/admin/api/${apiVersion}/graphql.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await accessToken() },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(15_000),
      });
      const body: any = await res.json().catch(() => ({}));
      const throttled =
        res.status === 429 || body.errors?.some?.((e: any) => e.extensions?.code === 'THROTTLED');
      if (throttled && attempt < 3) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
      if (!res.ok || body.errors) {
        const message = body.errors?.[0]?.message || `HTTP ${res.status}`;
        throw new Error(`Shopify API error: ${message}`);
      }
      return body.data;
    }
  }

  function assertNoUserErrors(errors: Array<{ message: string }> | undefined) {
    if (errors?.length) throw new Error(`Shopify rejected the change: ${errors.map((e) => e.message).join('; ')}`);
  }

  async function locationId(): Promise<string> {
    const c = getConfig();
    const configured = (c.locationId || '').trim();
    if (configured) {
      return configured.startsWith('gid://') ? configured : `gid://shopify/Location/${configured}`;
    }
    const cacheKey = fingerprint(`${c.domain}:${c.token || c.clientId}`);
    const cached = locationCache.get(cacheKey);
    if (cached) return cached;
    const data = await gql(`{ locations(first: 2) { nodes { id } } }`);
    if (data.locations.nodes.length !== 1) {
      throw new Error('Set Shopify Location ID: the store does not have exactly one location');
    }
    const id = data.locations.nodes[0].id as string;
    locationCache.set(cacheKey, id);
    return id;
  }

  return {
    async findBySku(sku) {
      const escaped = sku.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const data = await gql(
        `query($q: String!, $locationId: ID!) { productVariants(first: 10, query: $q) { nodes { ${VARIANT_FIELDS} } } }`,
        { q: `sku:"${escaped}"`, locationId: await locationId() }
      );
      return data.productVariants.nodes.map(toVariant).filter((v: ShopifyVariant) => v.sku === sku);
    },

    async getItem(id) {
      const data = await gql(
        `query($id: ID!, $locationId: ID!) { productVariant(id: $id) { ${VARIANT_FIELDS} } }`,
        { id, locationId: await locationId() }
      );
      return data.productVariant ? toVariant(data.productVariant) : null;
    },

    async list(cursor) {
      const data = await gql(
        `query($after: String, $locationId: ID!) { productVariants(first: 20, after: $after) {
           nodes { ${VARIANT_FIELDS} } pageInfo { hasNextPage endCursor } } }`,
        { after: cursor || null, locationId: await locationId() }
      );
      const { nodes, pageInfo } = data.productVariants;
      return { items: nodes.map(toVariant), nextCursor: pageInfo.hasNextPage ? pageInfo.endCursor : null };
    },

    async createProduct(p) {
      const data = await gql(
        `mutation($input: ProductSetInput!, $identifier: ProductSetIdentifiers) {
           productSet(synchronous: true, input: $input, identifier: $identifier) {
             product { variants(first: 1) { nodes { id } } } userErrors { message } } }`,
        {
          identifier: { handle: p.handle },
          input: {
            handle: p.handle,
            title: p.title,
            descriptionHtml: p.description.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
            vendor: p.vendor,
            productType: p.productType,
            status: 'DRAFT', // reviewed and published by a human in Shopify admin
            files: p.imageUrls.map((originalSource) => ({ originalSource, contentType: 'IMAGE' })),
            productOptions: [{ name: 'Title', values: [{ name: 'Default Title' }] }],
            variants: [
              {
                optionValues: [{ optionName: 'Title', name: 'Default Title' }],
                price: p.price,
                compareAtPrice: p.compareAtPrice,
                inventoryItem: { sku: p.sku, tracked: true },
                inventoryQuantities: [{ locationId: await locationId(), name: 'available', quantity: p.quantity }],
              },
            ],
          },
        }
      );
      assertNoUserErrors(data.productSet.userErrors);
      return { id: data.productSet.product.variants.nodes[0].id };
    },

    async updatePrice(item, price, compareAtPrice) {
      const v = item as ShopifyVariant;
      const data = await gql(
        `mutation($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
           productVariantsBulkUpdate(productId: $productId, variants: $variants) { userErrors { message } } }`,
        { productId: v.productId, variants: [{ id: v.id, price, compareAtPrice }] }
      );
      assertNoUserErrors(data.productVariantsBulkUpdate.userErrors);
    },

    async setAvailable(item, quantity, expected) {
      const v = item as ShopifyVariant;
      const data = await gql(
        `mutation($input: InventorySetQuantitiesInput!, $key: String!) {
           inventorySetQuantities(input: $input) @idempotent(key: $key) { userErrors { message } } }`,
        {
          key: crypto.randomUUID(),
          input: {
            name: 'available',
            reason: 'correction',
            quantities: [
              {
                inventoryItemId: v.inventoryItemId,
                locationId: await locationId(),
                quantity,
                changeFromQuantity: expected, // compare-and-swap: fails if Shopify changed meanwhile
              },
            ],
          },
        }
      );
      assertNoUserErrors(data.inventorySetQuantities.userErrors);
    },
  };
}

export const shopifyApi: ChannelApi = createShopifyApi(shopifyConfig);
