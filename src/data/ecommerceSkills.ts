/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type EcommerceSkillCategory = 'strategy' | 'listing' | 'marketing' | 'conversion' | 'channels';

export type BusinessStageId = 'pre-launch' | 'early' | 'growing' | 'scaling' | 'established';

export interface EcommerceSkill {
  id: string;
  name: string;
  category: EcommerceSkillCategory;
  audience: ('admin' | 'seller')[];
  summary: string;
  bestFor: string;
  frameworkSteps: string[];
  outputSections: string[];
  promptGuidance: string;
  recommendedInputs: string[];
}

export interface BusinessStageConfig {
  id: BusinessStageId;
  label: string;
  revenueRange: string;
  focus: string;
  priorityLever: string;
  actions: string[];
  donts: string[];
}

export interface UnitEconomicsInput {
  monthlyRevenue: number;
  monthlyOrders: number;
  monthlyVisitors: number;
  conversionRatePct: number;
  aov: number;
  grossMarginPct: number;
  cogsPct: number;
  shippingPct: number;
  packagingPct: number;
  acquisitionSpend: number;
  newCustomers: number;
  purchaseFrequency: number;
  lifespanYears: number;
  repeatPurchaseRatePct: number;
}

export interface UnitEconomicsResult {
  cac: number;
  ltv: number;
  ltvToCacRatio: number;
  ltvStatus: 'healthy' | 'warning' | 'critical';
  ltvStatusLabel: string;
  contributionMarginPct: number;
  contributionStatus: 'healthy' | 'warning' | 'critical';
  paybackMonths: number;
  repeatStatus: 'healthy' | 'warning' | 'critical';
  conversionStatus: 'healthy' | 'warning' | 'critical';
  leverImpacts: {
    lever: 'Traffic' | 'Conversion Rate' | 'AOV' | 'Purchase Frequency';
    currentValue: string;
    projectedValue: string;
    revenueDeltaPct: number;
    projectedRevenue: number;
    benchmarkNote: string;
  }[];
  recommendedLever: 'Traffic' | 'Conversion Rate' | 'AOV' | 'Purchase Frequency';
}

export const CHANNEL_READINESS_ITEMS = [
  {
    id: 'profitable',
    label: 'Current channel is profitable (positive contribution margin)',
    detail: 'Avoid scaling losses onto marketplaces with 6%–20% referral fees.',
  },
  {
    id: 'ops_capacity',
    label: 'Operations can handle +30% order volume without breaking',
    detail: 'Verify supplier lead times, packing capacity, and shipping SLA readiness.',
  },
  {
    id: 'inventory_sync',
    label: 'Systems are in place to sync inventory across channels',
    detail: 'Use Admin → QuickSync (PostgreSQL + SKU matching) before going live.',
  },
  {
    id: 'bandwidth',
    label: 'Team or budget bandwidth exists to manage another channel',
    detail: 'Each marketplace requires listing upkeep, pricing checks, and support.',
  },
  {
    id: 'fee_model',
    label: 'New channel fee structure and margin impact are modeled',
    detail: 'Set channel price multipliers (SHOPIFY/WOOCOMMERCE/AMAZON/FLIPKART_PRICE_RATE).',
  },
] as const;

export const CHANNEL_PROFILES = [
  {
    id: 'shopify',
    name: 'Shopify (DTC)',
    bestFor: 'Brand control, customer data ownership, email retention',
    fees: 'Platform fees + ~2–3% processing',
    requirement: 'Marketing capability to drive traffic',
    quickSyncNote: 'Supports price/stock push, draft product creation, and import.',
  },
  {
    id: 'woocommerce',
    name: 'WooCommerce',
    bestFor: 'Flexible storefront, SEO content ownership, custom checkout',
    fees: 'Hosting + ~2–3% payment processing',
    requirement: 'HTTPS REST API key with read/write access',
    quickSyncNote: 'Supports price/stock push, draft creation, and simple product import.',
  },
  {
    id: 'amazon',
    name: 'Amazon',
    bestFor: 'Established products with strong search demand',
    fees: '~15% referral + fulfillment fees',
    requirement: 'Competitive pricing, strong reviews, SP-API access',
    quickSyncNote: 'Syncs existing seller-fulfilled listings and imports active items.',
  },
  {
    id: 'flipkart',
    name: 'Flipkart',
    bestFor: 'India-focused high-intent marketplace volume',
    fees: 'Category commission + shipping fees',
    requirement: 'MRP protection, Seller API access, active listings',
    quickSyncNote: 'Never alters MRP; rejects selling prices above MRP.',
  },
] as const;

