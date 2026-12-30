/**
 * Encrypted per-seller marketplace API credential definitions, validation, and AES-256-GCM helpers.
 * Server-side only: raw secret values are never returned to clients.
 */
import crypto from 'crypto';
import type { Platform } from './channel';

const EPHEMERAL_AES_FALLBACK = crypto.randomBytes(32).toString('hex');

const PLACEHOLDER_RE = /^(MY_|YOUR_|PLACEHOLDER|REPLACE_)/i;

const getEncryptionKeyMaterial = (): { material: string; persistent: boolean } => {
  const candidates = [
    process.env.QUICKSYNC_ENCRYPTION_KEY,
    process.env.SHIPPING_ENCRYPTION_KEY,
    process.env.SESSION_SECRET,
    process.env.SPRING_BACKEND_API_KEY,
    process.env.PAYMENT_SHARED_SECRET,
  ];
  for (const cand of candidates) {
    if (cand && cand.trim().length >= 8 && !PLACEHOLDER_RE.test(cand.trim())) {
      return { material: cand.trim(), persistent: true };
    }
  }
  return { material: EPHEMERAL_AES_FALLBACK, persistent: false };
};

export const isCredentialEncryptionPersistent = (): boolean => getEncryptionKeyMaterial().persistent;

const deriveKey = (): Buffer =>
  crypto.createHash('sha256').update(getEncryptionKeyMaterial().material).digest();

export function encryptSecrets(secrets: Record<string, string>): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv);
  const plaintext = JSON.stringify(secrets);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64');
}

export function decryptSecrets(cipherB64?: string | null): Record<string, string> | null {
  if (!cipherB64 || !cipherB64.trim()) return null;
  try {
    const buf = Buffer.from(cipherB64, 'base64');
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), iv);
    decipher.setAuthTag(tag);
    const raw = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : null;
  } catch {
    return null;
  }
}

