"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  Download,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";
import {
  FundProfile,
  HorizonComplianceSummary,
  OptimizationResult,
  OptimizerSettings,
  ProposedDeal,
  STANDARD_TENORS,
  TenorCode,
  TENOR_MAP,
} from "@/types/mmf";
import { addCalendarDays } from "@/lib/horizonEngine";
import { createManualDeal } from "@/lib/optimizer";
import { exportMasterWorkbook, formatDealSummaryText } from "@/lib/excelAndPaste";
import { formatBps, formatCurrency, formatDays, formatPct } from "@/lib/formatters";
import { StatusPill } from "./HorizonProFormaView";

interface OptimizerBlotterViewProps {
  fund: FundProfile;
  summary: HorizonComplianceSummary;
  lastOptResult: OptimizationResult | null;
  onRunOptimize: () => void;
  onUpdateSettings: (settings: OptimizerSettings) => void;
  onUpdateDeals: (deals: ProposedDeal[]) => void;
}

export default function OptimizerBlotterView({
  fund,
  summary,
  lastOptResult,
  onRunOptimize,
  onUpdateSettings,
  onUpdateDeals,
}: OptimizerBlotterViewProps) {
  const [showSettings, setShowSettings] = useState(false);
  const [copied, setCopied] = useState(false);
  const [addingManual, setAddingManual] = useState(false);
  const [manualBank, setManualBank] = useState(fund.counterparties[0]?.bankName ?? "Bank Alpha");
  const [manualTenor, setManualTenor] = useState<TenorCode>("1M");
  const [manualAmount, setManualAmount] = useState(fund.currency === "HKD" ? "50000000" : "10000000");

  const { currency, optimizerSettings: settings, proposedDeals } = fund;

  const getQuotedRate = (bankName: string, tenor: TenorCode): number => {
    const q = fund.rateQuotes.find((r) => r.bankName.toLowerCase() === bankName.toLowerCase());
    return q?.rates[tenor] ?? 0;
  };

  const handleToggleLock = (id: string) => {
    onUpdateDeals(proposedDeals.map((d) => (d.id === id ? { ...d, locked: !d.locked } : d)));
  };

  const handleAmountChange = (id: string, val: string) => {
    const num = Math.max(0, Number(val) || 0);
    onUpdateDeals(
      proposedDeals.map((d) => (d.id === id ? { ...d, amount: num, locked: true } : d))
    );
  };

  const handleTenorChange = (id: string, newTenor: TenorCode) => {
    const def = TENOR_MAP[newTenor];
    onUpdateDeals(
      proposedDeals.map((d) => {
        if (d.id !== id) return d;
        const quoted = getQuotedRate(d.bankName, newTenor);
        return {
          ...d,
          tenor: newTenor,
          tenorDays: def.days,
          proFormaBucket: def.proFormaRow,
          maturityDate: addCalendarDays(fund.baseDate, def.days),
          ratePct: quoted > 0 ? quoted : d.ratePct,
          locked: true,
        };
      })
    );
  };

  const handleRateChange = (id: string, val: string) => {
    const num = Math.max(0, Number(val) || 0);
    onUpdateDeals(
      proposedDeals.map((d) => (d.id === id ? { ...d, ratePct: num, locked: true } : d))
    );
  };

  const handleDeleteDeal = (id: string) => {
    onUpdateDeals(proposedDeals.filter((d) => d.id !== id));
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    const bank = manualBank || fund.counterparties[0]?.bankName;
    const amt = Number(manualAmount) || 0;
    if (!bank || amt <= 0) return;
    const rate = getQuotedRate(bank, manualTenor) || 4.0;
    const deal = createManualDeal(bank, manualTenor, amt, rate, fund.baseDate, 0);
    onUpdateDeals([...proposedDeals, deal]);
    setAddingManual(false);
  };

  const handleCopySummary = async () => {
    const text = formatDealSummaryText(fund, summary, proposedDeals);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const roundingOptions =
    currency === "HKD"
      ? [
          { label: "Exact ($1)", value: 0 },
          { label: "HK$5M", value: 5_000_000 },
          { label: "HK$10M", value: 10_000_000 },
          { label: "HK$25M", value: 25_000_000 },
        ]
      : [
          { label: "Exact ($1)", value: 0 },
          { label: "$500K", value: 500_000 },
          { label: "$1M", value: 1_000_000 },
          { label: "$2M", value: 2_000_000 },
        ];

  return (
    <div className="space-y-6">
      {/* Optimizer Blotter Card */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Horizon-Aware Deposit Placement Optimizer &amp; Deal Blotter ({fund.code})
            </h2>
            <p className="text-xs text-slate-500">
              {lastOptResult
                ? lastOptResult.message
                : `Automatically places excess T+0 cash across tenors & issuers while keeping all 8 days (T+0..T+6) compliant. Every deal syncs live to the ${fund.sheetName} Pro Forma grid.`}
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                showSettings
                  ? "border-blue-300 bg-blue-50 text-blue-700"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              Optimizer Controls
            </button>
            <button
              type="button"
              onClick={onRunOptimize}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Run Yield Optimizer
            </button>
          </div>
        </div>

        {/* Settings Drawer */}
        {showSettings && (
          <div className="no-print border-b border-slate-200 bg-blue-50/30 px-5 py-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Target Custodian Cash (% NAV)
                </label>
                <input
                  type="number"
                  step={0.5}
                  min={0}
                  max={9.5}
                  value={settings.targetCustodianCashPct}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      targetCustodianCashPct: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="font-mono-tabular w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  Template target: ~5.0% (&lt;10% hard cap)
                </p>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Ticket Rounding Step
                </label>
                <select
                  value={settings.roundingStep}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, roundingStep: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {roundingOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Min Ticket Size ({currency})
                </label>
                <input
                  type="number"
                  step={currency === "HKD" ? 5_000_000 : 1_000_000}
                  value={settings.minTicketSize}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      minTicketSize: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="font-mono-tabular w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Safety Buffers (WAM / DLA / Issuer)
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={settings.useSafetyBuffers}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, useSafetyBuffers: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-blue-600"
                  />
                  Apply safety margins
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Binding Constraints Strip */}
        {lastOptResult && lastOptResult.bindingConstraints.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-2 text-[11px]">
            <span className="font-semibold text-slate-600">Binding Horizon Constraints:</span>
            {lastOptResult.bindingConstraints.map((c) => (
              <span
                key={c}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700"
              >
                {c}
              </span>
            ))}
          </div>
        )}

        {/* Deal Blotter Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="no-print w-10 px-4 py-2.5 text-center">Lock</th>
                <th className="px-4 py-2.5">Issuer / Bank</th>
                <th className="px-4 py-2.5">Tenor</th>
                <th className="px-4 py-2.5">Pro Forma Line</th>
                <th className="px-4 py-2.5">Maturity</th>
                <th className="px-4 py-2.5 text-right">Principal ({currency})</th>
                <th className="px-4 py-2.5 text-right">Rate (%)</th>
                <th className="px-4 py-2.5 text-right">Est. Interest</th>
                <th className="no-print w-10 px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {proposedDeals.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-8 text-center text-slate-500">
                    No proposed placements yet. Click{" "}
                    <button
                      type="button"
                      onClick={onRunOptimize}
                      className="font-semibold text-blue-600 hover:underline"
                    >
                      Run Yield Optimizer
                    </button>{" "}
                    to generate optimal placements synchronized with {fund.sheetName}.
                  </td>
                </tr>
              ) : (
                proposedDeals.map((deal) => {
                  const estInterest =
                    (deal.amount * (deal.ratePct / 100) * deal.tenorDays) / fund.dayCountBasis;
                  const bucketLabel =
                    deal.proFormaBucket === "dailyTd"
                      ? "Routine Daily TD"
                      : deal.proFormaBucket === "weeklyTd"
                        ? "Routine Weekly TD"
                        : deal.proFormaBucket === "tnTd"
                          ? "Routine T/N TD"
                          : "1. Additional TD/CD/CP";
                  return (
                    <tr
                      key={deal.id}
                      className={deal.locked ? "bg-blue-50/30" : "hover:bg-slate-50/70"}
                    >
                      <td className="no-print px-4 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleLock(deal.id)}
                          className={`rounded-md p-1 ${
                            deal.locked
                              ? "bg-blue-100 text-blue-700"
                              : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          }`}
                        >
                          {deal.locked ? (
                            <Lock className="h-3.5 w-3.5" />
                          ) : (
                            <Unlock className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{deal.bankName}</td>
                      <td className="px-4 py-2.5">
                        <select
                          value={deal.tenor}
                          onChange={(e) => handleTenorChange(deal.id, e.target.value as TenorCode)}
                          className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                        >
                          {STANDARD_TENORS.filter((t) => t.code !== "T/N").map((t) => (
                            <option key={t.code} value={t.code}>
                              {t.code} ({t.days}d)
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                          {bucketLabel}
                        </span>
                      </td>
                      <td className="font-mono-tabular px-4 py-2.5 text-slate-600">
                        {deal.maturityDate}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          step={settings.roundingStep || 1_000_000}
                          value={deal.amount}
                          onChange={(e) => handleAmountChange(deal.id, e.target.value)}
                          className="font-mono-tabular w-32 rounded border border-slate-200 bg-white px-2 py-1 text-right font-semibold text-slate-900"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          step={0.01}
                          value={deal.ratePct}
                          onChange={(e) => handleRateChange(deal.id, e.target.value)}
                          className="font-mono-tabular w-20 rounded border border-slate-200 bg-white px-2 py-1 text-right font-medium text-emerald-700"
                        />
                      </td>
                      <td className="font-mono-tabular px-4 py-2.5 text-right text-slate-700">
                        {formatCurrency(estInterest, currency)}
                      </td>
                      <td className="no-print px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteDeal(deal.id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {proposedDeals.length > 0 && (
              <tfoot className="border-t border-slate-200 bg-slate-50/80 font-semibold text-slate-900">
                <tr>
                  <td className="no-print" />
                  <td colSpan={4} className="px-4 py-2.5 text-xs">
                    Total Deployed ({proposedDeals.length} ticket{proposedDeals.length === 1 ? "" : "s"}) • Yield Lift:{" "}
                    <span className="font-mono-tabular text-emerald-700">
                      {formatBps(summary.incrementalYieldBps)}
                    </span>
                  </td>
                  <td className="font-mono-tabular px-4 py-2.5 text-right">
                    {formatCurrency(summary.totalProposedPlacement, currency)}
                  </td>
                  <td className="font-mono-tabular px-4 py-2.5 text-right text-emerald-700">
                    {summary.totalProposedPlacement > 0
                      ? formatPct(
                          proposedDeals.reduce((s, d) => s + d.amount * d.ratePct, 0) /
                            summary.totalProposedPlacement,
                          3
                        )
                      : "—"}
                  </td>
                  <td className="font-mono-tabular px-4 py-2.5 text-right">
                    {formatCurrency(
                      proposedDeals.reduce(
                        (s, d) => s + (d.amount * (d.ratePct / 100) * d.tenorDays) / fund.dayCountBasis,
                        0
                      ),
                      currency
                    )}
                  </td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Footer Actions */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/60 px-5 py-3">
          {addingManual ? (
            <form onSubmit={handleAddManual} className="flex flex-wrap items-center gap-2">
              <select
                value={manualBank}
                onChange={(e) => setManualBank(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {fund.counterparties
                  .filter((c) => c.approved)
                  .map((c) => (
                    <option key={c.id} value={c.bankName}>
                      {c.bankName}
                    </option>
                  ))}
              </select>
              <select
                value={manualTenor}
                onChange={(e) => setManualTenor(e.target.value as TenorCode)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {STANDARD_TENORS.filter((t) => t.code !== "T/N").map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.code}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={manualAmount}
                onChange={(e) => setManualAmount(e.target.value)}
                className="font-mono-tabular w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
              >
                Add &amp; Lock
              </button>
              <button
                type="button"
                onClick={() => setAddingManual(false)}
                className="px-2 py-1.5 text-xs text-slate-500"
              >
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setManualBank(fund.counterparties.find((c) => c.approved)?.bankName ?? "");
                  setAddingManual(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Manual Deal
              </button>
              {proposedDeals.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateDeals([])}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/60"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear Blotter
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied!" : "Copy Summary"}
            </button>
            <button
              type="button"
              onClick={() => exportMasterWorkbook(fund, summary, proposedDeals)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / PDF Sign-Off
            </button>
          </div>
        </div>
      </section>

      {/* Pre-Trade vs Post-Trade Compliance Table */}
      <section className="print-break-inside-avoid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Pre-Trade vs. Post-Trade Regulatory Crosscheck ({fund.sheetName} + SFC Ch. 8.2)
            </h3>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Post-Trade:</span>
            <StatusPill status={summary.overallPostStatus} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-2.5">Guideline</th>
                <th className="px-4 py-2.5 text-right">Pre-Trade</th>
                <th className="px-2 py-2.5" />
                <th className="px-4 py-2.5 text-right">Post-Trade</th>
                <th className="px-4 py-2.5 text-right">Limit</th>
                <th className="px-4 py-2.5 text-right">Headroom</th>
                <th className="px-4 py-2.5 text-center">Pre</th>
                <th className="px-4 py-2.5 text-center">Post</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.rules.map((r) => {
                const fmt = (v: number) => (r.unit === "days" ? formatDays(v) : formatPct(v));
                return (
                  <tr
                    key={r.key}
                    className={
                      r.postStatus === "breach"
                        ? "bg-rose-50/40"
                        : r.postStatus === "warn"
                          ? "bg-amber-50/30"
                          : "hover:bg-slate-50/70"
                    }
                  >
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{r.label}</div>
                      <div className="text-[11px] text-slate-500">{r.detail}</div>
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right text-slate-600">
                      {fmt(r.preTradeValue)}
                    </td>
                    <td className="px-2 py-3 text-center text-slate-400">
                      <ArrowRight className="mx-auto h-3.5 w-3.5" />
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right font-semibold text-slate-900">
                      {fmt(r.postTradeValue)}
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-right text-slate-600">
                      {r.direction === "max" ? "< " : "> "}
                      {fmt(r.limitValue)}
                    </td>
                    <td
                      className={`font-mono-tabular px-4 py-3 text-right font-medium ${
                        r.headroom < 0 ? "text-rose-600" : "text-emerald-700"
                      }`}
                    >
                      {r.headroom >= 0 ? "+" : ""}
                      {fmt(r.headroom)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <StatusPill status={r.preStatus} />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <StatusPill status={r.postStatus} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Issuer Exposure Utilization Bars */}
      <section className="print-break-inside-avoid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Issuer Concentration Crosscheck (Max {fund.rules.maxSingleIssuerPct}% per Issuer)
            </h3>
          </div>
          <div className="flex items-center gap-3 text-[10px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-slate-400" /> Existing Routine + Non-Routine
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-blue-600" /> Proposed Placement
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 divide-y divide-slate-100 p-4 md:grid-cols-2 md:gap-x-8 md:divide-y-0">
          {summary.issuers.map((iss) => {
            const existPct = iss.capAmount > 0 ? Math.min(100, (iss.preTradeTotalAmount / iss.capAmount) * 100) : 0;
            const propPct =
              iss.capAmount > 0
                ? Math.min(100 - existPct, (iss.proposedDealsAmount / iss.capAmount) * 100)
                : 0;
            return (
              <div key={iss.bankName} className="py-2.5 border-b border-slate-100 last:border-b-0">
                <div className="mb-1 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">{iss.bankName}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                      {iss.creditRating}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[11px] text-slate-600">
                      {formatCurrency(iss.postTradeTotalAmount, currency, true)} /{" "}
                      {formatCurrency(iss.capAmount, currency, true)}
                    </span>
                    <span className="font-mono-tabular w-12 text-right font-bold text-slate-900">
                      {formatPct(iss.postTradePct)}
                    </span>
                    <StatusPill status={iss.status} />
                  </div>
                </div>
                <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="absolute top-0 left-0 h-full bg-slate-400"
                    style={{ width: `${existPct}%` }}
                  />
                  <div
                    className={`absolute top-0 h-full ${
                      iss.status === "breach"
                        ? "bg-rose-500"
                        : iss.status === "warn"
                          ? "bg-amber-500"
                          : "bg-blue-600"
                    }`}
                    style={{ left: `${existPct}%`, width: `${propPct}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                  <span>
                    Pre: {formatCurrency(iss.preTradeTotalAmount, currency, true)}
                    {iss.proposedDealsAmount > 0 && (
                      <span className="ml-1.5 font-medium text-blue-700">
                        + New: {formatCurrency(iss.proposedDealsAmount, currency, true)}
                      </span>
                    )}
                  </span>
                  <span>
                    Room: {formatCurrency(iss.remainingRoomAmount, currency, true)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
