import crypto from 'crypto';
import type { ChannelApi, ChannelRules, Platform } from './channel';
import { env } from './http';
import { createShopifyApi, shopifyApi, shopifyConfig, normalizeShopifyStoreDomain } from './shopify';
import { createWooApi, wooApi, wooConfig } from './woocommerce';
import { createAmazonApi, amazonApi, amazonConfig } from './amazon';
import { createFlipkartApi, flipkartApi, flipkartConfig } from './flipkart';
import { parseOptionalPriceRate, type ResolvedSellerCredential } from './credentials';

export interface Channel {
  label: string;
  api: ChannelApi;
  config(): { configured: boolean; account: string };
  rules(): ChannelRules;
}

/** Unset rate: `fallback`. Invalid or zero: null, so prices are never sent by mistake. */
export function priceRate(name: string, fallback: number | null): number | null {
  const raw = env(name);
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const cents = (n: number) => Math.round(n * 100) / 100;

export const channels: Record<Platform, Channel> = {
  shopify: {
    label: 'Shopify',
    api: shopifyApi,
    config: () => ({ ...shopifyConfig(), account: shopifyConfig().domain }),
    rules: () => ({ priceRate: priceRate('SHOPIFY_PRICE_RATE', 1), roundPrice: cents, compareAt: true, delayedWrites: false }),
  },
  woocommerce: {
    label: 'WooCommerce',
    api: wooApi,
    config: wooConfig,
    rules: () => ({ priceRate: priceRate('WOOCOMMERCE_PRICE_RATE', 1), roundPrice: cents, compareAt: true, delayedWrites: false }),
  },
  // Indian marketplaces: no default rate, so AMTA prices are never sent as rupees unconverted.
  amazon: {
    label: 'Amazon',
    api: amazonApi,
    config: amazonConfig,
    rules: () => ({ priceRate: priceRate('AMAZON_PRICE_RATE', null), roundPrice: cents, compareAt: false, delayedWrites: true }),
  },
  flipkart: {
    label: 'Flipkart',
    api: flipkartApi,
    config: flipkartConfig,
    rules: () => ({ priceRate: priceRate('FLIPKART_PRICE_RATE', null), roundPrice: Math.round, compareAt: false, delayedWrites: true }),
  },
};

export function createChannelForSellerCredentials(cred: ResolvedSellerCredential): Channel {
  const { platform, config, secrets, configured } = cred;
  if (platform === 'shopify') {
    const domain = normalizeShopifyStoreDomain(config.storeDomain);
    const rate = parseOptionalPriceRate(config.priceRate, 1).rate;
    const cfg = {
      domain,
      token: (secrets.accessToken || '').trim(),
      clientId: (secrets.clientId || '').trim(),
      clientSecret: (secrets.clientSecret || '').trim(),
      locationId: (config.locationId || '').trim() || undefined,
      apiVersion: (config.apiVersion || '2026-10').trim(),
      configured,
    };
    return {
      label: channels.shopify.label,
      api: createShopifyApi(() => cfg),
      config: () => ({ configured: cfg.configured, account: domain }),
      rules: () => ({ priceRate: rate, roundPrice: cents, compareAt: true, delayedWrites: false }),
    };
  }
  if (platform === 'woocommerce') {
    const url = (config.url || '').trim().replace(/\/+$/, '');
    const rate = parseOptionalPriceRate(config.priceRate, 1).rate;
    const cfg = {
      url,
      key: (secrets.consumerKey || '').trim(),
      secret: (secrets.consumerSecret || '').trim(),
      configured,
      account: url,
    };
    return {
      label: channels.woocommerce.label,
      api: createWooApi(() => cfg),
      config: () => ({ configured: cfg.configured, account: cfg.account }),
      rules: () => ({ priceRate: rate, roundPrice: cents, compareAt: true, delayedWrites: false }),
    };
  }
  if (platform === 'amazon') {
    const sellerId = (config.sellerId || '').trim();
    const marketplaceId = (config.marketplaceId || '').trim() || 'A21TJRUUN4KGV';
    const endpoint = (config.endpoint || '').trim() || 'https://sellingpartnerapi-eu.amazon.com';
    const currency = (config.currency || '').trim().toUpperCase() || 'INR';
    const rate = parseOptionalPriceRate(config.priceRate, null).rate;
    const cfg = {
      sellerId,
      clientId: (secrets.lwaClientId || '').trim(),
      clientSecret: (secrets.lwaClientSecret || '').trim(),
      refreshToken: (secrets.refreshToken || '').trim(),
      marketplaceId,
      endpoint,
      currency,
      configured,
      account: `${sellerId}:${marketplaceId}`,
    };
    return {
      label: channels.amazon.label,
      api: createAmazonApi(() => cfg),
      config: () => ({ configured: cfg.configured, account: cfg.account }),
      rules: () => ({ priceRate: rate, roundPrice: cents, compareAt: false, delayedWrites: true }),
    };
  }
  // flipkart
  const appId = (secrets.appId || '').trim();
  const appSecret = (secrets.appSecret || '').trim();
  const locationId = (config.locationId || '').trim();
  const safeAccount = appId ? `fk_${crypto.createHash('sha256').update(appId).digest('hex').slice(0, 10)}` : '';
  const rate = parseOptionalPriceRate(config.priceRate, null).rate;
  const cfg = {
    appId,
    appSecret,
    locationId,
    configured,
    account: safeAccount,
  };
  return {
    label: channels.flipkart.label,
    api: createFlipkartApi(() => cfg),
    config: () => ({ configured: cfg.configured, account: safeAccount }),
    rules: () => ({ priceRate: rate, roundPrice: Math.round, compareAt: false, delayedWrites: true }),
  };
}