export const EXPANSION_RISK_LEVELS = [
  { type: 'Variation of existing product', risk: 'Low', example: 'New color or size of a top-selling SKU' },
  { type: 'Complementary accessory', risk: 'Low', example: 'Headphones brand adding carry cases or cables' },
  { type: 'Adjacent category (same audience)', risk: 'Medium', example: 'Mechanical keyboard seller adding desk mats' },
  { type: 'Subscription model', risk: 'Medium', example: 'One-time skincare serum converted to monthly refill' },
  { type: 'New category (different audience)', risk: 'High', example: 'Electronics brand launching unrelated home goods' },
] as const;

export const BUSINESS_STAGES: BusinessStageConfig[] = [
  {
    id: 'pre-launch',
    label: 'Pre-launch',
    revenueRange: '$0 / mo',
    focus: 'Validate product-market fit before spending on growth.',
    priorityLever: 'Validation & Email List',
    actions: [
      'Build an email waitlist with a clear landing page and offer',
      'Launch to a small audience and collect 50+ honest reviews',
      'Verify positive contribution margin before running paid ads',
    ],
    donts: [
      'Do not scale paid ads yet',
      'Do not expand to multiple sales channels',
      'Do not launch too many SKUs at once',
    ],
  },
  {
    id: 'early',
    label: 'Early Stage',
    revenueRange: '< $10K / mo',
    focus: 'Find one profitable acquisition channel and build retention basics.',
    priorityLever: 'Traffic + Foundational Email',
    actions: [
      'Focus on 1 profitable acquisition channel before diversifying',
      'Set up welcome, cart abandonment, and post-purchase email flows',
      'Optimize product pages and checkout for mobile conversion',
    ],
    donts: [
      'Do not expand to new marketplaces prematurely',
      'Do not over-invest in brand redesigns before proving demand',
      'Do not launch unrelated product lines',
    ],
  },
  {
    id: 'growing',
    label: 'Growing',
    revenueRange: '$10K–$50K / mo',
    focus: 'Optimize unit economics, diversify traffic, and lift repeat purchases.',
    priorityLever: 'Retention + CRO',
    actions: [
      'Scale retention (email, SMS, loyalty) and CRO for the highest ROI',
      'Expand to 2–3 acquisition channels with clear CAC targets',
      'Test 1 additional marketplace via QuickSync and plan adjacent SKUs',
    ],
    donts: [
      'Do not scale unprofitable campaigns',
      'Do not expand faster than fulfillment operations allow',
    ],
  },
  {
    id: 'scaling',
    label: 'Scaling',
    revenueRange: '$50K–$200K / mo',
    focus: 'Systemize operations, lift AOV, and expand channels deliberately.',
    priorityLever: 'Expansion + AOV',
    actions: [
      'Launch on 2nd and 3rd channels with SKU-level price rates',
      'Expand into adjacent product categories and bundle tiers',
      'Standardize fulfillment, inventory forecasting, and customer support',
    ],
    donts: [
      'Do not neglect retention while chasing new buyer acquisition',
      'Do not ignore inventory sync and margin erosion across channels',
    ],
  },
  {
    id: 'established',
    label: 'Established',
    revenueRange: '$200K+ / mo',
    focus: 'Defensibility, capital efficiency, recurring revenue, and diversification.',
    priorityLever: 'All 5 Levers Systematically',
    actions: [
      'Expand internationally with localized currency and shipping tiers',
      'Introduce subscriptions, VIP loyalty, and community referrals',
      'Optimize supply chain, fulfillment nodes, and vertical margins',
    ],
    donts: [
      'Do not rely on a single traffic or marketplace channel',
    ],
  },
];

