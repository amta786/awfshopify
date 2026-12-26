/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Sparkles, Copy, Check, Loader2, Compass, CheckCircle2 } from 'lucide-react';
import { Product } from '../types';
import { useApp } from '../context/AppContext';
import { parseJsonOrNull } from '../utils/safeJson';
import { ECOMMERCE_SKILLS } from '../data/ecommerceSkills';

interface SellerSkillsPanelProps {
  products: Product[];
}

export const SellerSkillsPanel: React.FC<SellerSkillsPanelProps> = ({ products }) => {
  const { formatPrice, showToast } = useApp();
  const sellerSkills = useMemo(
    () => ECOMMERCE_SKILLS.filter((s) => s.audience.includes('seller')),
    []
  );

  const [selectedSkillId, setSelectedSkillId] = useState(
    sellerSkills.find((s) => s.id === 'product-description-generator')?.id || sellerSkills[0].id
  );
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [targetPlatform, setTargetPlatform] = useState('All Channels (AWF, Shopify, WooCommerce, Amazon, Flipkart)');
  const [goal, setGoal] = useState('');
  const [customNotes, setCustomNotes] = useState('');
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState('');
  const [copied, setCopied] = useState(false);

  const activeSkill = sellerSkills.find((s) => s.id === selectedSkillId) || sellerSkills[0];
  const selectedProduct = products.find((p) => p.id === selectedProductId) || products[0] || null;

  const handleRunSkill = async () => {
    setRunning(true);
    try {
      const res = await fetch('/api/gemini/ecommerce-skill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skillId: activeSkill.id,
          productId: selectedProduct?.id || undefined,
          targetPlatform,
          goal: goal || activeSkill.bestFor,
          customNotes,
        }),
      });
      const data = await parseJsonOrNull<{ report?: string; message?: string }>(res);
      if (!res.ok || !data?.report) {
        throw new Error(data?.message || 'Unable to generate playbook output right now.');
      }
      setReport(data.report);
      showToast({
        type: 'success',
        title: `${activeSkill.name} Complete`,
        message: selectedProduct
          ? `Tailored playbook ready for ${selectedProduct.name}.`
          : 'Playbook generated from your store catalog.',
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Skill Run Failed',
        message: err?.message || 'Could not reach the eCommerce Skills service.',
      });
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast({ type: 'info', title: 'Copy manually', message: 'Select the output text to copy.' });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="seller-skills-panel">
      {/* Skill Selector List */}
      <div className="lg:col-span-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-neutral-400 font-mono mb-3">
          <Compass className="h-4 w-4" />
          eCommerce Skill Playbooks
        </div>
        {sellerSkills.map((skill) => {
          const active = skill.id === selectedSkillId;
          return (
            <button
              key={skill.id}
              type="button"
              onClick={() => {
                setSelectedSkillId(skill.id);
                setReport('');
              }}
              className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer ${
                active
                  ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                  : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{skill.name}</span>
                <span
                  className={`text-[10px] uppercase font-mono font-bold ${
                    active ? 'text-neutral-300 dark:text-neutral-600' : 'text-neutral-400'
                  }`}
                >
                  {skill.category}
                </span>
              </div>
              <p
                className={`text-[11px] mt-1 leading-snug ${
                  active ? 'text-neutral-200 dark:text-neutral-700' : 'text-neutral-500'
                }`}
              >
                {skill.summary}
              </p>
            </button>
          );
        })}
      </div>

      {/* Execution Workspace */}
      <div className="lg:col-span-8 bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-2xl p-6 shadow-xs space-y-5">
        <div className="space-y-1 border-b border-neutral-100 dark:border-neutral-800 pb-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-black text-neutral-900 dark:text-white tracking-tight">
              {activeSkill.name}
            </h3>
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              {activeSkill.category}
            </span>
          </div>
          <p className="text-xs text-neutral-500">{activeSkill.bestFor}</p>
        </div>

        {/* Framework Steps */}
        <div className="space-y-2">
          <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400 font-mono">
            Framework Steps
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-neutral-700 dark:text-neutral-300">
            {activeSkill.frameworkSteps.map((step) => (
              <li key={step} className="flex items-start gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
              Product from Inventory
            </span>
            <select
              value={selectedProduct?.id || ''}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white"
            >
              <option value="">Entire Store / All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatPrice(p.price)} (Stock: {p.stock})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
              Target Channel
            </span>
            <select
              value={targetPlatform}
              onChange={(e) => setTargetPlatform(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white"
            >
              <option>All Channels (AWF, Shopify, WooCommerce, Amazon, Flipkart)</option>
              <option>Shopify</option>
              <option>WooCommerce</option>
              <option>Amazon</option>
              <option>Flipkart</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
            Goal (optional)
          </span>
          <input
            type="text"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder={activeSkill.bestFor}
            className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white"
          />
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
            Extra Context / Constraints (optional)
          </span>
          <textarea
            rows={2}
            value={customNotes}
            onChange={(e) => setCustomNotes(e.target.value)}
            placeholder="e.g., Target audience, COGS, competitor price, promo deadline..."
            className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white resize-none"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-neutral-500">
            Outputs: {activeSkill.outputSections.join(' · ')}
          </div>
          <button
            type="button"
            disabled={running}
            onClick={handleRunSkill}
            className="px-5 py-2.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xs font-bold inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-60 transition cursor-pointer"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {running ? 'Generating...' : 'Run Skill Playbook'}
          </button>
        </div>

        {report && (
          <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950/60 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 font-mono">
                {activeSkill.name} Output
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
