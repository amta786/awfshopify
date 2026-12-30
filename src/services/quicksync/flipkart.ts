/** Flipkart Marketplace Seller API v3. Updates existing listings. The item id is the seller SKU. */
import crypto from 'crypto';
import type { ChannelApi, ChannelItem } from './channel';
import { requestJson, env } from './http';

const BASE = 'https://api.flipkart.net';

export interface FlipkartConfig {
  appId: string;
  appSecret: string;
  locationId: string;
  configured: boolean;
  account: string;
}

export function flipkartConfig(): FlipkartConfig {
  const appId = env('FLIPKART_APP_ID');
  const appSecret = env('FLIPKART_APP_SECRET');
  return { appId, appSecret, locationId: env('FLIPKART_LOCATION_ID'), configured: Boolean(appId && appSecret), account: appId };
}

const tokenCache = new Map<string, { value: string; expiresAt: number }>();
const fingerprint = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

type FlipkartItem = ChannelItem & { productId: string; mrp: number; location: string | null };

export function createFlipkartApi(getConfig: () => FlipkartConfig): ChannelApi {
  async function accessToken() {
    const c = getConfig();
    if (!c.configured) throw new Error('Flipkart Seller API is not configured');
    const key = fingerprint(`${c.appId}:${c.appSecret}`);
    const cached = tokenCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const r = await requestJson('Flipkart login', `${BASE}/oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api`, {
      headers: { Authorization: `Basic ${Buffer.from(`${c.appId}:${c.appSecret}`).toString('base64')}` },
    });
    const expiresAt = Date.now() + Math.max(0, Number(r!.data.expires_in || 3600) - 300) * 1000;
    tokenCache.set(key, { value: r!.data.access_token, expiresAt });
    return r!.data.access_token as string;
  }

  async function call(path: string, body: unknown) {
    const r = await requestJson('Flipkart', `${BASE}/sellers${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return r!.data;
  }

  function toItem(sku: string, d: any): FlipkartItem {
    const wanted = getConfig().locationId;
    const locations: any[] = d.locations || [];
    const location = wanted ? locations.find((l) => l.id === wanted) : locations.length === 1 ? locations[0] : null;
    return {
      id: sku,
      sku,
      price: Number(d.price?.selling_price ?? d.price?.flipkart_selling_price ?? 0),
      compareAtPrice: null,
      title: d.product_title || sku,
      description: '',
      status: d.listing_status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
      vendor: '',
      productType: '',
      imageUrl: null,
      available: location && d.fulfillment_profile !== 'FBF' ? Number(location.inventory ?? 0) : null,
      productId: d.product_id,
      mrp: Number(d.price?.mrp ?? 0),
      location: location?.id ?? null,
    };
  }

  async function details(skus: string[]): Promise<FlipkartItem[]> {
    if (!skus.length) return [];
    const data = await call('/listings/v3/details', { sku_ids: skus });
    return Object.entries(data.available || {}).map(([sku, d]) => toItem(sku, d));
  }

  async function update(endpoint: 'price' | 'inventory', sku: string, body: unknown) {
    const data = await call(`/listings/v3/update/${endpoint}`, { [sku]: body });
    const result = data[sku];
    if (!result || String(result.status).toLowerCase() === 'failure') {
      throw new Error(`Flipkart rejected the change: ${result?.errors?.map((e: any) => e.description).join('; ') || 'no result'}`);
    }
  }

  return {
    async findBySku(sku) {
      return details([sku]);
    },
    async getItem(sku) {
      return (await details([sku]))[0] || null;
    },
    /** Search returns up to 500 SKUs; details allows 10, so the cursor also tracks an offset. */
    async list(cursor) {
      const { page, offset } = cursor ? JSON.parse(cursor) : { page: null, offset: 0 };
      const data = await call('/listings/v3/search', { filters: { listing_status: 'ACTIVE' }, page_id: page });
      const skus: string[] = (data.listings || []).map((l: any) => l.sku_id);
      const items = await details(skus.slice(offset, offset + 10));
      const next =
        offset + 10 < skus.length ? { page, offset: offset + 10 } : data.has_more ? { page: data.next_page_id, offset: 0 } : null;
      return { items, nextCursor: next && JSON.stringify(next) };
    },
    async updatePrice(item, price) {
      const { productId, mrp } = item as FlipkartItem;
      // MRP is a legal figure printed on the pack: never change it automatically.
      if (price > mrp) throw new Error(`price ${price} is above the Flipkart MRP ${mrp}`);
      await update('price', item.sku, { product_id: productId, price: { mrp, selling_price: price, currency: 'INR' } });
    },
    async setAvailable(item, quantity) {
      const { productId, location } = item as FlipkartItem;
      await update('inventory', item.sku, { product_id: productId, locations: [{ id: location, inventory: quantity }] });
    },
  };
}

export const flipkartApi: ChannelApi = createFlipkartApi(flipkartConfig);
