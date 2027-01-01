"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from "lucide-react";
import {
  DATASET_FIELDS,
  downloadTemplate,
  ImportDatasetType,
  mapRowsToCounterparties,
  mapRowsToHorizonCash,
  mapRowsToRates,
  mapRowsToRoutineTds,
  ParsedTable,
  parseTabularText,
  readExcelFile,
  suggestColumnMapping,
} from "@/lib/excelAndPaste";
import {
  BankRateQuote,
  CounterpartyLimit,
  Currency,
  HorizonDayInput,
  RoutineTdPosition,
} from "@/types/mmf";

interface ImportDataModalProps {
  isOpen: boolean;
  dataset: ImportDatasetType;
  currency: Currency;
  existingHorizonDays: HorizonDayInput[];
  onClose: () => void;
  onImportHorizonCash: (days: HorizonDayInput[]) => void;
  onImportRoutineTds: (items: RoutineTdPosition[], mode: "replace" | "append") => void;
  onImportRates: (items: BankRateQuote[], mode: "replace" | "append") => void;
  onImportCounterparties: (items: CounterpartyLimit[], mode: "replace" | "append") => void;
}

const DATASET_TITLES: Record<ImportDatasetType, string> = {
  horizon_cash: "Import Cash for Investment Horizon (T+0 to T+6)",
  routine_tds: "Import Routine TD Ladder (O/N, T/N, Weekly TDs)",
  rates: "Import Daily Bank Rate Matrix",
  counterparties: "Import Issuer & Counterparty Limits",
};

const PASTE_PLACEHOLDERS: Record<ImportDatasetType, string> = {
  horizon_cash:
    "Paste either a vertical table (Date, Label, Cash for Investment) OR copy Row 3 (C3:J3) directly from HGHKD / HGUSD:\nExample (Horizontal C3:J3):\n89000000\t87500000\t87500000\t86000000\t86000000\t108000000\t108000000\t120000000",
  routine_tds:
    "Paste Routine TD ladder from Excel or CSV:\nBucket\tIssuer\tP+I Amount\tMaturity T+\tDue Date\nON\tBank Gamma\t32000000\t1\t2026-12-30\nWEEKLY\tBank Delta\t44000000\t5\t2027-01-05",
  rates:
    "Paste bank rate sheet directly from Excel / Bloomberg / CSV:\nBank\tO/N\tT/N\t1W\t2W\t1M\t2M\t3M\nBank Alpha\t4.38\t4.36\t4.48\t4.54\t4.64\t4.70\t4.77",
  counterparties:
    "Paste issuer limit table from Excel or CSV:\nIssuer\tParent Group\tRating\tMax Issuer Cap (%)\tExisting CD/CP/Long TD\tApproved\nBank Alpha\tAlpha Financial Group\tA+\t10\t0\tYes",
};

