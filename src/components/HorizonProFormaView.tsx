"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  ComplianceStatus,
  FundProfile,
  HorizonComplianceSummary,
  HorizonDayInput,
  RoutineTdBucket,
  RoutineTdPosition,
} from "@/types/mmf";
import { ImportDatasetType } from "@/lib/excelAndPaste";
import { formatCurrency, formatDays, formatPct } from "@/lib/formatters";
import WamMarginalCalculator from "./WamMarginalCalculator";

interface HorizonProFormaViewProps {
  fund: FundProfile;
  summary: HorizonComplianceSummary;
  onUpdateFund: (updated: FundProfile) => void;
  onRunOptimize: () => void;
  onClearProForma: () => void;
  onOpenImport: (dataset: ImportDatasetType) => void;
}

export function StatusPill({ status, label }: { status: ComplianceStatus; label?: string }) {
  if (status === "pass") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
        <CheckCircle2 className="h-3 w-3" />
        {label ?? "PASS"}
      </span>
    );
  }
  if (status === "warn") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
        <AlertTriangle className="h-3 w-3" />
        {label ?? "WARN"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
      <ShieldAlert className="h-3 w-3" />
      {label ?? "BREACH"}
    </span>
  );
}

function cellStatusClass(status: ComplianceStatus): string {
  if (status === "breach") return "bg-rose-100/90 text-rose-800 font-bold";
  if (status === "warn") return "bg-amber-50 text-amber-800 font-semibold";
  return "bg-emerald-50/50 text-emerald-800 font-medium";
}