export const ECOMMERCE_SKILLS: EcommerceSkill[] = [
  {
    id: 'ecommerce-growth-strategy',
    name: 'E-Commerce Growth Strategy',
    category: 'strategy',
    audience: ['admin', 'seller'],
    summary: 'Unit economics health check, 5 growth levers, Ansoff Matrix, channel readiness, and 90-day roadmap.',
    bestFor: 'Diagnosing why growth stalled and prioritizing what to fix next.',
    frameworkSteps: [
      'Diagnose unit economics (CAC, LTV, LTV:CAC, contribution margin, payback period)',
      'Evaluate the Growth Equation: Revenue = Traffic × Conversion × AOV × Frequency',
      'Map opportunities in the Ansoff Matrix (Penetrate, Product Expansion, Channel Expansion, Diversify)',
      'Score opportunities by Impact vs Effort (high impact + low effort first)',
      'Build a 30/60/90-day roadmap with concrete KPI targets',
    ],
    outputSections: [
      'Business Snapshot',
      'Unit Economics Health Check',
      'Growth Equation Diagnosis',
      'E-Commerce Ansoff Matrix',
      'Top 3 Growth Priorities',
      '90-Day Growth Roadmap',
      'KPI Targets',
    ],
    promptGuidance:
      'Use the Nexscope ecommerce-growth-strategy framework. Include exact LTV:CAC (target 3:1–5:1), Contribution Margin (revenue minus COGS, shipping, 3% processing, packaging, 5% returns; target 40–60%), Growth Equation leverage diagnosis, Ansoff Matrix (4 quadrants), Impact/Effort ranked opportunities, channel expansion guidance tailored to Shopify/WooCommerce/Amazon/Flipkart, and a 30/60/90-day roadmap with KPI table.',
    recommendedInputs: ['stage', 'goal', 'bottleneck', 'monthlyBudget'],
  },
  {
    id: 'product-description-generator',
    name: 'Product Description Generator',
    category: 'listing',
    audience: ['seller', 'admin'],
    summary: 'SEO-rich titles, benefit-led bullet points, FABE descriptions, and backend keywords.',
    bestFor: 'Upgrading product listings for higher conversion and marketplace search visibility.',
    frameworkSteps: [
      'Identify primary buyer intent and keyword gaps',
      'Apply FABE (Feature → Advantage → Benefit → Evidence) copywriting',
      'Generate scannable bullet points and long-form description',
      'Provide platform-ready backend search keywords',
    ],
    outputSections: [
      'Optimized Title Options',
      '5 Key Benefit Bullet Points',
      'FABE Product Description',
      'Backend Search Keywords',
      'FAQ Block',
    ],
    promptGuidance:
      'Use the Nexscope product-description-generator framework with FABE copywriting. Tailor for storefront + marketplace compatibility (Shopify/WooCommerce/Amazon/Flipkart). Provide 3 title variants, 5 crisp benefit-led bullet points, a persuasive description, 15 high-intent backend keywords, and 3 objection-handling FAQs.',
    recommendedInputs: ['product', 'goal', 'targetPlatform'],
  },
  {
    id: 'product-title-optimization',
    name: 'Product Title Optimization',
    category: 'listing',
    audience: ['seller', 'admin'],
    summary: 'Platform-specific title formulas for Amazon, Shopify SEO, WooCommerce, and Flipkart CTR.',
    bestFor: 'Boosting search rankings and click-through rate without keyword stuffing.',
    frameworkSteps: [
      'Front-load brand, core product keyword, and differentiating attribute',
      'Apply platform character limits (Amazon 200 chars, Shopify SEO ≤60–70 chars)',
      'Balance readability for humans with search coverage',
    ],
    outputSections: [
      'Current Title Critique',
      'Amazon / Marketplace Title',
      'Shopify / WooCommerce SEO Title',
      'Flipkart Title Variant',
      'Keyword Coverage Notes',
    ],
    promptGuidance:
      'Use the Nexscope product-title-optimization framework. Return distinct optimized titles respecting platform conventions (Amazon max 200 chars, Shopify/WooCommerce SEO meta title 55–70 chars, Flipkart concise attribute format), plus CTR rationale and character counts.',
    recommendedInputs: ['product', 'targetPlatform'],
  },
  {
    id: 'competitive-pricing-strategy',
    name: 'Competitive Pricing Strategy',
    category: 'strategy',
    audience: ['seller', 'admin'],
    summary: 'Margin-safe price positioning, promo rules, bundles, and tiered discounts across channels.',
    bestFor: 'Setting channel price multipliers and protecting contribution margin.',
    frameworkSteps: [
      'Establish price floor from COGS, shipping, fees, and returns provision',
      'Compare value positioning (economy, parity, premium)',
      'Design bundles, free-shipping threshold (+20–30% above AOV), and promo guardrails',
    ],
    outputSections: [
      'Margin Floor & Target Price',
      'Channel Price Multiplier Guide',
      'Bundle & Tiered Pricing Ideas',
      'Promotional Guardrails',
    ],
    promptGuidance:
      'Use the Nexscope competitive-pricing-strategy framework. Calculate minimum profitable price considering 3% payment fees, 5% returns provision, and marketplace fees (Amazon ~15%, Shopify/WooCommerce ~2–3%). Recommend QuickSync price rates and bundle tiers to increase AOV safely.',
    recommendedInputs: ['product', 'goal', 'targetPlatform'],
  },
  {
    id: 'ecommerce-email-marketing-builder',
    name: 'Email Marketing Flows',
    category: 'marketing',
    audience: ['admin', 'seller'],
    summary: 'Copy-ready Welcome, Cart Abandonment, Post-Purchase, and Win-Back email sequences.',
    bestFor: 'Turning one-time buyers into repeat customers (benchmark repeat rate ~28%).',
    frameworkSteps: [
      'Prioritize highest-ROI flows: Welcome, Abandoned Cart, Post-Purchase, Win-Back',
      'Segment by RFM / purchase history',
      'Write subject lines, preview text, send timing, and CTA copy',
    ],
    outputSections: [
      'Recommended Flow Priority',
      'Welcome & Cart Abandon Sequence',
      'Post-Purchase & Win-Back Emails',
      'Segmentation Rules',
      'Expected KPIs',
    ],
    promptGuidance:
      'Use the Nexscope ecommerce-email-marketing-builder framework. Produce copy-paste-ready email sequences (subject lines, preview text, concise body copy, timing, and CTA) for Welcome (3 emails), Abandoned Cart (3 emails), Post-Purchase (2 emails), and Win-Back (1 email), plus simple segmentation rules.',
    recommendedInputs: ['product', 'goal', 'stage'],
  },
  {
    id: 'ecommerce-ppc-strategy-planner',
    name: 'PPC Strategy Planner',
    category: 'marketing',
    audience: ['admin', 'seller'],
    summary: 'Budget allocation across Google Shopping, Meta, and TikTok with break-even ROAS targets.',
    bestFor: 'Planning profitable paid acquisition without wasting ad spend.',
    frameworkSteps: [
      'Calculate break-even ROAS (1 ÷ contribution margin %)',
      'Select ad channels suited to product intent and visual appeal',
      'Allocate test budget across prospecting, retargeting, and brand defense',
    ],
    outputSections: [
      'Break-Even & Target ROAS',
      'Channel Mix & Budget Split',
      'Campaign Structure',
      'Creative & Keyword Hooks',
      'Kill / Scale Rules',
    ],
    promptGuidance:
      'Use the Nexscope ecommerce-ppc-strategy-planner framework. Compute break-even and target ROAS, split the monthly budget across Google Shopping, Meta Ads, and marketplace ads, outline campaign structure, and define clear 14-day kill/scale thresholds.',
    recommendedInputs: ['product', 'monthlyBudget', 'goal'],
  },
  {
    id: 'conversion-rate-optimization',
    name: 'Conversion & Checkout CRO',
    category: 'conversion',
    audience: ['admin', 'seller'],
    summary: 'High-impact product page, mobile UX, trust-signal, and checkout friction audits.',
    bestFor: 'Lifting conversion rate (avg 1.5%–3%) before spending more on traffic.',
    frameworkSteps: [
      'Audit mobile experience (60%+ of traffic is mobile)',
      'Strengthen trust signals (reviews, return policy, shipping clarity)',
      'Remove checkout friction and add high-intent cart upsells',
    ],
    outputSections: [
      'Top Conversion Leaks',
      'Product Page Quick Wins',
      'Checkout Friction Fixes',
      'A/B Test Backlog',
    ],
    promptGuidance:
      'Use the Nexscope conversion-rate-optimization and ecommerce-checkout-optimization frameworks. Prioritize mobile UX, social proof, shipping transparency, payment trust, and cart upsell thresholds. Rank A/B tests by Impact vs Effort.',
    recommendedInputs: ['product', 'bottleneck', 'goal'],
  },
  {
    id: 'multichannel-ecommerce',
    name: 'Multichannel Expansion Plan',
    category: 'channels',
    audience: ['admin', 'seller'],
    summary: 'Readiness scoring and rollout plan across Shopify, WooCommerce, Amazon, and Flipkart.',
    bestFor: 'Deciding which marketplace to activate next in QuickSync and in what order.',
    frameworkSteps: [
      'Score operational and margin readiness before adding channels',
      'Match catalog SKUs to channel strengths and fee profiles',
      'Sequence rollout with Preview dry-runs and SKU price multipliers',
    ],
    outputSections: [
      'Readiness Assessment',
      'Recommended Channel Order',
      'Pricing & Margin Adjustments',
      '30-Day QuickSync Rollout',
    ],
    promptGuidance:
      'Use the Nexscope multichannel-ecommerce framework integrated with AWF Store QuickSync (Shopify, WooCommerce, Amazon, Flipkart). Recommend rollout order, channel fee adjustments, price-rate multipliers, conflict handling, and dry-run Preview verification steps.',
    recommendedInputs: ['stage', 'targetPlatform', 'goal'],
  },
  {
    id: 'product-launch-strategy',
    name: 'Product Launch Playbook',
    category: 'channels',
    audience: ['seller', 'admin'],
    summary: '3-phase launch plan: Owned Audience → Paid & Social → Marketplace rollout.',
    bestFor: 'Launching new SKUs or seasonal drops with minimal wasted CAC.',
    frameworkSteps: [
      'Phase 1: Owned audience waitlist for initial reviews and low CAC',
      'Phase 2: Paid ads, creator seeding, and live shopping broadcasts',
      'Phase 3: Roll out proven SKUs to Amazon and Flipkart',
    ],
    outputSections: [
      'Pre-Launch Checklist',
      'Launch Week Schedule',
      'Pricing & Offer Strategy',
      'Post-Launch Review Plan',
    ],
    promptGuidance:
      'Use the Nexscope product-launch-strategy 3-phase framework (Owned audience → Paid/social/live stream → Marketplace expansion). Include inventory prep, promo offer, review generation plan, and post-launch KPI checks.',
    recommendedInputs: ['product', 'targetPlatform', 'goal'],
  },
];