export default function ImportDataModal({
  isOpen,
  dataset,
  currency,
  existingHorizonDays,
  onClose,
  onImportHorizonCash,
  onImportRoutineTds,
  onImportRates,
  onImportCounterparties,
}: ImportDataModalProps) {
  const [sourceMode, setSourceMode] = useState<"paste" | "excel">("paste");
  const [rawText, setRawText] = useState("");
  const [parsed, setParsed] = useState<ParsedTable | null>(null);
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [importMode, setImportMode] = useState<"replace" | "append">("replace");
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fields = DATASET_FIELDS[dataset];

  const isHorizontalCashRow =
    dataset === "horizon_cash" &&
    parsed !== null &&
    parsed.rows.length === 1 &&
    parsed.rows[0].length >= 4 &&
    (mapping.cashForInvestment ?? -1) < 0;

  const handleParsePaste = (text: string) => {
    setRawText(text);
    setError("");
    if (!text.trim()) {
      setParsed(null);
      setMapping({});
      return;
    }
    const table = parseTabularText(text);
    if (table.rows.length === 0) {
      setParsed(null);
      setError("Paste at least one data row (tab, comma, or semicolon separated).");
      return;
    }
    setParsed(table);
    setMapping(suggestColumnMapping(table.headers, dataset));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setFileName(file.name);
    try {
      const table = await readExcelFile(file);
      if (table.headers.length === 0 || table.rows.length === 0) {
        setParsed(null);
        setError("The uploaded file appears empty.");
        return;
      }
      setParsed(table);
      setMapping(suggestColumnMapping(table.headers, dataset));
    } catch (err) {
      setError(`Failed to parse file: ${err instanceof Error ? err.message : "Unknown error"}`);
      setParsed(null);
    }
  };

  const previewCount = useMemo(() => {
    if (!parsed) return 0;
    if (dataset === "horizon_cash") {
      return isHorizontalCashRow ? parsed.rows[0].length : parsed.rows.length;
    }
    if (dataset === "routine_tds") return mapRowsToRoutineTds(parsed.rows, mapping).length;
    if (dataset === "rates") return mapRowsToRates(parsed.rows, mapping).length;
    return mapRowsToCounterparties(parsed.rows, mapping).length;
  }, [parsed, mapping, dataset, isHorizontalCashRow]);

  const missingRequired = useMemo(() => {
    if (isHorizontalCashRow) return [];
    return fields.filter((f) => f.required && (mapping[f.key] === undefined || mapping[f.key] < 0));
  }, [fields, mapping, isHorizontalCashRow]);

  const handleConfirm = () => {
    if (!parsed || missingRequired.length > 0) return;

    if (dataset === "horizon_cash") {
      const nextDays = mapRowsToHorizonCash(parsed.rows, mapping, existingHorizonDays);
      onImportHorizonCash(nextDays);
    } else if (dataset === "routine_tds") {
      const items = mapRowsToRoutineTds(parsed.rows, mapping);
      if (items.length === 0) {
        setError("No valid TD rows could be parsed.");
        return;
      }
      onImportRoutineTds(items, importMode);
    } else if (dataset === "rates") {
      const items = mapRowsToRates(parsed.rows, mapping);
      if (items.length === 0) {
        setError("No valid rate rows could be parsed.");
        return;
      }
      onImportRates(items, importMode);
    } else {
      const items = mapRowsToCounterparties(parsed.rows, mapping);
      if (items.length === 0) {
        setError("No valid issuer rows could be parsed.");
        return;
      }
      onImportCounterparties(items, importMode);
    }

    setRawText("");
    setParsed(null);
    setFileName("");
    setError("");
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{DATASET_TITLES[dataset]}</h2>
            <p className="text-xs text-slate-500">
              Upload `.xlsx`/`.csv` or paste tabular data directly from Excel or Bloomberg.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => downloadTemplate(dataset, currency)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Template
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setSourceMode("paste")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                  sourceMode === "paste" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Paste from Excel / Text
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("excel")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                  sourceMode === "excel" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Upload Excel / CSV
              </button>
            </div>

            {dataset !== "horizon_cash" && (
              <div className="flex items-center gap-3 text-xs">
                <span className="font-medium text-slate-600">Mode:</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === "replace"}
                    onChange={() => setImportMode("replace")}
                    className="accent-blue-600"
                  />
                  Replace
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === "append"}
                    onChange={() => setImportMode("append")}
                    className="accent-blue-600"
                  />
                  Append / Merge
                </label>
              </div>
            )}
          </div>

          {sourceMode === "paste" ? (
            <textarea
              value={rawText}
              onChange={(e) => handleParsePaste(e.target.value)}
              rows={6}
              placeholder={PASTE_PLACEHOLDERS[dataset]}
              className="font-mono-tabular w-full rounded-lg border border-slate-300 bg-slate-50/50 p-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center hover:border-blue-400 hover:bg-blue-50/30"
            >
              <Upload className="mb-2 h-7 w-7 text-blue-600" />
              <p className="text-sm font-medium text-slate-800">
                {fileName ? `Loaded: ${fileName}` : "Click to select an Excel (.xlsx/.xls) or CSV file"}
              </p>
              <p className="mt-1 text-xs text-slate-500">Parsed 100% locally in your browser.</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {parsed && (
            <div className="space-y-4">
              {isHorizontalCashRow ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Detected horizontal <strong>Cash for Investment</strong> row ({parsed.rows[0].length} days) — will map directly across T+0..T+6!
                  </span>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                      Column Mapping (Auto-Detected)
                    </h3>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {previewCount} record{previewCount === 1 ? "" : "s"} ready
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {fields.map((f) => (
                      <div key={f.key} className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-600">
                          {f.label}
                          {f.required && <span className="ml-0.5 text-rose-500">*</span>}
                        </label>
                        <select
                          value={mapping[f.key] ?? -1}
                          onChange={(e) =>
                            setMapping((prev) => ({ ...prev, [f.key]: Number(e.target.value) }))
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                        >
                          <option value={-1}>— Skip —</option>
                          {parsed.headers.map((h, i) => (
                            <option key={i} value={i}>
                              {h || `Column ${i + 1}`}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <tr>
                      {parsed.headers.map((h, i) => (
                        <th key={i} className="px-3 py-2 whitespace-nowrap">
                          {h || `Col ${i + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsed.rows.slice(0, 5).map((r, rIdx) => (
                      <tr key={rIdx}>
                        {r.map((cell, cIdx) => (
                          <td key={cIdx} className="font-mono-tabular px-3 py-1.5 whitespace-nowrap text-slate-700">
                            {cell || "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <div className="text-xs text-slate-500">
            {missingRequired.length > 0 && parsed
              ? `Map required: ${missingRequired.map((f) => f.label).join(", ")}`
              : "Supports Excel paste (TSV), CSV, and decimal percentages."}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!parsed || missingRequired.length > 0 || previewCount === 0}
              onClick={handleConfirm}
              className="whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-40"
            >
              Import {previewCount > 0 ? `(${previewCount})` : ""}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