function fmtMil(val: number): string {
  if (Math.abs(val) < 0.5) return "—";
  return (val / 1_000_000).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function HorizonProFormaView({
  fund,
  summary,
  onUpdateFund,
  onRunOptimize,
  onClearProForma,
  onOpenImport,
}: HorizonProFormaViewProps) {
  const [unitMode, setUnitMode] = useState<"millions" | "exact">("millions");
  const [addingTd, setAddingTd] = useState(false);
  const [newBucket, setNewBucket] = useState<RoutineTdBucket>("ON");
  const [newIssuer, setNewIssuer] = useState(fund.counterparties[0]?.bankName ?? "Bank Alpha");
  const [newAmount, setNewAmount] = useState(fund.currency === "HKD" ? "100000000" : "10000000");
  const [newMatT, setNewMatT] = useState("1");

  const { currency, rules } = fund;
  const displayAmt = (v: number) =>
    unitMode === "millions" ? fmtMil(v) : Math.abs(v) < 0.5 ? "—" : Math.round(v).toLocaleString("en-US");

  const updateDayField = (
    dayIndex: number,
    field: keyof HorizonDayInput,
    rawVal: string | boolean
  ) => {
    const nextDays = fund.horizonDays.map((d, i) => {
      if (i !== dayIndex) return d;
      if (typeof rawVal === "boolean") {
        return { ...d, [field]: rawVal, label: rawVal ? "Holiday" : `T+${i}` };
      }
      if (field === "date" || field === "label") {
        return { ...d, [field]: rawVal };
      }
      const num = Number(rawVal) || 0;
      // When user edits in Millions mode, convert M -> exact units (except % fields)
      const scaled =
        field === "maturingWithin1WkPct"
          ? num
          : unitMode === "millions"
            ? num * 1_000_000
            : num;
      return { ...d, [field]: scaled };
    });
    onUpdateFund({ ...fund, horizonDays: nextDays });
  };

  const handleEditTd = (id: string, patch: Partial<RoutineTdPosition>) => {
    onUpdateFund({
      ...fund,
      routineTds: fund.routineTds.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    });
  };

  const handleDeleteTd = (id: string) => {
    onUpdateFund({
      ...fund,
      routineTds: fund.routineTds.filter((t) => t.id !== id),
    });
  };

  const handleAddTd = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(newAmount) || 0;
    if (!newIssuer.trim() || amt <= 0) return;
    const weeklyCount = fund.routineTds.filter((t) => t.bucket === "WEEKLY").length;
    const item: RoutineTdPosition = {
      id: `td-${Date.now()}`,
      bucket: newBucket,
      slot: newBucket === "WEEKLY" ? weeklyCount + 1 : undefined,
      issuer: newIssuer.trim(),
      principalPlusInterest: amt,
      maturityTPlus: Number(newMatT) || (newBucket === "WEEKLY" ? 5 : 1),
    };
    onUpdateFund({ ...fund, routineTds: [...fund.routineTds, item] });
    setAddingTd(false);
  };

  const editableFlowRows: Array<{
    key: keyof HorizonDayInput;
    label: string;
    hint: string;
    isStress?: boolean;
  }> = [
    {
      key: "routineDailyTdFlow",
      label: "Routine Daily TD Downsize (+) / Upsize (-)",
      hint: "O/N roll adjustment",
    },
    {
      key: "routineTnTdFlow",
      label: "Routine T/N TD Downsize (+) / Upsize (-)",
      hint: "Reflect v/d changes",
    },
    {
      key: "routineWeeklyTdFlow",
      label: "Routine Weekly TD Downsize (+) / Upsize (-)",
      hint: "1W roll adjustment",
    },
    {
      key: "additionalTd1Flow",
      label: "1. Additional TD / CD / CP Uplift (+) / Placement (-)",
      hint: "New term placement",
    },
    {
      key: "additionalTd2Flow",
      label: "2. Additional TD / CD / CP Uplift (+) / Placement (-)",
      hint: "Secondary placement",
    },
    {
      key: "ustFlow",
      label: "UST Uplift (+) / Placement (-)",
      hint: "Govt / T-Bill",
    },
    {
      key: "testingFlow",
      label: "Testing Inflow (+) / Outflow (-)",
      hint: "Stress shock (adj. NAV)",
      isStress: true,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top KPI Strip Matching HGHKD / HGUSD Core Inputs & Health */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <span>NAV (T+1)</span>
            <span className="font-mono-tabular text-[10px] text-slate-400">C13</span>
          </div>
          <div className="mt-1">
            <input
              type="number"
              step={currency === "HKD" ? 10_000_000 : 1_000_000}
              value={fund.navTPlus1}
              onChange={(e) =>
                onUpdateFund({ ...fund, navTPlus1: Math.max(1, Number(e.target.value) || 0) })
              }
              className="font-mono-tabular w-full rounded border border-transparent bg-transparent text-lg font-bold text-slate-900 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:px-1.5 focus:outline-none"
            />
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {formatCurrency(fund.navTPlus1, currency, true)} • {fund.code}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <span>HSBC Cash Peak</span>
            <StatusPill
              status={
                summary.rules.find((r) => r.key === "custodian_cash_max")?.postStatus ?? "pass"
              }
            />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-tabular text-lg font-bold text-slate-900">
              {formatPct(summary.proFormaPeakCashPct)}
            </span>
            <span className="text-[11px] text-slate-400">
              (Base {formatPct(summary.baselinePeakCashPct)})
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Cap &lt; {rules.maxCustodianCashPct}% • Min: {formatPct(summary.proFormaMinCashPct)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <span>Min Daily Liq</span>
            <StatusPill
              status={summary.rules.find((r) => r.key === "daily_liquidity")?.postStatus ?? "pass"}
            />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-tabular text-lg font-bold text-slate-900">
              {formatPct(summary.proFormaMinDailyLiqPct)}
            </span>
            <span className="text-[11px] text-slate-400">
              (Base {formatPct(summary.baselineMinDailyLiqPct)})
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Floor &gt; {rules.minDailyLiquidityPct}% across T+0..T+6
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <span>Min Weekly Liq</span>
            <StatusPill
              status={summary.rules.find((r) => r.key === "weekly_liquidity")?.postStatus ?? "pass"}
            />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-tabular text-lg font-bold text-slate-900">
              {formatPct(summary.proFormaMinWeeklyLiqPct)}
            </span>
            <span className="text-[11px] text-slate-400">
              (Base {formatPct(summary.baselineMinWeeklyLiqPct)})
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Floor &gt; {rules.minWeeklyLiquidityPct}% across T+0..T+6
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <span>Phoenix WAM</span>
            <StatusPill
              status={summary.rules.find((r) => r.key === "phoenix_wam")?.postStatus ?? "pass"}
            />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-tabular text-lg font-bold text-slate-900">
              {formatDays(summary.postTradeWamDays)}
            </span>
            <span className="text-[11px] text-slate-500">Base:</span>
            <input
              type="number"
              step={0.5}
              value={fund.phoenixWamDays}
              onChange={(e) =>
                onUpdateFund({ ...fund, phoenixWamDays: Math.max(0, Number(e.target.value) || 0) })
              }
              className="font-mono-tabular w-16 rounded border border-slate-200 px-1.5 py-0.5 text-right text-xs text-slate-700"
            />
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            SFC Cap &lt; {rules.maxWamDays}d • Yield: {formatPct(summary.postTradeYieldPct, 3)}
          </div>
        </div>
      </div>

      {/* Main 8-Day Horizon Matrix (HGHKD / HGUSD Core Table) */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {fund.sheetName} Multi-Day Liquidity Projection & Pro Forma Grid (T+0 to T+6)
            </h2>
            <p className="text-xs text-slate-500">
              Direct integration of {fund.sheetName} formulas. Sign convention: Downsize / Uplift (+), Upsize / Placement (-).
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setUnitMode("millions")}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  unitMode === "millions" ? "bg-slate-900 text-white" : "text-slate-600"
                }`}
              >
                {currency} Millions
              </button>
              <button
                type="button"
                onClick={() => setUnitMode("exact")}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  unitMode === "exact" ? "bg-slate-900 text-white" : "text-slate-600"
                }`}
              >
                Exact {currency}
              </button>
            </div>
            <button
              type="button"
              onClick={() => onOpenImport("horizon_cash")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Paste / Upload Cash
            </button>
            <button
              type="button"
              onClick={onClearProForma}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Flows
            </button>
            <button
              type="button"
              onClick={onRunOptimize}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Optimize T+0 Placements
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100/80 text-[11px] font-semibold text-slate-700">
                <th className="sticky left-0 z-10 min-w-[270px] border-r border-slate-200 bg-slate-100 px-4 py-2.5">
                  Line Item ({unitMode === "millions" ? `${currency} M` : currency})
                </th>
                {summary.days.map((d) => (
                  <th
                    key={d.index}
                    className={`min-w-[98px] px-2.5 py-2 text-right ${
                      d.isHoliday ? "bg-amber-50/70" : ""
                    }`}
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          d.isHoliday
                            ? "bg-amber-200/80 text-amber-900"
                            : d.index === 0
                              ? "bg-blue-600 text-white"
                              : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {d.label}
                      </span>
                    </div>
                    <div className="font-mono-tabular mt-1 text-[10px] font-normal text-slate-500">
                      {d.date}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {/* SECTION 1: PROJECTIONS / ASSUMPTIONS */}
              <tr className="bg-slate-50/90">
                <td
                  colSpan={9}
                  className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500"
                >
                  1. Projections / Assumptions & Routine Full Roll Schedule
                </td>
              </tr>

              {/* Row 3: Cash for Investment (Editable) */}
              <tr className="bg-blue-50/20">
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-blue-50/40 px-4 py-2 font-semibold text-slate-900">
                  Cash for Investment <span className="ml-1 text-[10px] font-normal text-blue-600">(Editable)</span>
                </td>
                {fund.horizonDays.map((d) => (
                  <td key={d.index} className="px-1.5 py-1 text-right">
                    <input
                      type="number"
                      step={unitMode === "millions" ? 1 : 1_000_000}
                      value={
                        unitMode === "millions"
                          ? Number((d.cashForInvestment / 1_000_000).toFixed(2))
                          : Math.round(d.cashForInvestment)
                      }
                      onChange={(e) => updateDayField(d.index, "cashForInvestment", e.target.value)}
                      className="font-mono-tabular w-full rounded border border-blue-200/80 bg-white px-1.5 py-1 text-right text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </td>
                ))}
              </tr>

              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-1.5 text-slate-600">
                  O/N TD to Place
                </td>
                {summary.days.map((d) => (
                  <td key={d.index} className="font-mono-tabular px-2.5 py-1.5 text-right text-slate-600">
                    {displayAmt(d.onTdToPlace)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-1.5 text-slate-600">
                  T/N TD to Place
                </td>
                {summary.days.map((d) => (
                  <td key={d.index} className="font-mono-tabular px-2.5 py-1.5 text-right text-slate-500">
                    {displayAmt(d.tnTdToPlace)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-1.5 text-slate-600">
                  Weekly TD to Place (Rolling)
                </td>
                {summary.days.map((d) => (
                  <td
                    key={d.index}
                    className={`font-mono-tabular px-2.5 py-1.5 text-right ${
                      d.weeklyTdToPlace > 0 ? "font-semibold text-blue-700" : "text-slate-400"
                    }`}
                  >
                    {displayAmt(d.weeklyTdToPlace)}
                  </td>
                ))}
              </tr>
              <tr className="bg-slate-50/50 font-semibold">
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 px-4 py-1.5 text-slate-900">
                  Baseline Cash at Custodian
                </td>
                {summary.days.map((d) => (
                  <td key={d.index} className="font-mono-tabular px-2.5 py-1.5 text-right text-slate-900">
                    {displayAmt(d.baselineCash)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-1.5 text-slate-500">
                  Already in Weekly TD
                </td>
                {summary.days.map((d) => (
                  <td key={d.index} className="font-mono-tabular px-2.5 py-1.5 text-right text-slate-500">
                    {displayAmt(d.alreadyInWeekly)}
                  </td>
                ))}
              </tr>

              {/* SECTION 2: ROUTINE FULL ROLL SCENARIO */}
              <tr className="bg-slate-100/70">
                <td
                  colSpan={9}
                  className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600"
                >
                  2. Routine Full Roll Scenario (Pre-Trade Baseline Compliance)
                </td>
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-2 font-medium text-slate-800">
                  Cash Levels at HSBC Custodian (&lt; {rules.maxCustodianCashPct}%)
                </td>
                {summary.days.map((d) => (
                  <td
                    key={d.index}
                    className={`font-mono-tabular px-2.5 py-2 text-right ${cellStatusClass(d.baselineCashStatus)}`}
                  >
                    {formatPct(d.baselineCashPct)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-2 font-medium text-slate-800">
                  Daily Liquidity (&gt; {rules.minDailyLiquidityPct}%)
                </td>
                {summary.days.map((d) => (
                  <td
                    key={d.index}
                    className={`font-mono-tabular px-2.5 py-2 text-right ${cellStatusClass(d.baselineDailyLiqStatus)}`}
                  >
                    {formatPct(d.baselineDailyLiqPct)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-2 font-medium text-slate-800">
                  Weekly Liquidity (&gt; {rules.minWeeklyLiquidityPct}%)
                </td>
                {summary.days.map((d) => (
                  <td
                    key={d.index}
                    className={`font-mono-tabular px-2.5 py-2 text-right ${cellStatusClass(d.baselineWeeklyLiqStatus)}`}
                  >
                    {formatPct(d.baselineWeeklyLiqPct)}
                  </td>
                ))}
              </tr>

              {/* SECTION 3: PRO FORMA PROPOSED CASHFLOWS */}
              <tr className="bg-blue-50/70">
                <td
                  colSpan={9}
                  className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-blue-800"
                >
                  3. Pro Forma Projections — Proposed Cashflows (Downsize/Uplift +, Upsize/Placement -)
                </td>
              </tr>

              {editableFlowRows.map((row) => (
                <tr key={row.key} className={row.isStress ? "bg-amber-50/30" : ""}>
                  <td
                    className={`sticky left-0 z-10 border-r border-slate-200 px-4 py-1.5 ${
                      row.isStress ? "bg-amber-50/50 font-medium text-amber-900" : "bg-white text-slate-700"
                    }`}
                  >
                    <div>{row.label}</div>
                    <div className="text-[10px] text-slate-400">{row.hint}</div>
                  </td>
                  {fund.horizonDays.map((d) => {
                    const rawVal = Number(d[row.key]) || 0;
                    const displayInput =
                      unitMode === "millions"
                        ? Number((rawVal / 1_000_000).toFixed(2))
                        : Math.round(rawVal);
                    return (
                      <td key={d.index} className="px-1.5 py-1 text-right">
                        <input
                          type="number"
                          step={unitMode === "millions" ? 0.5 : 500_000}
                          value={displayInput === 0 ? "" : displayInput}
                          placeholder="0"
                          onChange={(e) => updateDayField(d.index, row.key, e.target.value)}
                          className={`font-mono-tabular w-full rounded border px-1.5 py-1 text-right text-xs focus:border-blue-500 focus:bg-white focus:outline-none ${
                            rawVal < 0
                              ? "border-blue-200 bg-blue-50/40 font-semibold text-blue-800"
                              : rawVal > 0
                                ? "border-emerald-200 bg-emerald-50/40 font-semibold text-emerald-800"
                                : "border-slate-200/70 bg-white text-slate-600"
                          }`}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}

              <tr className="bg-slate-50/70 font-medium">
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 px-4 py-1.5 text-slate-700">
                  Cumulative Inflow (+) / Outflows (-)
                </td>
                {summary.days.map((d) => (
                  <td
                    key={d.index}
                    className={`font-mono-tabular px-2.5 py-1.5 text-right ${
                      d.cumulativeFlow < 0
                        ? "text-blue-700"
                        : d.cumulativeFlow > 0
                          ? "text-emerald-700"
                          : "text-slate-400"
                    }`}
                  >
                    {displayAmt(d.cumulativeFlow)}
                  </td>
                ))}
              </tr>
              <tr className="font-semibold">
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-1.5 text-slate-900">
                  Pro Forma Cash at Custodian
                </td>
                {summary.days.map((d) => (
                  <td
                    key={d.index}
                    className={`font-mono-tabular px-2.5 py-1.5 text-right ${
                      d.proFormaCash < 0 ? "text-rose-700" : "text-slate-900"
                    }`}
                  >
                    {displayAmt(d.proFormaCash)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-1.5 text-slate-600">
                  Pro Forma Total Daily TD (O/N + T/N)
                </td>
                {summary.days.map((d) => (
                  <td key={d.index} className="font-mono-tabular px-2.5 py-1.5 text-right text-slate-600">
                    {displayAmt(d.proFormaDailyTdTotal)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-1.5 text-slate-600">
                  Pro Forma Total Weekly TD
                </td>
                {summary.days.map((d) => (
                  <td key={d.index} className="font-mono-tabular px-2.5 py-1.5 text-right text-slate-600">
                    {displayAmt(d.proFormaWeeklyTdTotal)}
                  </td>
                ))}
              </tr>

              {/* SECTION 4: PRO FORMA SCENARIO */}
              <tr className="bg-slate-900 text-white">
                <td
                  colSpan={9}
                  className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider"
                >
                  4. Pro Forma Scenario (Post-Trade Compliance Across T+0 to T+6)
                </td>
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-2 font-semibold text-slate-900">
                  Pro Forma Cash (&lt; {rules.maxCustodianCashPct}%)
                </td>
                {summary.days.map((d) => (
                  <td
                    key={d.index}
                    className={`font-mono-tabular px-2.5 py-2 text-right ${cellStatusClass(d.proFormaCashStatus)}`}
                  >
                    {formatPct(d.proFormaCashPct)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-2 font-semibold text-slate-900">
                  Pro Forma Daily Liquidity (&gt; {rules.minDailyLiquidityPct}%)
                </td>
                {summary.days.map((d) => (
                  <td
                    key={d.index}
                    className={`font-mono-tabular px-2.5 py-2 text-right ${cellStatusClass(d.proFormaDailyLiqStatus)}`}
                  >
                    {formatPct(d.proFormaDailyLiqPct)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-2 font-semibold text-slate-900">
                  Pro Forma Weekly Liquidity (&gt; {rules.minWeeklyLiquidityPct}%)
                </td>
                {summary.days.map((d) => (
                  <td
                    key={d.index}
                    className={`font-mono-tabular px-2.5 py-2 text-right ${cellStatusClass(d.proFormaWeeklyLiqStatus)}`}
                  >
                    {formatPct(d.proFormaWeeklyLiqPct)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-1.5 text-slate-600">
                  Maturity ≤ 1 Week (Other Secs % NAV)
                </td>
                {fund.horizonDays.map((d) => (
                  <td key={d.index} className="px-1.5 py-1 text-right">
                    <input
                      type="number"
                      step={0.1}
                      value={d.maturingWithin1WkPct === 0 ? "" : d.maturingWithin1WkPct}
                      placeholder="0.0%"
                      onChange={(e) => updateDayField(d.index, "maturingWithin1WkPct", e.target.value)}
                      className="font-mono-tabular w-full rounded border border-slate-200/80 bg-white px-1.5 py-1 text-right text-xs text-slate-700"
                    />
                  </td>
                ))}
              </tr>
              <tr className="border-t-2 border-slate-200">
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 px-4 py-2 font-bold text-slate-900">
                  Est. Weekly Liquidity (&gt; {rules.minWeeklyLiquidityPct}%)
                </td>
                {summary.days.map((d) => (
                  <td
                    key={d.index}
                    className={`font-mono-tabular px-2.5 py-2 text-right ${cellStatusClass(d.proFormaWeeklyLiqStatus)}`}
                  >
                    {formatPct(d.estWeeklyLiqPct)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom 2-Column Section: Routine TD Ladder + WAM Marginal Calculator (Left) & Issuer Check (Right) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left Column: Routine TD Ladder + Total WAM Marginal Change Calculator directly below */}
        <div className="space-y-6 xl:col-span-8">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Routine TD Ladder ({fund.sheetName} Cols L–O)
              </h3>
              <p className="text-xs text-slate-500">
                O/N P+I: <strong className="font-mono-tabular text-slate-800">{formatCurrency(summary.onTdTotalPI, currency, true)}</strong> •
                Weekly P+I: <strong className="font-mono-tabular text-slate-800">{formatCurrency(summary.weeklyTdTotalPI, currency, true)}</strong> •
                T/N P+I: <strong className="font-mono-tabular text-slate-800">{formatCurrency(summary.tnTdTotalPI, currency, true)}</strong>
              </p>
            </div>
            <div className="no-print flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenImport("routine_tds")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Paste / Upload TDs
              </button>
              <button
                type="button"
                onClick={() => setAddingTd((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add TD
              </button>
            </div>
          </div>

          {addingTd && (
            <form
              onSubmit={handleAddTd}
              className="flex flex-wrap items-end gap-2 border-b border-slate-200 bg-blue-50/30 px-5 py-3"
            >
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">
                  Bucket
                </label>
                <select
                  value={newBucket}
                  onChange={(e) => setNewBucket(e.target.value as RoutineTdBucket)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="ON">O/N TD</option>
                  <option value="TN">T/N TD</option>
                  <option value="WEEKLY">Weekly TD</option>
                  <option value="LONG_DATED">Long-Dated TD</option>
                </select>
              </div>
              <div className="min-w-[140px] flex-1">
                <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">
                  Issuer
                </label>
                <input
                  type="text"
                  value={newIssuer}
                  onChange={(e) => setNewIssuer(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="w-36">
                <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">
                  P+I Amount ({currency})
                </label>
                <input
                  type="number"
                  value={newAmount}
                  onChange={(e) => setNewAmount(e.target.value)}
                  className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="w-20">
                <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">
                  Mat T+
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={newMatT}
                  onChange={(e) => setNewMatT(e.target.value)}
                  className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Save
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2">Bucket</th>
                  <th className="px-4 py-2">Issuer</th>
                  <th className="px-4 py-2 text-right">P+I Amount ({currency})</th>
                  <th className="px-4 py-2 text-right">% NAV</th>
                  <th className="px-4 py-2 text-center">Mat T+</th>
                  <th className="px-4 py-2">Due Date</th>
                  <th className="w-9 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fund.routineTds.map((td) => (
                  <tr key={td.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          td.bucket === "ON"
                            ? "bg-blue-50 text-blue-700"
                            : td.bucket === "WEEKLY"
                              ? "bg-indigo-50 text-indigo-700"
                              : td.bucket === "TN"
                                ? "bg-teal-50 text-teal-700"
                                : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {td.bucket === "ON"
                          ? "O/N TD"
                          : td.bucket === "TN"
                            ? "T/N TD"
                            : td.bucket === "WEEKLY"
                              ? `Weekly #${td.slot ?? ""}`
                              : "Long TD"}
                      </span>
                    </td>
                    <td className="px-4 py-2 font-medium text-slate-900">
                      <input
                        type="text"
                        value={td.issuer}
                        onChange={(e) => handleEditTd(td.id, { issuer: e.target.value })}
                        className="w-32 rounded border border-transparent bg-transparent px-1 py-0.5 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-none"
                      />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <input
                        type="number"
                        value={td.principalPlusInterest}
                        onChange={(e) =>
                          handleEditTd(td.id, {
                            principalPlusInterest: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="font-mono-tabular w-36 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-right font-semibold text-slate-900 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-none"
                      />
                    </td>
                    <td className="font-mono-tabular px-4 py-2 text-right text-slate-600">
                      {formatPct((td.principalPlusInterest / Math.max(1, fund.navTPlus1)) * 100)}
                    </td>
                    <td className="px-4 py-2 text-center">
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={td.maturityTPlus}
                        onChange={(e) =>
                          handleEditTd(td.id, {
                            maturityTPlus: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="font-mono-tabular w-12 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-center text-slate-800"
                      />
                    </td>
                    <td className="font-mono-tabular px-4 py-2 text-slate-500">
                      {td.dueDate ?? "—"}
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleDeleteTd(td.id)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Total WAM Marginal Change Calculator directly below Routine TD Ladder */}
        <WamMarginalCalculator fund={fund} onUpdateFund={onUpdateFund} />
        </div>

        {/* Right Side: Issuer Exposure Quick Strip (SUMIFS <10%) + "Also Check" Checklist */}
        <section className="space-y-4 xl:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
              TD Issuer Exposure Check (&lt; {rules.maxSingleIssuerPct}% NAV)
            </h3>
            <div className="space-y-2">
              {summary.issuers.slice(0, 6).map((iss) => (
                <div key={iss.bankName} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{iss.bankName}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {formatPct(iss.postTradePct)}
                    </span>
                    <StatusPill status={iss.status} />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-600">
              <div className="flex justify-between">
                <span>O/N TD % Exposure (&lt; 10%):</span>
                <strong className="font-mono-tabular text-slate-900">
                  {formatPct(summary.onTdExposurePct)}
                </strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Weekly TD % Exposure (&lt; 10%):</span>
                <strong className="font-mono-tabular text-slate-900">
                  {formatPct(summary.weeklyTdExposurePct)}
                </strong>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
              <ClipboardCheck className="h-4 w-4 text-blue-600" />
              Also Check (MM Master Guidelines)
            </div>
            <ul className="space-y-1.5 text-xs text-slate-600">
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                <span>
                  Max <strong>{rules.maxSingleIssuerPct}%</strong> exposure per issuer across O/N, Weekly, CD &amp; CP.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                <span>
                  For TD/CD: max <strong>{rules.maxBankCapitalPct}%</strong> of the bank&apos;s issued capital and reserves (esp. for subs).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                <span>
                  For CP: max <strong>{rules.maxCpProgramPct}%</strong> refers to the CP program size.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                <span>
                  For govt &amp; public securities: max <strong>{rules.maxGovtPublicPct}%</strong> TNA per security.
                </span>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
