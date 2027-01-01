"use client";

import React, { useMemo } from "react";
import { Calculator, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import {
  FundProfile,
  TenorCode,
  WAM_BUCKET_DEFS,
  WamChangeBucket,
  WamMarginalChangeItem,
} from "@/types/mmf";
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

function mapDealTenorToWamBucket(tenor: TenorCode): WamChangeBucket {
  if (tenor === "O/N" || tenor === "T/N") return "ON";
  if (tenor === "1W") return "WEEKLY";
  if (tenor === "2W") return "2W";
  if (tenor === "1M") return "1M";
  if (tenor === "2M") return "2M";
  if (tenor === "3M") return "3M";
  if (tenor === "6M") return "6M";
  return "BROKEN";
}

function bucketBadgeClass(bucket: WamChangeBucket): string {
  if (bucket === "ON") return "border-blue-200 bg-blue-50 text-blue-700";
  if (bucket === "WEEKLY") return "border-indigo-200 bg-indigo-50 text-indigo-700";
  if (bucket === "BROKEN") return "border-purple-200 bg-purple-50 text-purple-700";
  return "border-teal-200 bg-teal-50 text-teal-800";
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
    const def = WAM_BUCKET_DEFS.find((d) => d.bucket === bucket);
    const count = items.filter((i) => i.bucket === bucket).length + 1;
    const nextItem: WamMarginalChangeItem = {
      id: `wam-${bucket.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      bucket,
      issuer:
        bucket === "BROKEN"
          ? `Broken Day TD #${count}`
          : `${def?.shortLabel ?? bucket} TD #${count}`,
      changeAmount: 0,
      customDays: bucket === "BROKEN" ? 45 : undefined,
    };
    setItems([...items, nextItem]);
  };

  const handleEdit = (id: string, patch: Partial<WamMarginalChangeItem>) => {
    setItems(
      items.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, ...patch };
        if (patch.bucket === "BROKEN" && (next.customDays === undefined || next.customDays <= 0)) {
          next.customDays = 45;
        }
        return next;
      })
    );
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
    const activeDeals = fund.proposedDeals.filter((d) => d.amount !== 0);

    if (activeDeals.length > 0) {
      activeDeals.forEach((d, idx) => {
        const bucket = mapDealTenorToWamBucket(d.tenor);
        synced.push({
          id: `sync-deal-${idx}-${Date.now()}`,
          bucket,
          issuer: `${d.bankName} (Blotter ${d.tenor})`,
          changeAmount: d.amount,
          customDays: bucket === "BROKEN" ? d.tenorDays : undefined,
        });
      });
    } else {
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
  const shortLiqNetAmt = result.onNetAmount + result.weeklyNetAmount;
  const shortLiqWamDelta = result.onWamDeltaDays + result.weeklyWamDeltaDays;

  return (
    <section className="print-break-inside-avoid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-3">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              总 WAM 边际变化测算（全期限 TD &amp; Broken Day）
            </h3>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            公式：(变动值 ÷ NAV) × 期限天数（O/N×1 · 1W×7 · 2W×14 · 1M×30 · 2M×60 · 3M×90 · 4M×120 · 5M×150 · 6M×180 · 9M×270 · 12M×360 · Broken Day 自定义）
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleSyncFromProForma}
            title="从当前 Blotter 或 T+0 Pro Forma 同步各期限 TD 变动"
            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            <RefreshCw className="h-3 w-3" />
            同步 T+0 变动
          </button>
          <button
            type="button"
            onClick={() => handleAddRow("ON")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3 w-3" />
            O/N
          </button>
          <button
            type="button"
            onClick={() => handleAddRow("WEEKLY")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3 w-3" />
            Weekly
          </button>
          <button
            type="button"
            onClick={() => handleAddRow("1M")}
            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100/70"
          >
            <Plus className="h-3 w-3" />
            固定期限
          </button>
          <button
            type="button"
            onClick={() => handleAddRow("BROKEN")}
            className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50/70 px-2 py-1.5 text-xs font-medium text-purple-700 hover:bg-purple-100/70"
          >
            <Plus className="h-3 w-3" />
            Broken Day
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
              <th className="px-4 py-2">TD 期限类型</th>
              <th className="px-3 py-2 text-center">天数权重</th>
              <th className="px-3 py-2">发行人 / 说明</th>
              <th className="px-3 py-2 text-right">变动值 ({fund.currency})</th>
              <th className="px-3 py-2 text-right">占 NAV</th>
              <th className="px-4 py-2 text-right">WAM 边际变化</th>
              <th className="no-print w-9 px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-5 text-center text-slate-400">
                  点击上方按钮添加固定期限 TD 或 Broken Day 自定义天数条目。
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
                      className={`rounded-md border px-2 py-1 text-[11px] font-semibold focus:outline-none ${bucketBadgeClass(item.bucket)}`}
                    >
                      {WAM_BUCKET_DEFS.map((def) => (
                        <option key={def.bucket} value={def.bucket}>
                          {def.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2 text-center">
                    {item.bucket === "BROKEN" ? (
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={397}
                          step={1}
                          value={item.customDays ?? ""}
                          placeholder="天数"
                          onChange={(e) =>
                            handleEdit(item.id, {
                              customDays: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="font-mono-tabular w-16 rounded border border-purple-300 bg-purple-50/40 px-1.5 py-0.5 text-center text-xs font-semibold text-purple-800 focus:border-purple-500 focus:bg-white focus:outline-none"
                        />
                        <span className="text-[10px] text-purple-600">天</span>
                      </div>
                    ) : (
                      <span className="font-mono-tabular rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        ×{weightDays}天
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      value={item.issuer}
                      onChange={(e) => handleEdit(item.id, { issuer: e.target.value })}
                      className="w-36 rounded border border-transparent bg-transparent px-1.5 py-0.5 font-medium text-slate-900 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <input
                        type="number"
                        step={stepAmount}
                        value={item.changeAmount === 0 ? "" : item.changeAmount}
                        placeholder="0"
                        onChange={(e) =>
                          handleEdit(item.id, { changeAmount: Number(e.target.value) || 0 })
                        }
                        className={`font-mono-tabular w-32 rounded border px-2 py-1 text-right font-semibold focus:border-blue-500 focus:bg-white focus:outline-none ${
                          item.changeAmount > 0
                            ? "border-blue-200 bg-blue-50/40 text-blue-800"
                            : item.changeAmount < 0
                              ? "border-emerald-200 bg-emerald-50/40 text-emerald-800"
                              : "border-slate-200 bg-white text-slate-700"
                        }`}
                      />
                      <span className="font-mono-tabular hidden w-14 text-right text-[10px] text-slate-400 sm:inline-block">
                        {item.changeAmount === 0
                          ? "0.00M"
                          : `${item.changeAmount > 0 ? "+" : ""}${(item.changeAmount / 1_000_000).toFixed(2)}M`}
                      </span>
                    </div>
                  </td>
                  <td className="font-mono-tabular px-3 py-2 text-right text-slate-600">
                    {pctOfNav >= 0 ? "+" : ""}
                    {formatPct(pctOfNav, 2)}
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

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            O/N &amp; Weekly 净变动
          </div>
          <div className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900">
            {formatSignedDays(shortLiqWamDelta)}
          </div>
          <div className="font-mono-tabular text-[10px] text-slate-500">
            {shortLiqNetAmt >= 0 ? "+" : ""}
            {formatCurrency(shortLiqNetAmt, fund.currency, true)} (O/N{" "}
            {formatSignedDays(result.onWamDeltaDays)})
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            2W–12M &amp; Broken Day
          </div>
          <div className="font-mono-tabular mt-0.5 text-sm font-bold text-slate-900">
            {formatSignedDays(result.termAndBrokenWamDeltaDays)}
          </div>
          <div className="font-mono-tabular text-[10px] text-slate-500">
            {result.termAndBrokenNetAmount >= 0 ? "+" : ""}
            {formatCurrency(result.termAndBrokenNetAmount, fund.currency, true)}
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
            全期限净额：{result.totalNetAmount >= 0 ? "+" : ""}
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