export function maskSecretHint(value: string): string {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

export const AMAZON_ENDPOINTS = [
  'https://sellingpartnerapi-eu.amazon.com',
  'https://sellingpartnerapi-na.amazon.com',
  'https://sellingpartnerapi-fe.amazon.com',
] as const;

export interface CredentialFieldDescriptor {
  key: string;
  label: string;
  secret: boolean;
  required: boolean;
  placeholder: string;
  helpText?: string;
  type?: 'text' | 'password' | 'number' | 'select';
  options?: Array<{ value: string; label: string }>;
  defaultValue?: string;
}

export const PLATFORM_CREDENTIAL_FIELDS: Record<Platform, CredentialFieldDescriptor[]> = {
  shopify: [
    {
      key: 'storeDomain',
      label: 'Shopify Store Domain',
      secret: false,
      required: true,
      placeholder: 'your-store.myshopify.com',
      helpText: 'Must end with .myshopify.com',
    },
    {
      key: 'accessToken',
      label: 'Admin API Access Token',
      secret: true,
      required: false,
      placeholder: 'shpat_...',
      type: 'password',
      helpText: 'Provide either this token OR Client ID + Client Secret below.',
    },
    {
      key: 'clientId',
      label: 'Client ID (OAuth App)',
      secret: true,
      required: false,
      placeholder: 'App client ID',
      type: 'password',
    },
    {
      key: 'clientSecret',
      label: 'Client Secret (OAuth App)',
      secret: true,
      required: false,
      placeholder: 'shpss_...',
      type: 'password',
    },
    {
      key: 'locationId',
      label: 'Location ID (Optional)',
      secret: false,
      required: false,
      placeholder: 'Numeric or gid://shopify/Location/...',
      helpText: 'Needed only if your store has multiple locations.',
    },
    {
      key: 'priceRate',
      label: 'Price Conversion Rate (Optional)',
      secret: false,
      required: false,
      placeholder: '1',
      type: 'number',
      defaultValue: '1',
      helpText: 'Storefront price × rate = Shopify price. Defaults to 1.',
    },
  ],
  woocommerce: [
    {
      key: 'url',
      label: 'Store URL (HTTPS)',
      secret: false,
      required: true,
      placeholder: 'https://your-store.example.com',
      helpText: 'Must be a public https:// store URL.',
    },
    {
      key: 'consumerKey',
      label: 'Consumer Key',
      secret: true,
      required: true,
      placeholder: 'ck_...',
      type: 'password',
    },
    {
      key: 'consumerSecret',
      label: 'Consumer Secret',
      secret: true,
      required: true,
      placeholder: 'cs_...',
      type: 'password',
    },
    {
      key: 'priceRate',
      label: 'Price Conversion Rate (Optional)',
      secret: false,
      required: false,
      placeholder: '1',
      type: 'number',
      defaultValue: '1',
      helpText: 'Storefront price × rate = WooCommerce price. Defaults to 1.',
    },
  ],
  amazon: [
    {
      key: 'sellerId',
      label: 'Amazon Seller / Merchant ID',
      secret: false,
      required: true,
      placeholder: 'A1B2C3D4E5F6G7',
    },
    {
      key: 'lwaClientId',
      label: 'LWA Client ID',
      secret: true,
      required: true,
      placeholder: 'amzn1.application-oa2-client....',
      type: 'password',
    },
    {
      key: 'lwaClientSecret',
      label: 'LWA Client Secret',
      secret: true,
      required: true,
      placeholder: 'amzn1.oa2-cs.v1....',
      type: 'password',
    },
    {
      key: 'refreshToken',
      label: 'SP-API Refresh Token',
      secret: true,
      required: true,
      placeholder: 'Atzr|...',
      type: 'password',
    },
    {
      key: 'marketplaceId',
      label: 'Marketplace ID',
      secret: false,
      required: false,
      placeholder: 'A21TJRUUN4KGV',
      defaultValue: 'A21TJRUUN4KGV',
      helpText: 'Defaults to Amazon India (A21TJRUUN4KGV).',
    },
    {
      key: 'endpoint',
      label: 'SP-API Regional Endpoint',
      secret: false,
      required: false,
      placeholder: 'https://sellingpartnerapi-eu.amazon.com',
      type: 'select',
      defaultValue: 'https://sellingpartnerapi-eu.amazon.com',
      options: [
        { value: 'https://sellingpartnerapi-eu.amazon.com', label: 'EU / India (sellingpartnerapi-eu.amazon.com)' },
        { value: 'https://sellingpartnerapi-na.amazon.com', label: 'North America (sellingpartnerapi-na.amazon.com)' },
        { value: 'https://sellingpartnerapi-fe.amazon.com', label: 'Far East (sellingpartnerapi-fe.amazon.com)' },
      ],
    },
    {
      key: 'currency',
      label: 'Listing Currency',
      secret: false,
      required: false,
      placeholder: 'INR',
      defaultValue: 'INR',
    },
    {
      key: 'priceRate',
      label: 'Price Conversion Rate (Optional)',
      secret: false,
      required: false,
      placeholder: 'e.g. 84',
      type: 'number',
      helpText: 'Leave blank to sync stock only without sending prices.',
    },
  ],
  flipkart: [
    {
      key: 'appId',
      label: 'Flipkart App ID',
      secret: true,
      required: true,
      placeholder: 'Your Flipkart Seller API App ID',
      type: 'password',
    },
    {
      key: 'appSecret',
      label: 'Flipkart App Secret',
      secret: true,
      required: true,
      placeholder: 'Your Flipkart Seller API App Secret',
      type: 'password',
    },
    {
      key: 'locationId',
      label: 'Location ID (Optional)',
      secret: false,
      required: false,
      placeholder: 'LOC...',
      helpText: 'Needed only if your listings use multiple warehouse locations.',
    },
    {
      key: 'priceRate',
      label: 'Price Conversion Rate (Optional)',
      secret: false,
      required: false,
      placeholder: 'e.g. 84',
      type: 'number',
      helpText: 'Leave blank to sync stock only without sending prices.',
    },
  ],
};

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [, aStr, bStr] = ipv4;
    const a = Number(aStr);
    const b = Number(bStr);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) {
    return true;
  }
  return false;
}

export function normalizeShopifyDomain(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
}