export function calculateUnitEconomics(input: UnitEconomicsInput): UnitEconomicsResult {
  const safeVisitors = Math.max(1, Number(input.monthlyVisitors) || 1);
  const safeOrders = Math.max(0, Number(input.monthlyOrders) || 0);
  const safeAov = Math.max(1, Number(input.aov) || 1);
  const safeConvPct = Math.max(0.1, Number(input.conversionRatePct) || 0.1);
  const safeFreq = Math.max(0.5, Number(input.purchaseFrequency) || 1);
  const safeLifespan = Math.max(0.5, Number(input.lifespanYears) || 1);
  const safeGrossMargin = Math.min(95, Math.max(5, Number(input.grossMarginPct) || 50));
  const safeCogs = Math.max(0, Number(input.cogsPct) || 0);
  const safeShipping = Math.max(0, Number(input.shippingPct) || 0);
  const safePackaging = Math.max(0, Number(input.packagingPct) || 0);
  const safeNewCustomers = Math.max(1, Number(input.newCustomers) || 1);
  const safeSpend = Math.max(0, Number(input.acquisitionSpend) || 0);

  // Per skill formula: processing (3%) + returns provision (5%)
  const processingPct = 3;
  const returnsPct = 5;
  const contributionMarginPct = parseFloat(
    (100 - safeCogs - safeShipping - processingPct - safePackaging - returnsPct).toFixed(1)
  );

  const cac = safeSpend > 0 ? parseFloat((safeSpend / safeNewCustomers).toFixed(2)) : 0;
  const ltv = parseFloat((safeAov * safeFreq * safeLifespan * (safeGrossMargin / 100)).toFixed(2));
  const ltvToCacRatio = cac > 0 ? parseFloat((ltv / cac).toFixed(2)) : 0;
  const contribPerOrder = safeAov * Math.max(0.01, contributionMarginPct / 100);
  const paybackMonths = cac > 0 ? parseFloat((cac / contribPerOrder).toFixed(1)) : 0;

  let ltvStatus: 'healthy' | 'warning' | 'critical' = 'warning';
  let ltvStatusLabel = 'Add acquisition spend to score';
  if (cac > 0) {
    if (ltvToCacRatio < 1) {
      ltvStatus = 'critical';
      ltvStatusLabel = 'Critical (< 1:1 — losing money per buyer)';
    } else if (ltvToCacRatio < 2) {
      ltvStatus = 'warning';
      ltvStatusLabel = 'Marginal (1–2:1 — tighten CAC or raise LTV)';
    } else if (ltvToCacRatio < 3) {
      ltvStatus = 'warning';
      ltvStatusLabel = 'Functional (2–3:1 — improve retention)';
    } else if (ltvToCacRatio <= 5) {
      ltvStatus = 'healthy';
      ltvStatusLabel = 'Healthy (3–5:1 growth target)';
    } else {
      ltvStatus = 'healthy';
      ltvStatusLabel = 'Strong (> 5:1 — room to invest in growth)';
    }
  }

  const contributionStatus: 'healthy' | 'warning' | 'critical' =
    contributionMarginPct >= 40 ? 'healthy' : contributionMarginPct >= 20 ? 'warning' : 'critical';

  const repeatStatus: 'healthy' | 'warning' | 'critical' =
    input.repeatPurchaseRatePct >= 28 ? 'healthy' : input.repeatPurchaseRatePct >= 15 ? 'warning' : 'critical';

  const conversionStatus: 'healthy' | 'warning' | 'critical' =
    safeConvPct >= 2.8 ? 'healthy' : safeConvPct >= 1.5 ? 'warning' : 'critical';

  const baseRevenue = Math.max(
    Number(input.monthlyRevenue) || 0,
    safeVisitors * (safeConvPct / 100) * safeAov
  );

  // Determine highest-leverage variable from benchmarks
  let recommendedLever: 'Traffic' | 'Conversion Rate' | 'AOV' | 'Purchase Frequency' = 'Conversion Rate';
  if (safeConvPct < 2.0) {
    recommendedLever = 'Conversion Rate';
  } else if (input.repeatPurchaseRatePct < 22) {
    recommendedLever = 'Purchase Frequency';
  } else if (safeOrders < 50 && safeVisitors < 2000) {
    recommendedLever = 'Traffic';
  } else {
    recommendedLever = 'AOV';
  }

  const leverImpacts: UnitEconomicsResult['leverImpacts'] = [
    {
      lever: 'Traffic',
      currentValue: `${Math.round(safeVisitors).toLocaleString()} visits`,
      projectedValue: `${Math.round(safeVisitors * 1.2).toLocaleString()} visits`,
      revenueDeltaPct: 20,
      projectedRevenue: parseFloat((baseRevenue * 1.2).toFixed(2)),
      benchmarkNote: 'Costs ad spend or 3–6 mo SEO; prioritize if conversion > 2%.',
    },
    {
      lever: 'Conversion Rate',
      currentValue: `${safeConvPct.toFixed(1)}%`,
      projectedValue: `${(safeConvPct * 1.2).toFixed(2)}%`,
      revenueDeltaPct: 20,
      projectedRevenue: parseFloat((baseRevenue * 1.2).toFixed(2)),
      benchmarkNote: 'Avg 1.5%–3% (email ~5.3%, organic ~2.8%, paid ~1.9%).',
    },
    {
      lever: 'AOV',
      currentValue: `$${safeAov.toFixed(2)}`,
      projectedValue: `$${(safeAov * 1.2).toFixed(2)}`,
      revenueDeltaPct: 20,
      projectedRevenue: parseFloat((baseRevenue * 1.2).toFixed(2)),
      benchmarkNote: 'Zero extra CAC via bundles, tiers & free-shipping threshold.',
    },
    {
      lever: 'Purchase Frequency',
      currentValue: `${safeFreq.toFixed(1)}× / yr`,
      projectedValue: `${(safeFreq * 1.2).toFixed(2)}× / yr`,
      revenueDeltaPct: 20,
      projectedRevenue: parseFloat((baseRevenue * 1.2).toFixed(2)),
      benchmarkNote: '5% retention lift can drive 25%–95% more profit (avg repeat ~28%).',
    },
  ];

  return {
    cac,
    ltv,
    ltvToCacRatio,
    ltvStatus,
    ltvStatusLabel,
    contributionMarginPct,
    contributionStatus,
    paybackMonths,
    repeatStatus,
    conversionStatus,
    leverImpacts,
    recommendedLever,
  };
}

