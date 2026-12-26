/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  Target,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Copy,
  Check,
  Loader2,
  ArrowUpRight,
  ShieldCheck,
  Compass,
} from 'lucide-react';
import { AnalyticsSummary } from '../types';
import { useApp } from '../context/AppContext';
import { parseJsonOrNull } from '../utils/safeJson';
import {
  BUSINESS_STAGES,
  BusinessStageId,
  CHANNEL_PROFILES,
  CHANNEL_READINESS_ITEMS,
  ECOMMERCE_SKILLS,
  EXPANSION_RISK_LEVELS,
  UnitEconomicsInput,
  calculateUnitEconomics,
} from '../data/ecommerceSkills';

interface GrowthStrategyPanelProps {
  analytics: AnalyticsSummary;
  onOpenQuickSync?: () => void;
}

const statusClasses = {
  healthy: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/50',
  warning: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/50',
  critical: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-300 dark:border-red-800/50',
};

const statusLabel = {
  healthy: 'Healthy',
  warning: 'Watch',
  critical: 'Critical',
};

export const GrowthStrategyPanel: React.FC<GrowthStrategyPanelProps> = ({
  analytics,
  onOpenQuickSync,
}) => {
  const { formatPrice, showToast } = useApp();

  const initialAov =
    analytics.salesCount > 0 ? parseFloat((analytics.revenue / analytics.salesCount).toFixed(2)) : 65;

  const initialStage: BusinessStageId =
    analytics.revenue >= 200000
      ? 'established'
      : analytics.revenue >= 50000
        ? 'scaling'
        : analytics.revenue >= 10000
          ? 'growing'
          : analytics.revenue > 0
            ? 'early'
            : 'pre-launch';

  const [stageId, setStageId] = useState<BusinessStageId>(initialStage);
  const [inputs, setInputs] = useState<UnitEconomicsInput>({
    monthlyRevenue: parseFloat((analytics.revenue || 12000).toFixed(2)),
    monthlyOrders: Math.max(analytics.salesCount || 0, 120),
    monthlyVisitors: Math.max((analytics.usersCount || 1) * 250, 5000),
    conversionRatePct: analytics.conversionRate || 2.4,
    aov: initialAov,
    grossMarginPct: 60,
    cogsPct: 28,
    shippingPct: 10,
    packagingPct: 4,
    acquisitionSpend: 2500,
    newCustomers: Math.max(analytics.salesCount || 0, 80),
    purchaseFrequency: 1.6,
    lifespanYears: 2,
    repeatPurchaseRatePct: 20,
  });

  const [readiness, setReadiness] = useState<Record<string, boolean>>({
    profitable: true,
    ops_capacity: false,
    inventory_sync: false,
    bandwidth: false,
    fee_model: false,
  });

  const [selectedSkillId, setSelectedSkillId] = useState('ecommerce-growth-strategy');
  const [goal, setGoal] = useState('Grow profitable monthly revenue by 50% over the next 90 days');
  const [bottleneck, setBottleneck] = useState('Not sure — diagnose from my metrics');
  const [targetPlatform, setTargetPlatform] = useState('Shopify, WooCommerce, Amazon, Flipkart');
  const [monthlyBudget, setMonthlyBudget] = useState('$2,000–$10,000');
  const [generating, setGenerating] = useState(false);
  const [report, setReport] = useState('');
  const [copied, setCopied] = useState(false);

  const stage = BUSINESS_STAGES.find((s) => s.id === stageId) || BUSINESS_STAGES[2];
  const metrics = useMemo(() => calculateUnitEconomics(inputs), [inputs]);
  const readinessCount = Object.values(readiness).filter(Boolean).length;
  const topProductName = analytics.topProducts?.[0]?.name || 'your top-selling SKU';
  const secondProductName = analytics.topProducts?.[1]?.name || 'adjacent accessories';

  const updateNumber = (key: keyof UnitEconomicsInput, raw: string) => {
    const val = parseFloat(raw);
    setInputs((prev) => ({ ...prev, [key]: Number.isFinite(val) && val >= 0 ? val : 0 }));
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await fetch('/api/gemini/ecommerce-skill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skillId: selectedSkillId,
          stage: stageId,
          goal,
          bottleneck,
          targetPlatform,
          monthlyBudget,
          unitEconomics: {
            ...inputs,
            cac: metrics.cac,
            ltv: metrics.ltv,
            ltvToCacRatio: metrics.ltvToCacRatio,
            contributionMarginPct: metrics.contributionMarginPct,
            paybackMonths: metrics.paybackMonths,
            recommendedLever: metrics.recommendedLever,
          },
        }),
      });
      const data = await parseJsonOrNull<{ report?: string; message?: string; skillName?: string }>(res);
      if (!res.ok || !data?.report) {
        throw new Error(data?.message || 'Unable to generate strategy report right now.');
      }
      setReport(data.report);
      showToast({
        type: 'success',
        title: 'Strategy Ready',
        message: `${data.skillName || 'Growth Strategy'} generated from your store metrics.`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Generation Failed',
        message: err?.message || 'Could not reach the strategy endpoint.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast({ type: 'info', title: 'Copy manually', message: 'Select the report text to copy.' });
    }
  };

  return (
    <div className="space-y-6" id="growth-strategy-panel">
      {/* Header Banner */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-500 font-mono">
            <Compass className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            eCommerce Growth Strategy
          </div>
          <h3 className="text-xl font-black text-neutral-900 dark:text-white tracking-tight">
            Unit Economics, Ansoff Matrix &amp; 90-Day Roadmap
          </h3>
          <p className="text-xs text-neutral-500 max-w-2xl">
            Pre-filled with your live store revenue ({formatPrice(analytics.revenue)}), orders ({analytics.salesCount}), and conversion ({analytics.conversionRate}%). Adjust any assumption below to stress-test margins and expansion readiness.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {BUSINESS_STAGES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStageId(s.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                stageId === s.id
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Unit Economics Health Check */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 font-mono">CAC</span>
            <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusClasses[metrics.ltvStatus]}`}>
              {statusLabel[metrics.ltvStatus]}
            </span>
          </div>
          <p className="text-2xl font-black font-mono text-neutral-900 dark:text-white">
            {formatPrice(metrics.cac)}
          </p>
          <p className="text-[11px] text-neutral-500">Payback: {metrics.paybackMonths || '—'} mo</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 shadow-xs space-y-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 font-mono block">LTV</span>
          <p className="text-2xl font-black font-mono text-neutral-900 dark:text-white">
            {formatPrice(metrics.ltv)}
          </p>
          <p className="text-[11px] text-neutral-500">{inputs.purchaseFrequency}×/yr · {inputs.lifespanYears} yr</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 font-mono">LTV:CAC</span>
            <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusClasses[metrics.ltvStatus]}`}>
              {statusLabel[metrics.ltvStatus]}
            </span>
          </div>
          <p className="text-2xl font-black font-mono text-neutral-900 dark:text-white">
            {metrics.cac > 0 ? `${metrics.ltvToCacRatio}:1` : '—'}
          </p>
          <p className="text-[11px] text-neutral-500">Target: 3:1–5:1</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 font-mono">Contrib. Margin</span>
            <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusClasses[metrics.contributionStatus]}`}>
              {statusLabel[metrics.contributionStatus]}
            </span>
          </div>
          <p className="text-2xl font-black font-mono text-neutral-900 dark:text-white">
            {metrics.contributionMarginPct}%
          </p>
          <p className="text-[11px] text-neutral-500">Incl. 3% proc. + 5% returns</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 shadow-xs space-y-2 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 font-mono">Repeat Rate</span>
            <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${statusClasses[metrics.repeatStatus]}`}>
              {statusLabel[metrics.repeatStatus]}
            </span>
          </div>
          <p className="text-2xl font-black font-mono text-neutral-900 dark:text-white">
            {inputs.repeatPurchaseRatePct}%
          </p>
          <p className="text-[11px] text-neutral-500">Benchmark: ~28% avg</p>
        </div>
      </div>

      {/* Inputs + Growth Equation Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-2xl p-6 shadow-xs space-y-4">
          <h4 className="text-xs font-black uppercase tracking-wider text-neutral-400 font-mono flex items-center gap-1.5">
            <Target className="h-4 w-4 text-neutral-500" />
            Editable Assumptions
          </h4>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {(
              [
                ['aov', 'AOV ($)', inputs.aov],
                ['conversionRatePct', 'Conversion (%)', inputs.conversionRatePct],
                ['monthlyVisitors', 'Monthly Visitors', inputs.monthlyVisitors],
                ['repeatPurchaseRatePct', 'Repeat Rate (%)', inputs.repeatPurchaseRatePct],
                ['grossMarginPct', 'Gross Margin (%)', inputs.grossMarginPct],
                ['cogsPct', 'COGS (%)', inputs.cogsPct],
                ['shippingPct', 'Shipping (%)', inputs.shippingPct],
                ['packagingPct', 'Packaging (%)', inputs.packagingPct],
                ['acquisitionSpend', 'Ad / Acq. Spend ($)', inputs.acquisitionSpend],
                ['newCustomers', 'New Customers', inputs.newCustomers],
                ['purchaseFrequency', 'Orders / Yr / Buyer', inputs.purchaseFrequency],
                ['lifespanYears', 'Lifespan (Years)', inputs.lifespanYears],
              ] as [keyof UnitEconomicsInput, string, number][]
            ).map(([key, label, value]) => (
              <label key={key} className="block space-y-1">
                <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">{label}</span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={value}
                  onChange={(e) => updateNumber(key, e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-white"
                />
              </label>
            ))}
          </div>
          <p className="text-[11px] text-neutral-500 border-t border-neutral-100 dark:border-neutral-800 pt-3">
            <strong>Diagnosis:</strong> {metrics.ltvStatusLabel}
          </p>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-neutral-400 font-mono flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-emerald-600" />
                Growth Equation Simulator (+20% per lever)
              </h4>
              <p className="text-xs text-neutral-500 mt-1">
                Revenue = Traffic × Conversion Rate × AOV × Purchase Frequency
              </p>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
              Priority: {metrics.recommendedLever}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {metrics.leverImpacts.map((item) => {
              const isTop = item.lever === metrics.recommendedLever;
              return (
                <div
                  key={item.lever}
                  className={`p-4 rounded-xl border transition ${
                    isTop
                      ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
                      : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/30'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-neutral-900 dark:text-white">{item.lever}</span>
                    {isTop && (
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        Top Lever
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-neutral-500 mt-1">
                    {item.currentValue} → <span className="text-neutral-900 dark:text-white font-bold">{item.projectedValue}</span>
                  </p>
                  <p className="text-sm font-black font-mono text-neutral-900 dark:text-white mt-2">
                    {formatPrice(item.projectedRevenue)} / mo
                  </p>
                  <p className="text-[11px] text-neutral-500 mt-1">{item.benchmarkNote}</p>
                </div>
              );
            })}
          </div>

          {/* Stage Playbook */}
          <div className="border-t border-neutral-100 dark:border-neutral-800 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <p className="font-bold text-neutral-900 dark:text-white">
                {stage.label} ({stage.revenueRange}) — Do
              </p>
              <p className="text-[11px] text-neutral-500">{stage.focus}</p>
              <ul className="space-y-1 text-[11px] text-neutral-600 dark:text-neutral-300 mt-1">
                {stage.actions.map((a) => (
                  <li key={a} className="flex items-start gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-1.5">
              <p className="font-bold text-neutral-900 dark:text-white">Avoid at This Stage</p>
              <p className="text-[11px] text-neutral-500">Priority lever: {stage.priorityLever}</p>
              <ul className="space-y-1 text-[11px] text-neutral-600 dark:text-neutral-300 mt-1">
                {stage.donts.map((d) => (
                  <li key={d} className="flex items-start gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Ansoff Matrix */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-2xl p-6 shadow-xs space-y-4">
        <h4 className="text-xs font-black uppercase tracking-wider text-neutral-400 font-mono">
          E-Commerce Ansoff Matrix
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/40 dark:bg-emerald-950/15 space-y-1.5">
            <p className="font-bold text-emerald-800 dark:text-emerald-300">Penetrate (Existing Products × Existing Market) · Low Risk</p>
            <p className="text-neutral-600 dark:text-neutral-300">
              Optimize mobile PDP conversion, add post-purchase review flows, and raise free-shipping threshold to {formatPrice(inputs.aov * 1.25)}.
            </p>
          </div>
          <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/40 dark:bg-amber-950/15 space-y-1.5">
            <p className="font-bold text-amber-800 dark:text-amber-300">Product Expansion (New Products × Existing Market) · Medium Risk</p>
            <p className="text-neutral-600 dark:text-neutral-300">
              Bundle <strong>{topProductName}</strong> with <strong>{secondProductName}</strong>, launch color/size variations, or add repeat refill tiers.
            </p>
          </div>
          <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-800/50 bg-blue-50/40 dark:bg-blue-950/15 space-y-1.5">
            <p className="font-bold text-blue-800 dark:text-blue-300">Channel Expansion (Existing Products × New Market) · Medium Risk</p>
            <p className="text-neutral-600 dark:text-neutral-300">
              Sync top-margin SKUs via QuickSync to Shopify, WooCommerce, Amazon, or Flipkart with fee-adjusted price multipliers.
            </p>
          </div>
          <div className="p-4 rounded-xl border border-red-200 dark:border-red-800/50 bg-red-50/40 dark:bg-red-950/15 space-y-1.5">
            <p className="font-bold text-red-800 dark:text-red-300">Diversification (New Products × New Market) · High Risk</p>
            <p className="text-neutral-600 dark:text-neutral-300">
              Wait until current contribution margin exceeds 40% and repeat purchase rate tops 25% before entering unrelated categories or new regions.
            </p>
          </div>
        </div>
      </div>

      {/* Multichannel Readiness + Expansion Risk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-neutral-400 font-mono flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-neutral-500" />
              Channel Expansion Readiness ({readinessCount}/5)
            </h4>
            {onOpenQuickSync && (
              <button
                type="button"
                onClick={onOpenQuickSync}
                className="text-[11px] font-bold inline-flex items-center gap-1 text-neutral-900 dark:text-white hover:underline cursor-pointer"
              >
                <Layers className="h-3.5 w-3.5" />
                Open QuickSync
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
          </div>
          <div className="space-y-2.5">
            {CHANNEL_READINESS_ITEMS.map((item) => (
              <label
                key={item.id}
                className="flex items-start gap-3 p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 cursor-pointer transition"
              >
                <input
                  type="checkbox"
                  checked={Boolean(readiness[item.id])}
                  onChange={(e) => setReadiness((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                  className="mt-0.5 h-4 w-4 rounded accent-neutral-900 dark:accent-white"
                />
                <div className="text-xs">
                  <p className="font-semibold text-neutral-900 dark:text-white">{item.label}</p>
                  <p className="text-[11px] text-neutral-500">{item.detail}</p>
                </div>
              </label>
            ))}
          </div>
          <p className="text-[11px] text-neutral-500">
            {readinessCount === 5
              ? 'All checks passed — ready to run Preview dry-runs in QuickSync.'
              : 'Complete all 5 checks before pushing live inventory to a new marketplace.'}
          </p>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-2xl p-6 shadow-xs space-y-4">
          <h4 className="text-xs font-black uppercase tracking-wider text-neutral-400 font-mono">
            Supported Channel Fee &amp; Fit Matrix
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[10px] uppercase tracking-wider text-neutral-400 font-mono">
                  <th className="py-2 pr-3">Channel</th>
                  <th className="py-2 pr-3">Fees</th>
                  <th className="py-2">QuickSync Fit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {CHANNEL_PROFILES.map((ch) => (
                  <tr key={ch.id}>
                    <td className="py-2.5 pr-3 font-bold text-neutral-900 dark:text-white whitespace-nowrap">{ch.name}</td>
                    <td className="py-2.5 pr-3 text-neutral-600 dark:text-neutral-400">{ch.fees}</td>
                    <td className="py-2.5 text-neutral-500">{ch.quickSyncNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4 className="text-xs font-black uppercase tracking-wider text-neutral-400 font-mono pt-2">
            Product Expansion Risk Levels
          </h4>
          <div className="space-y-1.5 text-xs">
            {EXPANSION_RISK_LEVELS.map((row) => (
              <div key={row.type} className="flex items-center justify-between gap-2 py-1 border-b border-neutral-100 dark:border-neutral-800/60 last:border-b-0">
                <div>
                  <span className="font-semibold text-neutral-900 dark:text-white">{row.type}</span>
                  <span className="text-[11px] text-neutral-500 block sm:inline sm:ml-2">{row.example}</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                    row.risk === 'Low'
                      ? statusClasses.healthy
                      : row.risk === 'Medium'
                        ? statusClasses.warning
                        : statusClasses.critical
                  }`}
                >
                  {row.risk}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* AI Strategy & 90-Day Roadmap Runner */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-neutral-400 font-mono flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-amber-500" />
              Generate Playbook &amp; 90-Day Roadmap
            </h4>
            <p className="text-xs text-neutral-500 mt-1">
              Runs any curated eCommerce Skill against your live store snapshot and assumptions above.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">Skill Playbook</span>
            <select
              value={selectedSkillId}
              onChange={(e) => setSelectedSkillId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white"
            >
              {ECOMMERCE_SKILLS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">Main Bottleneck</span>
            <select
              value={bottleneck}
              onChange={(e) => setBottleneck(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white"
            >
              <option>Not sure — diagnose from my metrics</option>
              <option>Not enough traffic / visitors</option>
              <option>Traffic but low conversion</option>
              <option>One-time buyers — low repeat rate</option>
              <option>Low average order value</option>
              <option>Maxed out on current channel</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">Monthly Marketing Budget</span>
            <select
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white"
            >
              <option>Under $500</option>
              <option>$500–$2,000</option>
              <option>$2,000–$10,000</option>
              <option>$10,000+</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">Target Channels</span>
            <input
              type="text"
              value={targetPlatform}
              onChange={(e) => setTargetPlatform(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white"
            />
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Describe your growth target..."
            className="flex-1 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-xs text-neutral-900 dark:text-white"
          />
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="px-5 py-2 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-60 transition cursor-pointer shrink-0"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generating ? 'Building Plan...' : 'Generate Growth Plan'}
          </button>
        </div>

        {report && (
          <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950/60 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 font-mono">
                Generated Playbook
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="text-[11px] font-bold inline-flex items-center gap-1 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="p-4 text-xs leading-relaxed whitespace-pre-wrap font-sans text-neutral-800 dark:text-neutral-200 max-h-[480px] overflow-y-auto">
              {report}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
