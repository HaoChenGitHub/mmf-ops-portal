"use client";

import React, { useMemo } from "react";
import { Calculator, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { FundProfile, WamChangeBucket, WamMarginalChangeItem } from "@/types/mmf";
import { calculateWamMarginalImpact } from "@/lib/horizonEngine";
import { formatCurrency, formatDays, formatPct } from "@/lib/formatters";
import { StatusPill } from "./HorizonProFormaView";

interface WamMarginalCalculatorProps {
  fund: FundProfile;
  onUpdateFund: (updated: FundProfile) => void;
}

function formatSignedDays(val: number): string {
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(4)}d`;
}

export default function WamMarginalCalculator({
  fund,
  onUpdateFund,
}: WamMarginalCalculatorProps) {
  const items: WamMarginalChangeItem[] = useMemo(
    () =>
      fund.wamMarginalItems ?? [
        {
          id: `${fund.id}-wam-on-default`,
          bucket: "ON",
          issuer: fund.routineTds.find((t) => t.bucket === "ON")?.issuer ?? "O/N TD #1",
          changeAmount: 0,
        },
        {
          id: `${fund.id}-wam-wk-default`,
          bucket: "WEEKLY",
          issuer: fund.routineTds.find((t) => t.bucket === "WEEKLY")?.issuer ?? "Weekly TD #1",
          changeAmount: 0,
        },
      ],
    [fund.id, fund.routineTds, fund.wamMarginalItems]
  );

  const result = useMemo(
    () => calculateWamMarginalImpact(items, fund.navTPlus1, fund.phoenixWamDays, fund.rules),
    [items, fund.navTPlus1, fund.phoenixWamDays, fund.rules]
  );

  const setItems = (next: WamMarginalChangeItem[]) => {
    onUpdateFund({ ...fund, wamMarginalItems: next });
  };

  const handleAddRow = (bucket: WamChangeBucket) => {
    const count = items.filter((i) => i.bucket === bucket).length + 1;
    const nextItem: WamMarginalChangeItem = {
      id: `wam-${bucket.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      bucket,
      issuer: bucket === "ON" ? `O/N TD #${count}` : `Weekly TD #${count}`,
      changeAmount: 0,
    };
    setItems([...items, nextItem]);
  };

  const handleEdit = (id: string, patch: Partial<WamMarginalChangeItem>) => {
    setItems(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleDelete = (id: string) => {
    setItems(items.filter((item) => item.id !== id));
  };

  const handleReset = () => {
    setItems([
      {
        id: `${fund.id}-wam-on-${Date.now()}`,
        bucket: "ON",
        issuer: fund.routineTds.find((t) => t.bucket === "ON")?.issuer ?? "O/N TD #1",
        changeAmount: 0,
      },
      {
        id: `${fund.id}-wam-wk-${Date.now()}`,
        bucket: "WEEKLY",
        issuer: fund.routineTds.find((t) => t.bucket === "WEEKLY")?.issuer ?? "Weekly TD #1",
        changeAmount: 0,
      },
    ]);
  };

  const handleSyncFromProForma = () => {
    const synced: WamMarginalChangeItem[] = [];
    // Prefer granular proposed deals for O/N & 1W if available
    const onDeals = fund.proposedDeals.filter(
      (d) => d.proFormaBucket === "dailyTd" && d.amount !== 0
    );
    const wkDeals = fund.proposedDeals.filter(
      (d) => d.proFormaBucket === "weeklyTd" && d.amount !== 0
    );

    if (onDeals.length > 0 || wkDeals.length > 0) {
      onDeals.forEach((d, idx) => {
        synced.push({
          id: `sync-on-${idx}-${Date.now()}`,
          bucket: "ON",
          issuer: `${d.bankName} (Blotter O/N)`,
          changeAmount: d.amount,
        });
      });
      wkDeals.forEach((d, idx) => {
        synced.push({
          id: `sync-wk-${idx}-${Date.now()}`,
          bucket: "WEEKLY",
          issuer: `${d.bankName} (Blotter 1W)`,
          changeAmount: d.amount,
        });
      });
    } else {
      // Otherwise pull T+0 Pro Forma Routine Daily & Weekly TD cashflow rows (TD upsize = -cashflow)
      const t0 = fund.horizonDays[0];
      const onChange = -(t0?.routineDailyTdFlow ?? 0);
      const wkChange = -(t0?.routineWeeklyTdFlow ?? 0);
      synced.push({
        id: `sync-pf-on-${Date.now()}`,
        bucket: "ON",
        issuer: "T+0 Routine Daily TD (Pro Forma)",
        changeAmount: onChange,
      });
      synced.push({
        id: `sync-pf-wk-${Date.now()}`,
        bucket: "WEEKLY",
        issuer: "T+0 Routine Weekly TD (Pro Forma)",
        changeAmount: wkChange,
      });
    }

    setItems(synced);
  };

  const stepAmount = fund.currency === "HKD" ? 10_000_000 : 1_000_000;

  return (
    <section className="print-break-inside-avoid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-3">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              总 WAM 边际变化测算（O/N TD &amp; Weekly TD）
            </h3>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            公式：O/N 变动 = (变动值 ÷ NAV) × 1天 ｜ Weekly 变动 = (变动值 ÷ NAV) × 7天 ｜ 增配填正数 (+)，缩量填负数 (-)
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleSyncFromProForma}
            title="从 T+0 Pro Forma 或 Blotter 同步 O/N 与 Weekly TD 变动"
            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            <RefreshCw className="h-3 w-3" />
            同步 T+0 变动
          </button>
          <button
            type="button"
            onClick={() => handleAddRow("ON")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3 w-3" />
            O/N 项
          </button>
          <button
            type="button"
            onClick={() => handleAddRow("WEEKLY")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3 w-3" />
            Weekly 项
          </button>
          <button
            type="button"
            onClick={handleReset}
            title="重置为 0"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Items Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-2">TD 类型 / 权重</th>
              <th className="px-4 py-2">发行人 / 说明</th>
              <th className="px-4 py-2 text-right">变动值 ({fund.currency})</th>
              <th className="px-4 py-2 text-right">占 NAV 比例</th>
              <th className="px-4 py-2 text-right">WAM 边际变化</th>
              <th className="no-print w-9 px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-5 text-center text-slate-400">
                  点击上方「+ O/N 项」或「+ Weekly 项」添加测算条目。
                </td>
              </tr>
            ) : (
              result.items.map(({ item, weightDays, pctOfNav, wamDeltaDays }) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2">
                    <select
                      value={item.bucket}
                      onChange={(e) =>
                        handleEdit(item.id, { bucket: e.target.value as WamChangeBucket })
                      }
                      className={`rounded-md border px-2 py-1 text-[11px] font-semibold focus:outline-none ${
                        item.bucket === "ON"
                          ? "border-blue-200 bg-blue-50 text-blue-700"
                          : "border-indigo-200 bg-indigo-50 text-indigo-700"
                      }`}
                    >
                      <option value="ON">O/N TD (×1)</option>
                      <option value="WEEKLY">Weekly TD (×7)</option>
                    </select>
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      value={item.issuer}
                      onChange={(e) => handleEdit(item.id, { issuer: e.target.value })}
                      className="w-44 rounded border border-transparent bg-transparent px-1.5 py-0.5 font-medium text-slate-900 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-none"
                    />
                  </td>
                  <td className="px-4 py-2 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <input
                        type="number"
                        step={stepAmount}
                        value={item.changeAmount === 0 ? "" : item.changeAmount}
                        placeholder="0"
                        onChange={(e) =>
                          handleEdit(item.id, { changeAmount: Number(e.target.value) || 0 })
                        }
                        className={`font-mono-tabular w-36 rounded border px-2 py-1 text-right font-semibold focus:border-blue-500 focus:bg-white focus:outline-none ${
                          item.changeAmount > 0
                            ? "border-blue-200 bg-blue-50/40 text-blue-800"
                            : item.changeAmount < 0
                              ? "border-emerald-200 bg-emerald-50/40 text-emerald-800"
                              : "border-slate-200 bg-white text-slate-700"
                        }`}
                      />
                      <span className="font-mono-tabular hidden w-16 text-right text-[10px] text-slate-400 sm:inline-block">
                        {item.changeAmount === 0
                          ? "0.00M"
                          : `${item.changeAmount > 0 ? "+" : ""}${(item.changeAmount / 1_000_000).toFixed(2)}M`}
                      </span>
                    </div>
                  </td>
                  <td className="font-mono-tabular px-4 py-2 text-right text-slate-600">
                    {pctOfNav >= 0 ? "+" : ""}
                    {formatPct(pctOfNav, 2)}
                    <span className="ml-1 text-[10px] text-slate-400">×{weightDays}</span>
                  </td>
                  <td
                    className={`font-mono-tabular px-4 py-2 text-right font-semibold ${
                      wamDeltaDays > 0
                        ? "text-blue-700"
                        : wamDeltaDays < 0
                          ? "text-emerald-700"
                          : "text-slate-400"
                    }`}
                  >
                    {formatSignedDays(wamDeltaDays)}
                  </td>
                  <td className="no-print px-2 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Summary Strip: O/N Subtotal, Weekly Subtotal, Net Total ΔWAM, Projected WAM */}
      <div className="grid grid-cols-2 gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            O/N TD 净变动 (×1)
          </div>
          <div className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900">
            {formatSignedDays(result.onWamDeltaDays)}
          </div>
          <div className="font-mono-tabular text-[10px] text-slate-500">
            {result.onNetAmount >= 0 ? "+" : ""}
            {formatCurrency(result.onNetAmount, fund.currency, true)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Weekly TD 净变动 (×7)
          </div>
          <div className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900">
            {formatSignedDays(result.weeklyWamDeltaDays)}
          </div>
          <div className="font-mono-tabular text-[10px] text-slate-500">
            {result.weeklyNetAmount >= 0 ? "+" : ""}
            {formatCurrency(result.weeklyNetAmount, fund.currency, true)}
          </div>
        </div>

        <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-700">
            总 WAM 边际变化（净值）
          </div>
          <div
            className={`font-mono-tabular mt-0.5 text-base font-extrabold ${
              result.totalWamDeltaDays > 0
                ? "text-blue-800"
                : result.totalWamDeltaDays < 0
                  ? "text-emerald-700"
                  : "text-slate-900"
            }`}
          >
            {formatSignedDays(result.totalWamDeltaDays)}
          </div>
          <div className="font-mono-tabular text-[10px] text-blue-700/80">
            合计净额：{result.totalNetAmount >= 0 ? "+" : ""}
            {formatCurrency(result.totalNetAmount, fund.currency, true)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              测算后 WAM
            </span>
            <StatusPill status={result.status} />
          </div>
          <div className="font-mono-tabular mt-0.5 text-base font-bold text-slate-900">
            {formatDays(result.projectedWamDays, 2)}
          </div>
          <div className="font-mono-tabular text-[10px] text-slate-500">
            基准 {formatDays(result.baseWamDays, 1)} • 上限 &lt;{fund.rules.maxWamDays}d
          </div>
        </div>
      </div>
    </section>
  );
}