export function buildFallbackSkillReport(params: {
  skill: EcommerceSkill;
  stage?: string;
  goal?: string;
  bottleneck?: string;
  targetPlatform?: string;
  monthlyBudget?: string;
  storeSummary?: {
    revenue?: number;
    ordersCount?: number;
    salesCount?: number;
    usersCount?: number;
    conversionRate?: number;
    aov?: number;
    topProductNames?: string[];
  };
  product?: {
    name?: string;
    category?: string;
    brand?: string;
    price?: number;
    sku?: string;
    stock?: number;
    description?: string;
  };
}): string {
  const { skill, stage, goal, bottleneck, targetPlatform, monthlyBudget, storeSummary, product } = params;
  const prodName = product?.name || storeSummary?.topProductNames?.[0] || 'your top SKU';
  const platform = targetPlatform || 'Shopify / WooCommerce / Amazon / Flipkart';
  const stageLabel = BUSINESS_STAGES.find((s) => s.id === stage)?.label || stage || 'Growing';
  const rev = Number(storeSummary?.revenue || 0).toFixed(2);
  const aov = Number(storeSummary?.aov || product?.price || 0).toFixed(2);
  const conv = Number(storeSummary?.conversionRate || 2.4).toFixed(1);

  if (skill.id === 'ecommerce-growth-strategy') {
    return `# Growth Strategy — ${prodName}

## Business Snapshot
- Stage: ${stageLabel}
- Revenue tracked: $${rev} | AOV: $${aov} | Conversion: ${conv}%
- Primary bottleneck: ${bottleneck || 'Conversion & repeat purchase rate'}
- Goal: ${goal || 'Increase profitable monthly revenue'}
- Active target channels: ${platform}

## Growth Equation Diagnosis
Revenue = Traffic × Conversion Rate × AOV × Purchase Frequency
- Start with **${Number(conv) < 2.2 ? 'Conversion Rate' : 'Retention & AOV'}** before raising paid acquisition spend.
- Setting a free-shipping threshold ~25% above current AOV ($${(Number(aov) * 1.25).toFixed(2)}) lifts cart size with zero extra CAC.

## E-Commerce Ansoff Matrix
- **Penetrate (Low risk):** Improve mobile product pages, reviews, and abandoned-cart email recovery.
- **Product Expansion (Low–Medium risk):** Bundle ${prodName} with complementary accessories from your catalog.
- **Channel Expansion (Medium risk):** Enable QuickSync Preview dry-runs for ${platform} once margins cover channel fees.
- **Diversification (High risk):** Defer unrelated categories until repeat rate exceeds 25% and contribution margin exceeds 40%.

## Top 3 Growth Priorities
1. **Fix Conversion & Checkout Leaks (High Impact / Low Effort):** Audit mobile PDP photos, return policy clarity, and express checkout.
2. **Automate Retention Flows (High Impact / Low Effort):** Launch Welcome, Cart Abandonment, and 14-day Post-Purchase review requests.
3. **Controlled Channel Rollout (High Impact / Medium Effort):** Set SKU price multipliers in QuickSync to absorb marketplace fees before pushing live stock.

## 90-Day Roadmap
- **Days 1–30 (Foundation):** Lock unit economics floor (3% processing + 5% returns), deploy email basics, polish top 5 SKUs.
- **Days 31–60 (Build):** Launch bundle tiers around ${prodName}, run CRO tests on PDP/cart, test QuickSync Preview mode.
- **Days 61–90 (Scale):** Expand winning channel/ad set (${monthlyBudget || 'reinvest profits'}), collect UGC reviews, evaluate adjacent SKUs.

## Next Steps This Week
- Run the Unit Economics calculator above with your real COGS and ad spend.
- Pick 3 top SKUs and optimize titles/descriptions with the Seller Growth & Skills toolkit.`;
  }

  return `# ${skill.name} — ${prodName}

## Scope
- Target platform: ${platform}
- Stage: ${stageLabel}
- Goal: ${goal || 'Improve conversion, margin, and discoverability'}
${product?.price ? `- Current price: $${Number(product.price).toFixed(2)} | Stock: ${product.stock ?? 'N/A'} | SKU: ${product.sku || 'N/A'}\n` : ''}
## Structured Playbook
${skill.frameworkSteps.map((step, i) => `${i + 1}. **${step}**`).join('\n')}

## Recommended Deliverables
${skill.outputSections.map((sec) => `- **${sec}:** Tailor specifically to ${prodName} on ${platform}, verifying positive contribution margin after 3% payment fees and 5% returns provision.`).join('\n')}

## Immediate Action Items
- Apply the recommendations to **${prodName}** first and measure CTR, conversion rate, and AOV over 14 days.
- Keep **Preview** enabled in QuickSync before pushing updated prices or inventory to live marketplaces.`;
}