export function normalizeWooUrl(raw: string): { url: string; error?: string } {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return { url: '', error: 'Store URL is required.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { url: '', error: 'Store URL must be a valid https:// URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { url: '', error: 'WooCommerce Store URL must use https://.' };
  }
  if (parsed.username || parsed.password) {
    return { url: '', error: 'Store URL must not embed credentials.' };
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return { url: '', error: 'Store URL must point to a public host (private/loopback addresses are blocked).' };
  }
  return { url: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') };
}

export function parseOptionalPriceRate(raw: string | undefined | null, fallback: number | null): { rate: number | null; error?: string } {
  const s = String(raw ?? '').trim();
  if (!s) return { rate: fallback };
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) {
    return { rate: null, error: 'Price Conversion Rate must be a positive number.' };
  }
  return { rate: n };
}

export interface StoredSellerCredentialRow {
  seller_id: string;
  platform: string;
  config_json: string;
  secrets_enc: string;
  key_hints_json: string;
  updated_at: string | Date;
}

export interface ResolvedSellerCredential {
  platform: Platform;
  sellerId: string;
  config: Record<string, string>;
  secrets: Record<string, string>;
  hints: Record<string, string>;
  configured: boolean;
  needsReentry: boolean;
  missingFields: string[];
  updatedAt: string | null;
}

export function evaluateSellerCredential(
  platform: Platform,
  config: Record<string, string>,
  secrets: Record<string, string>
): { configured: boolean; missingFields: string[] } {
  const missing: string[] = [];
  if (platform === 'shopify') {
    const domain = normalizeShopifyDomain(config.storeDomain || '');
    if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain)) {
      missing.push(domain ? 'Shopify Store Domain (*.myshopify.com)' : 'Shopify Store Domain');
    }
    const hasToken = Boolean((secrets.accessToken || '').trim());
    const hasOauth = Boolean((secrets.clientId || '').trim() && (secrets.clientSecret || '').trim());
    if (!hasToken && !hasOauth) {
      missing.push('Admin API Access Token (or Client ID + Client Secret)');
    }
  } else if (platform === 'woocommerce') {
    const check = normalizeWooUrl(config.url || '');
    if (check.error) missing.push('Store URL (public https://)');
    if (!(secrets.consumerKey || '').trim()) missing.push('Consumer Key');
    if (!(secrets.consumerSecret || '').trim()) missing.push('Consumer Secret');
  } else if (platform === 'amazon') {
    if (!(config.sellerId || '').trim()) missing.push('Amazon Seller / Merchant ID');
    if (!(secrets.lwaClientId || '').trim()) missing.push('LWA Client ID');
    if (!(secrets.lwaClientSecret || '').trim()) missing.push('LWA Client Secret');
    if (!(secrets.refreshToken || '').trim()) missing.push('SP-API Refresh Token');
  } else if (platform === 'flipkart') {
    if (!(secrets.appId || '').trim()) missing.push('Flipkart App ID');
    if (!(secrets.appSecret || '').trim()) missing.push('Flipkart App Secret');
  }
  return { configured: missing.length === 0, missingFields: missing };
}

