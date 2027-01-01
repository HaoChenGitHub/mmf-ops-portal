"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  CalendarRange,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Landmark,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Table2,
  Upload,
} from "lucide-react";
import {
  BankRateQuote,
  CounterpartyLimit,
  FundId,
  FundProfile,
  HorizonDayInput,
  OptimizationResult,
  ProposedDeal,
  RoutineTdPosition,
} from "@/types/mmf";
import { createMasterTemplateFunds } from "@/data/sampleFunds";
import { evaluateHorizonAndCompliance, syncDealsToHorizonFlows } from "@/lib/horizonEngine";
import { optimizeDeposits } from "@/lib/optimizer";
import { ImportDatasetType, parseMasterTemplateWorkbook } from "@/lib/excelAndPaste";
import HorizonProFormaView from "./HorizonProFormaView";
import OptimizerBlotterView from "./OptimizerBlotterView";
import { CounterpartiesTab, RatesTab, RulesTab } from "./DataTabs";
import ImportDataModal from "./ImportDataModal";
import AccessGate from "./AccessGate";

type ActiveTab = "horizon" | "optimizer" | "rates" | "counterparties" | "rules";

const STORAGE_KEY = "mm_master_portal_workspace_v3";

export default function MmfPortalApp() {
  return <AccessGate>{(lockPortal) => <MmfPortalWorkspace lockPortal={lockPortal} />}</AccessGate>;
}

