"use client";

import React, { useMemo, useState } from "react";
import { Download, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import {
  BankRateQuote,
  CounterpartyLimit,
  FundProfile,
  RegulatoryRules,
  STANDARD_TENORS,
  TenorCode,
} from "@/types/mmf";
import { DEFAULT_MASTER_RULES } from "@/lib/horizonEngine";
import { downloadTemplate, ImportDatasetType } from "@/lib/excelAndPaste";

/* -------------------------------------------------------------------------- */
/* 1. BANK RATE MATRIX TAB                                                    */
/* -------------------------------------------------------------------------- */
export function RatesTab({
  fund,
  onUpdateFund,
  onOpenImport,
}: {
  fund: FundProfile;
  onUpdateFund: (updated: FundProfile) => void;
  onOpenImport: (dataset: ImportDatasetType) => void;
}) {
  const [newBankName, setNewBankName] = useState("");
  const visibleTenors: TenorCode[] = STANDARD_TENORS.map((t) => t.code);

  const bestByTenor = useMemo(() => {
    const best: Partial<Record<TenorCode, number>> = {};
    for (const t of visibleTenors) {
      let max = 0;
      for (const q of fund.rateQuotes) {
        const val = q.rates[t] ?? 0;
        if (val > max) max = val;
      }
      if (max > 0) best[t] = max;
    }
    return best;
  }, [fund.rateQuotes, visibleTenors]);

  const handleRateChange = (quoteId: string, tenor: TenorCode, raw: string) => {
    const val = raw.trim() === "" ? undefined : Math.max(0, Number(raw) || 0);
    onUpdateFund({
      ...fund,
      rateQuotes: fund.rateQuotes.map((q) => {
        if (q.id !== quoteId) return q;
        const nextRates = { ...q.rates };
        if (val === undefined || val === 0) delete nextRates[tenor];
        else nextRates[tenor] = val;
        return { ...q, rates: nextRates };
      }),
    });
  };

  const handleAddBank = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBankName.trim()) return;
    const quote: BankRateQuote = {
      id: `q-${Date.now()}`,
      bankName: newBankName.trim(),
      rates: { "O/N": 3.7, "1W": 3.8, "1M": 3.95, "3M": 4.1 },
    };
    onUpdateFund({ ...fund, rateQuotes: [...fund.rateQuotes, quote] });
    setNewBankName("");
  };

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Daily Bank Deposit Rate Matrix ({fund.code} • {fund.currency} Annualized %)
          </h2>
          <p className="text-xs text-slate-500">
            Edit bank quotes inline or paste your daily TD rate sheet. Highest yield per tenor is highlighted in emerald.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadTemplate("rates", fund.currency)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Template
          </button>
          <button
            type="button"
            onClick={() => onOpenImport("rates")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Excel / Paste
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Issuer / Bank</th>
              {STANDARD_TENORS.map((t) => (
                <th key={t.code} className="px-2 py-2.5 text-right">
                  <div>{t.code}</div>
                  <div className="text-[9px] font-normal text-slate-400">{t.days}d</div>
                </th>
              ))}
              <th className="w-10 px-3 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {fund.rateQuotes.map((q) => (
              <tr key={q.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-2 font-medium text-slate-900 whitespace-nowrap">{q.bankName}</td>
                {visibleTenors.map((t) => {
                  const val = q.rates[t];
                  const isBest = val !== undefined && bestByTenor[t] === val;
                  return (
                    <td key={t} className="px-1.5 py-1.5 text-right">
                      <input
                        type="number"
                        step={0.01}
                        placeholder="—"
                        value={val ?? ""}
                        onChange={(e) => handleRateChange(q.id, t, e.target.value)}
                        className={`font-mono-tabular w-16 rounded border px-1.5 py-1 text-right text-xs focus:border-blue-500 focus:bg-white focus:outline-none ${
                          isBest
                            ? "border-emerald-200 bg-emerald-50 font-semibold text-emerald-800"
                            : "border-transparent bg-transparent text-slate-700 hover:border-slate-300"
                        }`}
                      />
                    </td>
                  );
                })}
                <td className="px-3 py-2 text-center">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateFund({
                        ...fund,
                        rateQuotes: fund.rateQuotes.filter((r) => r.id !== q.id),
                      })
                    }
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

      <form
        onSubmit={handleAddBank}
        className="flex items-center gap-2 border-t border-slate-200 bg-slate-50/60 px-5 py-3"
      >
        <input
          type="text"
          value={newBankName}
          onChange={(e) => setNewBankName(e.target.value)}
          placeholder="Add issuer quote row (e.g. Bank Eta)..."
          className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Bank Row
        </button>
      </form>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. ISSUER & COUNTERPARTY LIMITS TAB                                        */
/* -------------------------------------------------------------------------- */
export function CounterpartiesTab({
  fund,
  onUpdateFund,
  onOpenImport,
}: {
  fund: FundProfile;
  onUpdateFund: (updated: FundProfile) => void;
  onOpenImport: (dataset: ImportDatasetType) => void;
}) {
  const [newBank, setNewBank] = useState("");
  const [newGroup, setNewGroup] = useState("");
  const [newRating, setNewRating] = useState("A");

  const handleEdit = (id: string, patch: Partial<CounterpartyLimit>) => {
    onUpdateFund({
      ...fund,
      counterparties: fund.counterparties.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBank.trim()) return;
    const item: CounterpartyLimit = {
      id: `cp-${Date.now()}`,
      bankName: newBank.trim(),
      parentGroup: newGroup.trim() || newBank.trim(),
      isSFI: true,
      creditRating: newRating.trim() || "A",
      maxIssuerPct: 10,
      existingNonRoutineExposure: 0,
      bankCapitalReserves: 0,
      approved: true,
    };
    onUpdateFund({ ...fund, counterparties: [...fund.counterparties, item] });
    setNewBank("");
    setNewGroup("");
  };

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Approved TD Issuers &amp; Concentration Limits ({fund.counterparties.length})
          </h2>
          <p className="text-xs text-slate-500">
            Tracks Max 10% Exposure per Issuer (combining Routine O/N, T/N, Weekly TDs + existing CD/CP/Long TD exposure) and optional 10% of bank capital &amp; reserves.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadTemplate("counterparties", fund.currency)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Template
          </button>
          <button
            type="button"
            onClick={() => onOpenImport("counterparties")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Excel / Paste
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Issuer</th>
              <th className="px-4 py-2.5">Parent Group</th>
              <th className="px-4 py-2.5">Rating</th>
              <th className="px-4 py-2.5 text-right">Max Cap (%)</th>
              <th className="px-4 py-2.5 text-right">Existing CD/CP/Long TD ({fund.currency})</th>
              <th className="px-4 py-2.5 text-right">Bank Capital &amp; Reserves ({fund.currency})</th>
              <th className="px-4 py-2.5 text-center">Approved</th>
              <th className="w-10 px-3 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {fund.counterparties.map((cp) => (
              <tr key={cp.id} className={!cp.approved ? "bg-slate-50 opacity-60" : "hover:bg-slate-50/70"}>
                <td className="px-4 py-2 font-semibold text-slate-900">{cp.bankName}</td>
                <td className="px-4 py-2">
                  <input
                    type="text"
                    value={cp.parentGroup}
                    onChange={(e) => handleEdit(cp.id, { parentGroup: e.target.value })}
                    className="w-40 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2">
                  <input
                    type="text"
                    value={cp.creditRating}
                    onChange={(e) => handleEdit(cp.id, { creditRating: e.target.value })}
                    className="w-16 rounded border border-transparent bg-transparent px-1.5 py-0.5 font-medium text-slate-700"
                  />
                </td>
                <td className="px-4 py-2 text-right">
                  <input
                    type="number"
                    step={0.5}
                    value={cp.maxIssuerPct}
                    onChange={(e) =>
                      handleEdit(cp.id, { maxIssuerPct: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="font-mono-tabular w-16 rounded border border-slate-200 bg-white px-2 py-1 text-right"
                  />
                </td>
                <td className="px-4 py-2 text-right">
                  <input
                    type="number"
                    step={1_000_000}
                    value={cp.existingNonRoutineExposure || ""}
                    placeholder="0"
                    onChange={(e) =>
                      handleEdit(cp.id, {
                        existingNonRoutineExposure: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="font-mono-tabular w-32 rounded border border-slate-200 bg-white px-2 py-1 text-right"
                  />
                </td>
                <td className="px-4 py-2 text-right">
                  <input
                    type="number"
                    step={10_000_000}
                    value={cp.bankCapitalReserves || ""}
                    placeholder="Optional"
                    onChange={(e) =>
                      handleEdit(cp.id, {
                        bankCapitalReserves: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="font-mono-tabular w-32 rounded border border-slate-200 bg-white px-2 py-1 text-right"
                  />
                </td>
                <td className="px-4 py-2 text-center">
                  <input
                    type="checkbox"
                    checked={cp.approved}
                    onChange={(e) => handleEdit(cp.id, { approved: e.target.checked })}
                    className="h-3.5 w-3.5 accent-emerald-600"
                  />
                </td>
                <td className="px-3 py-2 text-center">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateFund({
                        ...fund,
                        counterparties: fund.counterparties.filter((c) => c.id !== cp.id),
                      })
                    }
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

      <form
        onSubmit={handleAdd}
        className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50/60 px-5 py-3"
      >
        <input
          type="text"
          value={newBank}
          onChange={(e) => setNewBank(e.target.value)}
          placeholder="Issuer Code (e.g. Bank Eta)"
          className="w-44 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
        />
        <input
          type="text"
          value={newGroup}
          onChange={(e) => setNewGroup(e.target.value)}
          placeholder="Parent Group"
          className="w-44 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
        />
        <input
          type="text"
          value={newRating}
          onChange={(e) => setNewRating(e.target.value)}
          placeholder="Rating"
          className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Issuer
        </button>
      </form>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. REGULATORY RULES TAB                                                    */
/* -------------------------------------------------------------------------- */
export function RulesTab({
  fund,
  onUpdateFund,
}: {
  fund: FundProfile;
  onUpdateFund: (updated: FundProfile) => void;
}) {
  const { rules } = fund;
  const setRule = <K extends keyof RegulatoryRules>(key: K, val: number) => {
    onUpdateFund({ ...fund, rules: { ...rules, [key]: val } });
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            MM Master Template &amp; HK SFC Ch. 8.2 Guidelines
          </h2>
          <p className="text-xs text-slate-500">
            Edit hard limits or Amber early-warning thresholds. Applies live across the 8-day horizon and LP optimizer.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onUpdateFund({ ...fund, rules: { ...DEFAULT_MASTER_RULES } })}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Defaults
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-2">
        <div className="space-y-4 rounded-lg border border-slate-200 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Custodian Cash &amp; Liquidity Thresholds (T+0..T+6)
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Max HSBC Custodian Cash (%)
              </label>
              <input
                type="number"
                step={0.5}
                value={rules.maxCustodianCashPct}
                onChange={(e) => setRule("maxCustodianCashPct", Number(e.target.value) || 10)}
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-amber-700">
                Amber Cash Warning (%)
              </label>
              <input
                type="number"
                step={0.5}
                value={rules.amberCustodianCashPct}
                onChange={(e) => setRule("amberCustodianCashPct", Number(e.target.value) || 8.5)}
                className="font-mono-tabular w-full rounded-lg border border-amber-300 bg-amber-50/30 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Min Daily Liquidity (%)
              </label>
              <input
                type="number"
                step={0.5}
                value={rules.minDailyLiquidityPct}
                onChange={(e) => setRule("minDailyLiquidityPct", Number(e.target.value) || 7.5)}
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-amber-700">
                Amber Daily Liq Warning (%)
              </label>
              <input
                type="number"
                step={0.5}
                value={rules.amberDailyLiquidityPct}
                onChange={(e) => setRule("amberDailyLiquidityPct", Number(e.target.value) || 9.5)}
                className="font-mono-tabular w-full rounded-lg border border-amber-300 bg-amber-50/30 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Min Weekly Liquidity (%)
              </label>
              <input
                type="number"
                step={0.5}
                value={rules.minWeeklyLiquidityPct}
                onChange={(e) => setRule("minWeeklyLiquidityPct", Number(e.target.value) || 15)}
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-amber-700">
                Amber Weekly Liq Warning (%)
              </label>
              <input
                type="number"
                step={0.5}
                value={rules.amberWeeklyLiquidityPct}
                onChange={(e) => setRule("amberWeeklyLiquidityPct", Number(e.target.value) || 17.5)}
                className="font-mono-tabular w-full rounded-lg border border-amber-300 bg-amber-50/30 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-lg border border-slate-200 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Duration &amp; Issuer Concentration Caps
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Phoenix WAM Cap (days)
              </label>
              <input
                type="number"
                value={rules.maxWamDays}
                onChange={(e) => setRule("maxWamDays", Number(e.target.value) || 60)}
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-amber-700">
                Amber WAM Warning (days)
              </label>
              <input
                type="number"
                value={rules.amberWamDays}
                onChange={(e) => setRule("amberWamDays", Number(e.target.value) || 55)}
                className="font-mono-tabular w-full rounded-lg border border-amber-300 bg-amber-50/30 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Max Single Issuer (% NAV)
              </label>
              <input
                type="number"
                step={0.5}
                value={rules.maxSingleIssuerPct}
                onChange={(e) => setRule("maxSingleIssuerPct", Number(e.target.value) || 10)}
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Max Bank Capital &amp; Reserves (%)
              </label>
              <input
                type="number"
                step={0.5}
                value={rules.maxBankCapitalPct}
                onChange={(e) => setRule("maxBankCapitalPct", Number(e.target.value) || 10)}
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Max CP Program Size (%)
              </label>
              <input
                type="number"
                step={0.5}
                value={rules.maxCpProgramPct}
                onChange={(e) => setRule("maxCpProgramPct", Number(e.target.value) || 10)}
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Max Govt / Public Security (% TNA)
              </label>
              <input
                type="number"
                step={1}
                value={rules.maxGovtPublicPct}
                onChange={(e) => setRule("maxGovtPublicPct", Number(e.target.value) || 30)}
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