export function sanitizeAndMergeCredentialInput(
  platform: Platform,
  input: Record<string, unknown>,
  existingConfig: Record<string, string>,
  existingSecrets: Record<string, string>
): {
  config?: Record<string, string>;
  secrets?: Record<string, string>;
  hints?: Record<string, string>;
  error?: string;
} {
  const descriptors = PLATFORM_CREDENTIAL_FIELDS[platform];
  const nextConfig: Record<string, string> = {};
  const nextSecrets: Record<string, string> = {};

  for (const field of descriptors) {
    const hasOwn = Object.prototype.hasOwnProperty.call(input, field.key);
    const rawVal = hasOwn ? String(input[field.key] ?? '').trim() : '';

    if (field.secret) {
      // Preserve previously saved secret if field is left blank during an update.
      nextSecrets[field.key] = rawVal || existingSecrets[field.key] || '';
    } else {
      if (hasOwn) {
        nextConfig[field.key] = rawVal;
      } else {
        nextConfig[field.key] = existingConfig[field.key] ?? field.defaultValue ?? '';
      }
    }
  }

  // Platform-specific normalization & strict validation
  if (platform === 'shopify') {
    nextConfig.storeDomain = normalizeShopifyDomain(nextConfig.storeDomain || '');
    if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(nextConfig.storeDomain)) {
      return { error: 'Shopify Store Domain must be a valid *.myshopify.com hostname.' };
    }
    const pr = parseOptionalPriceRate(nextConfig.priceRate, 1);
    if (pr.error) return { error: pr.error };
    nextConfig.priceRate = nextConfig.priceRate ? String(pr.rate) : '';
  } else if (platform === 'woocommerce') {
    const u = normalizeWooUrl(nextConfig.url || '');
    if (u.error) return { error: u.error };
    nextConfig.url = u.url;
    const pr = parseOptionalPriceRate(nextConfig.priceRate, 1);
    if (pr.error) return { error: pr.error };
    nextConfig.priceRate = nextConfig.priceRate ? String(pr.rate) : '';
  } else if (platform === 'amazon') {
    const ep = (nextConfig.endpoint || '').trim() || 'https://sellingpartnerapi-eu.amazon.com';
    if (!AMAZON_ENDPOINTS.includes(ep as (typeof AMAZON_ENDPOINTS)[number])) {
      return { error: 'Invalid Amazon SP-API endpoint selected.' };
    }
    nextConfig.endpoint = ep;
    nextConfig.marketplaceId = (nextConfig.marketplaceId || '').trim() || 'A21TJRUUN4KGV';
    nextConfig.currency = ((nextConfig.currency || '').trim() || 'INR').toUpperCase();
    if (!/^[A-Z]{3}$/.test(nextConfig.currency)) {
      return { error: 'Currency must be a 3-letter ISO code (e.g. INR, USD).' };
    }
    const pr = parseOptionalPriceRate(nextConfig.priceRate, null);
    if (pr.error) return { error: pr.error };
    nextConfig.priceRate = nextConfig.priceRate ? String(pr.rate) : '';
  } else if (platform === 'flipkart') {
    const pr = parseOptionalPriceRate(nextConfig.priceRate, null);
    if (pr.error) return { error: pr.error };
    nextConfig.priceRate = nextConfig.priceRate ? String(pr.rate) : '';
  }

  const evaluation = evaluateSellerCredential(platform, nextConfig, nextSecrets);
  if (!evaluation.configured) {
    return { error: `Missing required credentials: ${evaluation.missingFields.join(', ')}` };
  }

  const hints: Record<string, string> = {};
  for (const field of descriptors) {
    if (field.secret && nextSecrets[field.key]) {
      hints[field.key] = maskSecretHint(nextSecrets[field.key]);
    }
  }

  return { config: nextConfig, secrets: nextSecrets, hints };
}

export function resolveStoredRow(
  platform: Platform,
  sellerId: string,
  row: StoredSellerCredentialRow | null
): ResolvedSellerCredential {
  if (!row) {
    const { missingFields } = evaluateSellerCredential(platform, {}, {});
    return {
      platform,
      sellerId,
      config: {},
      secrets: {},
      hints: {},
      configured: false,
      needsReentry: false,
      missingFields,
      updatedAt: null,
    };
  }

  let config: Record<string, string> = {};
  let hints: Record<string, string> = {};
  try {
    config = JSON.parse(row.config_json || '{}') || {};
  } catch {
    config = {};
  }
  try {
    hints = JSON.parse(row.key_hints_json || '{}') || {};
  } catch {
    hints = {};
  }

  const decrypted = decryptSecrets(row.secrets_enc);
  if (!decrypted) {
    const { missingFields } = evaluateSellerCredential(platform, config, {});
    return {
      platform,
      sellerId,
      config,
      secrets: {},
      hints: {},
      configured: false,
      needsReentry: true,
      missingFields,
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    };
  }

  const { configured, missingFields } = evaluateSellerCredential(platform, config, decrypted);
  return {
    platform,
    sellerId,
    config,
    secrets: decrypted,
    hints,
    configured,
    needsReentry: false,
    missingFields,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}