function MmfPortalWorkspace({ lockPortal }: { lockPortal: () => void }) {
  const [funds, setFunds] = useState<Record<FundId, FundProfile>>(() => createMasterTemplateFunds());
  const [activeFundId, setActiveFundId] = useState<FundId>("HGHKD");
  const [activeTab, setActiveTab] = useState<ActiveTab>("horizon");
  const [lastOptResults, setLastOptResults] = useState<Partial<Record<FundId, OptimizationResult>>>(
    {}
  );
  const [importModalDataset, setImportModalDataset] = useState<ImportDatasetType | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const masterUploadRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 4000);
  };

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<FundId, FundProfile>;
        if (parsed && parsed.HGHKD && parsed.HGUSD) {
          setFunds(parsed);
        }
      }
    } catch {
      // ignore corrupt storage
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(funds));
    } catch {
      // ignore
    }
  }, [funds, hydrated]);

  const activeFund = funds[activeFundId];

  const summary = useMemo(
    () => evaluateHorizonAndCompliance(activeFund, activeFund.proposedDeals),
    [activeFund]
  );

  const updateActiveFund = (updated: FundProfile) => {
    setFunds((prev) => ({ ...prev, [activeFundId]: updated }));
  };

  const handleRunOptimize = () => {
    const res = optimizeDeposits(activeFund);
    const synced = syncDealsToHorizonFlows(activeFund, res.deals);
    updateActiveFund(synced);
    setLastOptResults((prev) => ({ ...prev, [activeFundId]: res }));
    showToast(`${activeFund.code}: ${res.message}`);
  };

  const handleUpdateDeals = (deals: ProposedDeal[]) => {
    const synced = syncDealsToHorizonFlows(activeFund, deals);
    updateActiveFund(synced);
  };

  const handleClearProForma = () => {
    const cleared: FundProfile = {
      ...activeFund,
      proposedDeals: [],
      horizonDays: activeFund.horizonDays.map((d) => ({
        ...d,
        routineDailyTdFlow: 0,
        routineTnTdFlow: 0,
        routineWeeklyTdFlow: 0,
        additionalTd1Flow: 0,
        additionalTd2Flow: 0,
        ustFlow: 0,
        testingFlow: 0,
      })),
    };
    updateActiveFund(cleared);
    setLastOptResults((prev) => ({ ...prev, [activeFundId]: undefined }));
  };

  const handleUploadMasterWorkbook = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { funds: parsedFunds, importedSheets } = await parseMasterTemplateWorkbook(file, funds);
      if (importedSheets.length === 0) {
        showToast("No HGHKD or HGUSD tabs found in the uploaded workbook.");
      } else {
        setFunds(parsedFunds);
        setLastOptResults({});
        showToast(`Loaded ${importedSheets.join(" & ")} from ${file.name}`);
      }
    } catch (err) {
      showToast(
        `Failed to read workbook: ${err instanceof Error ? err.message : "Invalid file"}`
      );
    }
    e.target.value = "";
  };

  const handleImportHorizonCash = (nextDays: HorizonDayInput[]) => {
    updateActiveFund({ ...activeFund, horizonDays: nextDays });
    showToast(`Updated ${activeFund.sheetName} Cash for Investment horizon.`);
  };

  const handleImportRoutineTds = (items: RoutineTdPosition[], mode: "replace" | "append") => {
    updateActiveFund({
      ...activeFund,
      routineTds: mode === "replace" ? items : [...activeFund.routineTds, ...items],
    });
    showToast(`Imported ${items.length} Routine TD positions.`);
  };

  const handleImportRates = (items: BankRateQuote[], mode: "replace" | "append") => {
    if (mode === "replace") {
      updateActiveFund({ ...activeFund, rateQuotes: items });
    } else {
      const merged = [...activeFund.rateQuotes];
      for (const inc of items) {
        const idx = merged.findIndex((q) => q.bankName.toLowerCase() === inc.bankName.toLowerCase());
        if (idx >= 0) merged[idx] = { ...merged[idx], rates: { ...merged[idx].rates, ...inc.rates } };
        else merged.push(inc);
      }
      updateActiveFund({ ...activeFund, rateQuotes: merged });
    }
    showToast(`Imported ${items.length} bank rate quotes.`);
  };

  const handleImportCounterparties = (items: CounterpartyLimit[], mode: "replace" | "append") => {
    if (mode === "replace") {
      updateActiveFund({ ...activeFund, counterparties: items });
    } else {
      const merged = [...activeFund.counterparties];
      for (const inc of items) {
        const idx = merged.findIndex((c) => c.bankName.toLowerCase() === inc.bankName.toLowerCase());
        if (idx >= 0) merged[idx] = { ...inc, id: merged[idx].id };
        else merged.push(inc);
      }
      updateActiveFund({ ...activeFund, counterparties: merged });
    }
    showToast(`Imported ${items.length} issuer limits.`);
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(funds, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `MM_Master_Portal_Backup_${activeFund.baseDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Record<FundId, FundProfile>;
      if (parsed && parsed.HGHKD && parsed.HGUSD) {
        setFunds(parsed);
        showToast("Restored workspace backup.");
      }
    } catch {
      showToast("Invalid backup JSON file.");
    }
    e.target.value = "";
  };

  const handleResetTemplate = () => {
    setFunds(createMasterTemplateFunds());
    setLastOptResults({});
    localStorage.removeItem(STORAGE_KEY);
    showToast("Reset to MM Master Template (30 Dec 2026) baseline.");
  };

  const navTabs: Array<{ id: ActiveTab; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: "horizon",
      label: `${activeFund.sheetName} Liquidity & Pro Forma`,
      icon: <CalendarRange className="h-3.5 w-3.5" />,
    },
    {
      id: "optimizer",
      label: "Deposit Optimizer & Blotter",
      icon: <Sparkles className="h-3.5 w-3.5" />,
      badge: activeFund.proposedDeals.length || undefined,
    },
    {
      id: "rates",
      label: "Bank Rate Matrix",
      icon: <Table2 className="h-3.5 w-3.5" />,
      badge: activeFund.rateQuotes.length,
    },
    {
      id: "counterparties",
      label: "Issuer Limits",
      icon: <Building2 className="h-3.5 w-3.5" />,
      badge: activeFund.counterparties.length,
    },
    {
      id: "rules",
      label: "Regulatory Rules",
      icon: <ShieldCheck className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Print-Only Header */}
      <div className="print-only hidden mb-6 border-b-2 border-slate-900 px-4 pt-2 pb-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {activeFund.code} — MM Master Pro Forma &amp; Compliance Sign-Off
            </h1>
            <p className="text-xs text-slate-600">
              Multi-Day Liquidity Horizon (T+0..T+6) &amp; HK SFC UT Code Ch. 8.2 Pre-Trade Check
            </p>
          </div>
          <div className="text-right text-xs text-slate-700">
            <div>Base Date: {activeFund.baseDate}</div>
            <div>Currency: {activeFund.currency} (ACT/{activeFund.dayCountBasis})</div>
            <div>Sheet Reference: {activeFund.sheetName}</div>
          </div>
        </div>
      </div>

      {/* Top Navigation */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs">
                <Landmark className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-bold tracking-tight text-slate-900">
                  MMF Treasury Ops
                </div>
                <div className="text-[11px] text-slate-500">
                  MM Master Template (HGHKD / HGUSD)
                </div>
              </div>
            </div>

            <div className="hidden h-6 w-px bg-slate-200 sm:block" />

            {/* HGHKD / HGUSD Tab Switcher */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              {(["HGHKD", "HGUSD"] as FundId[]).map((fid) => {
                const f = funds[fid];
                const isActive = fid === activeFundId;
                return (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => setActiveFundId(fid)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-white text-blue-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {f.code}
                    <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                      {f.currency} • ACT/{f.dayCountBasis}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Action Controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => masterUploadRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Upload Master (.xlsm/.xlsx)
            </button>
            <input
              ref={masterUploadRef}
              type="file"
              accept=".xlsm,.xlsx,.xls"
              onChange={handleUploadMasterWorkbook}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Backup
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Restore
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json"
              onChange={handleRestoreBackup}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleResetTemplate}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Demo
            </button>
            <button
              type="button"
              onClick={lockPortal}
              title="Lock portal and require password"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <Lock className="h-3.5 w-3.5" />
              Lock
            </button>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6">
          <nav className="-mb-px flex gap-1 overflow-x-auto">
            {navTabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition ${
                    isActive
                      ? "border-blue-600 text-blue-700"
                      : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                  {tab.badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                        isActive ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Toast Notification Banner */}
      {toastMsg && (
        <div className="no-print mx-auto mt-4 max-w-[1400px] px-4 sm:px-6">
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 shadow-xs">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        {activeTab === "horizon" && (
          <HorizonProFormaView
            fund={activeFund}
            summary={summary}
            onUpdateFund={updateActiveFund}
            onRunOptimize={handleRunOptimize}
            onClearProForma={handleClearProForma}
            onOpenImport={(ds) => setImportModalDataset(ds)}
          />
        )}

        {activeTab === "optimizer" && (
          <OptimizerBlotterView
            fund={activeFund}
            summary={summary}
            lastOptResult={lastOptResults[activeFundId] ?? null}
            onRunOptimize={handleRunOptimize}
            onUpdateSettings={(optimizerSettings) =>
              updateActiveFund({ ...activeFund, optimizerSettings })
            }
            onUpdateDeals={handleUpdateDeals}
          />
        )}

        {activeTab === "rates" && (
          <RatesTab
            fund={activeFund}
            onUpdateFund={updateActiveFund}
            onOpenImport={(ds) => setImportModalDataset(ds)}
          />
        )}

        {activeTab === "counterparties" && (
          <CounterpartiesTab
            fund={activeFund}
            onUpdateFund={updateActiveFund}
            onOpenImport={(ds) => setImportModalDataset(ds)}
          />
        )}

        {activeTab === "rules" && <RulesTab fund={activeFund} onUpdateFund={updateActiveFund} />}
      </main>

      {/* Print Sign-Off Footer */}
      <div className="print-only hidden mt-8 border-t border-slate-300 px-4 pt-6">
        <div className="grid grid-cols-3 gap-8 text-xs text-slate-700">
          <div>
            <div className="font-semibold">Prepared By (Dealer / PM):</div>
            <div className="mt-8 border-b border-slate-400" />
          </div>
          <div>
            <div className="font-semibold">Pre-Trade Compliance Review:</div>
            <div className="mt-8 border-b border-slate-400" />
          </div>
          <div>
            <div className="font-semibold">Operations / Settlement:</div>
            <div className="mt-8 border-b border-slate-400" />
          </div>
        </div>
      </div>

      <ImportDataModal
        isOpen={importModalDataset !== null}
        dataset={importModalDataset ?? "horizon_cash"}
        currency={activeFund.currency}
        existingHorizonDays={activeFund.horizonDays}
        onClose={() => setImportModalDataset(null)}
        onImportHorizonCash={handleImportHorizonCash}
        onImportRoutineTds={handleImportRoutineTds}
        onImportRates={handleImportRates}
        onImportCounterparties={handleImportCounterparties}
      />
    </div>
  );
}
