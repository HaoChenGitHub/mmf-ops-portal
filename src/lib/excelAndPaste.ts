import * as XLSX from "xlsx";
import {
  BankRateQuote,
  CounterpartyLimit,
  Currency,
  FundId,
  FundProfile,
  HorizonComplianceSummary,
  HorizonDayInput,
  ProposedDeal,
  RoutineTdPosition,
  STANDARD_TENORS,
  TenorCode,
} from "@/types/mmf";
import { formatCurrency, formatDays, formatPct } from "./formatters";

export type ImportDatasetType = "horizon_cash" | "routine_tds" | "rates" | "counterparties";

export interface ParsedTable {
  headers: string[];
  rows: string[][];
}

export interface ColumnFieldDef {
  key: string;
  label: string;
  required: boolean;
}

export const DATASET_FIELDS: Record<ImportDatasetType, ColumnFieldDef[]> = {
  horizon_cash: [
    { key: "date", label: "Date", required: false },
    { key: "label", label: "Day Label (T+0..T+6 / Holiday)", required: false },
    { key: "cashForInvestment", label: "Cash for Investment", required: true },
    { key: "testingFlow", label: "Testing Inflow/Outflow", required: false },
    { key: "maturingWithin1WkPct", label: "Maturity <= 1W (%)", required: false },
  ],
  routine_tds: [
    { key: "bucket", label: "Bucket (ON / TN / WEEKLY / LONG_DATED)", required: true },
    { key: "issuer", label: "Issuer / Bank", required: true },
    { key: "principalPlusInterest", label: "P+I Amount", required: true },
    { key: "maturityTPlus", label: "Maturity T+", required: false },
    { key: "dueDate", label: "Due Date", required: false },
  ],
  rates: [
    { key: "bankName", label: "Bank / Issuer", required: true },
    ...STANDARD_TENORS.map((t) => ({
      key: `tenor_${t.code}`,
      label: `${t.code} Rate (%)`,
      required: false,
    })),
  ],
  counterparties: [
    { key: "bankName", label: "Issuer / Bank Name", required: true },
    { key: "parentGroup", label: "Parent Group", required: false },
    { key: "creditRating", label: "Rating", required: false },
    { key: "maxIssuerPct", label: "Max Issuer Cap (%)", required: false },
    { key: "existingNonRoutineExposure", label: "Existing CD/CP/Long TD", required: false },
    { key: "bankCapitalReserves", label: "Bank Capital & Reserves", required: false },
    { key: "approved", label: "Approved (Y/N)", required: false },
  ],
};

function cellNumber(ws: XLSX.WorkSheet, addr: string): number {
  const c = ws[addr];
  if (!c || c.v === undefined || c.v === null || c.v === "") return 0;
  const n = Number(c.v);
  return isNaN(n) ? 0 : n;
}

function cellString(ws: XLSX.WorkSheet, addr: string): string {
  const c = ws[addr];
  if (!c || c.v === undefined || c.v === null) return "";
  if (c.v instanceof Date && !isNaN(c.v.getTime())) {
    return c.v.toISOString().slice(0, 10);
  }
  return String(c.v).trim();
}

/**
 * Native parser for the MM Master Template (.xlsm / .xlsx) reading tabs HGHKD and HGUSD directly!
 * Extracts:
 * - Row 1/2: Dates & T+0..T+6 / Holiday labels (Cols C..J)
 * - Row 3: Cash for Investment (C3:J3)
 * - Row 13: NAV (T+1) (C13)
 * - Row 14: Phoenix WAM (C14) if populated
 * - Cols L-O: O/N TDs (rows 14-16), T/N TDs (rows 18-19), Weekly TDs #1-#3 (rows 21-23), Long-Dated TDs (rows 25-28)
 * - Rows 33-40: Proposed Cashflows & Testing Inflow/Outflow (C33:J40)
 * - Row 59: Maturity <= 1 week % (C59:J59)
 */
export async function parseMasterTemplateWorkbook(
  file: File,
  currentFunds: Record<FundId, FundProfile>
): Promise<{ funds: Record<FundId, FundProfile>; importedSheets: string[] }> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const nextFunds: Record<FundId, FundProfile> = {
    HGHKD: { ...currentFunds.HGHKD },
    HGUSD: { ...currentFunds.HGUSD },
  };
  const importedSheets: string[] = [];

  const cols = ["C", "D", "E", "F", "G", "H", "I", "J"];

  for (const sheetId of ["HGHKD", "HGUSD"] as FundId[]) {
    const ws = wb.Sheets[sheetId];
    if (!ws) continue;
    importedSheets.push(sheetId);

    const base = currentFunds[sheetId];
    const baseDate = cellString(ws, "C2") || base.baseDate;
    const navTPlus1 = cellNumber(ws, "C13") || base.navTPlus1;
    const phoenixWam = cellNumber(ws, "C14") || base.phoenixWamDays;

    // Parse 8 horizon columns C..J
    const horizonDays: HorizonDayInput[] = cols.map((col, idx) => {
      const dateStr =
        idx === 0
          ? baseDate
          : cellString(ws, `${col}1`) || base.horizonDays[idx]?.date || baseDate;
      const rawLabel =
        idx === 0 ? "T+0" : cellString(ws, `${col}2`) || base.horizonDays[idx]?.label || `T+${idx}`;
      const isHoliday = rawLabel.toLowerCase().includes("holiday");
      const mat1wRaw = cellNumber(ws, `${col}59`);
      // Excel stores % as decimal (e.g. 0.02 = 2%)
      const maturingWithin1WkPct = mat1wRaw > 0 && mat1wRaw < 1 ? mat1wRaw * 100 : mat1wRaw;

      return {
        index: idx,
        date: dateStr,
        label: rawLabel,
        isHoliday,
        cashForInvestment: cellNumber(ws, `${col}3`),
        routineDailyTdFlow: cellNumber(ws, `${col}33`),
        routineTnTdFlow: cellNumber(ws, `${col}34`),
        routineWeeklyTdFlow: cellNumber(ws, `${col}35`),
        additionalTd1Flow: cellNumber(ws, `${col}36`),
        additionalTd2Flow: cellNumber(ws, `${col}37`),
        ustFlow: cellNumber(ws, `${col}38`),
        testingFlow: cellNumber(ws, `${col}40`),
        maturingWithin1WkPct,
      };
    });

    // Parse Routine TD Ladder (Cols L-O, Rows 14-28)
    const routineTds: RoutineTdPosition[] = [];
    // O/N TDs: Rows 14-16
    for (const r of [14, 15, 16]) {
      const issuer = cellString(ws, `L${r}`);
      const amt = cellNumber(ws, `M${r}`);
      if (issuer && amt > 0) {
        routineTds.push({
          id: `${sheetId}-on-${r}`,
          bucket: "ON",
          issuer,
          principalPlusInterest: amt,
          maturityTPlus: 1,
        });
      }
    }
    // T/N TDs: Rows 18-19
    for (const r of [18, 19]) {
      const issuer = cellString(ws, `L${r}`);
      const amt = cellNumber(ws, `M${r}`);
      if (issuer && amt > 0) {
        routineTds.push({
          id: `${sheetId}-tn-${r}`,
          bucket: "TN",
          issuer,
          principalPlusInterest: amt,
          maturityTPlus: 1,
        });
      }
    }
    // Weekly Liquidity TDs: Rows 21-23 (slots 1, 2, 3)
    [21, 22, 23].forEach((r, idx) => {
      const issuer = cellString(ws, `L${r}`);
      const amt = cellNumber(ws, `M${r}`);
      const matT = cellNumber(ws, `N${r}`) || 5;
      const dueDate = cellString(ws, `O${r}`) || undefined;
      if (issuer && amt > 0) {
        routineTds.push({
          id: `${sheetId}-wk-${idx + 1}`,
          bucket: "WEEKLY",
          slot: idx + 1,
          issuer,
          principalPlusInterest: amt,
          maturityTPlus: matT,
          dueDate,
        });
      }
    });
    // Other long-dated TDs: Rows 25-28
    for (const r of [25, 26, 27, 28]) {
      const issuer = cellString(ws, `L${r}`);
      const amt = cellNumber(ws, `M${r}`);
      const matT = cellNumber(ws, `N${r}`) || 30;
      const dueDate = cellString(ws, `O${r}`) || undefined;
      if (issuer && amt > 0) {
        routineTds.push({
          id: `${sheetId}-ld-${r}`,
          bucket: "LONG_DATED",
          issuer,
          principalPlusInterest: amt,
          maturityTPlus: matT,
          dueDate,
        });
      }
    }

    nextFunds[sheetId] = {
      ...base,
      baseDate,
      navTPlus1,
      phoenixWamDays: phoenixWam,
      horizonDays,
      routineTds: routineTds.length > 0 ? routineTds : base.routineTds,
      proposedDeals: [],
    };
  }

  return { funds: nextFunds, importedSheets };
}

/**
 * Parses pasted tabular text (TSV from Excel/Sheets, CSV, or semicolon-separated).
 */
export function parseTabularText(raw: string): ParsedTable {
  const lines = raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) return { headers: [], rows: [] };

  const first = lines[0];
  let delimiter = "\t";
  if (first.includes("\t")) delimiter = "\t";
  else if (first.includes(";")) delimiter = ";";
  else if (first.includes("|")) delimiter = "|";
  else delimiter = ",";

  const splitLine = (line: string): string[] => {
    if (delimiter === "\t") return line.split("\t").map((c) => c.trim());
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const parsedLines = lines.map(splitLine);
  const maxCols = Math.max(...parsedLines.map((r) => r.length));
  const normalize = (r: string[]) => Array.from({ length: maxCols }, (_, i) => (r[i] ?? "").trim());

  // Special case: if user pastes a SINGLE horizontal row of 8 numbers for Cash for Investment (C3:J3), detect & support!
  if (parsedLines.length === 1 && parsedLines[0].length >= 2) {
    return {
      headers: parsedLines[0].map((_, idx) => `Day ${idx}`),
      rows: [normalize(parsedLines[0])],
    };
  }

  return {
    headers: normalize(parsedLines[0]),
    rows: parsedLines.slice(1).map(normalize),
  };
}

export async function readExcelFile(file: File): Promise<ParsedTable> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = wb.Sheets[sheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: "",
  });

  const nonEmpty = rawMatrix.filter(
    (row) => Array.isArray(row) && row.some((cell) => String(cell ?? "").trim() !== "")
  );
  if (nonEmpty.length === 0) return { headers: [], rows: [] };

  const fmt = (cell: unknown): string => {
    if (cell === null || cell === undefined) return "";
    if (cell instanceof Date && !isNaN(cell.getTime())) return cell.toISOString().slice(0, 10);
    return String(cell).trim();
  };

  const maxCols = Math.max(...nonEmpty.map((r) => r.length));
  return {
    headers: Array.from({ length: maxCols }, (_, i) => fmt(nonEmpty[0][i])),
    rows: nonEmpty.slice(1).map((r) => Array.from({ length: maxCols }, (_, i) => fmt(r[i]))),
  };
}

export function suggestColumnMapping(
  headers: string[],
  dataset: ImportDatasetType
): Record<string, number> {
  const norm = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9/%$]/g, ""));
  const mapping: Record<string, number> = {};

  const findMatch = (patterns: string[]): number => {
    for (const pat of patterns) {
      const idx = norm.findIndex((h) => h === pat || h.includes(pat));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  if (dataset === "horizon_cash") {
    mapping.date = findMatch(["date", "daydate"]);
    mapping.label = findMatch(["label", "horizon", "day", "t+"]);
    mapping.cashForInvestment = findMatch(["cashforinvestment", "cash", "investment", "amount"]);
    mapping.testingFlow = findMatch(["testing", "inflow", "outflow", "flow"]);
    mapping.maturingWithin1WkPct = findMatch(["maturity", "1w", "1week"]);
  } else if (dataset === "routine_tds") {
    mapping.bucket = findMatch(["bucket", "type", "tenor", "category"]);
    mapping.issuer = findMatch(["issuer", "bank", "counterparty", "name"]);
    mapping.principalPlusInterest = findMatch(["p+i", "principal", "amount", "value"]);
    mapping.maturityTPlus = findMatch(["t+", "maturityt", "days"]);
    mapping.dueDate = findMatch(["duedate", "maturitydate", "date"]);
  } else if (dataset === "rates") {
    mapping.bankName = findMatch(["bank", "issuer", "counterparty", "broker", "name"]);
    const aliases: Record<TenorCode, string[]> = {
      "O/N": ["o/n", "on", "overnight", "1d"],
      "T/N": ["t/n", "tn", "tomnext"],
      "1W": ["1w", "1wk", "7d"],
      "2W": ["2w", "2wk", "14d"],
      "1M": ["1m", "1mo", "30d"],
      "2M": ["2m", "2mo", "60d"],
      "3M": ["3m", "3mo", "90d"],
      "6M": ["6m", "6mo", "180d"],
    };
    for (const t of STANDARD_TENORS) {
      mapping[`tenor_${t.code}`] = findMatch(aliases[t.code]);
    }
  } else if (dataset === "counterparties") {
    mapping.bankName = findMatch(["bank", "issuer", "counterparty", "entity", "name"]);
    mapping.parentGroup = findMatch(["parent", "group"]);
    mapping.creditRating = findMatch(["rating", "credit"]);
    mapping.maxIssuerPct = findMatch(["limit%", "cap%", "max%", "issuer%", "pct"]);
    mapping.existingNonRoutineExposure = findMatch(["existing", "nonroutine", "exposure"]);
    mapping.bankCapitalReserves = findMatch(["capital", "reserves"]);
    mapping.approved = findMatch(["approved", "active", "status"]);
  }

  return mapping;
}

function parseNum(raw: string): number {
  if (!raw) return NaN;
  const cleaned = raw.replace(/[,$HK%\s]/gi, "").trim();
  if (!cleaned || cleaned === "-" || cleaned === "N/A") return NaN;
  return Number(cleaned);
}

function parseBool(raw: string, fallback: boolean): boolean {
  const s = raw.trim().toLowerCase();
  if (!s) return fallback;
  if (["y", "yes", "true", "1", "approved", "active"].includes(s)) return true;
  if (["n", "no", "false", "0", "suspended"].includes(s)) return false;
  return fallback;
}

export function mapRowsToHorizonCash(
  rows: string[][],
  mapping: Record<string, number>,
  existingDays: HorizonDayInput[]
): HorizonDayInput[] {
  // Handle single horizontal pasted row from Excel C3:J3 (1 row with 8 numeric cells)
  if (rows.length === 1 && rows[0].length >= 4 && mapping.cashForInvestment < 0) {
    const nums = rows[0].map(parseNum);
    if (nums.filter((n) => !isNaN(n)).length >= 4) {
      return existingDays.map((d, i) => ({
        ...d,
        cashForInvestment: !isNaN(nums[i]) ? nums[i] : d.cashForInvestment,
      }));
    }
  }

  return existingDays.map((existing, idx) => {
    const r = rows[idx];
    if (!r) return existing;
    const cash = mapping.cashForInvestment >= 0 ? parseNum(r[mapping.cashForInvestment] ?? "") : NaN;
    const date = mapping.date >= 0 && r[mapping.date] ? r[mapping.date].trim() : existing.date;
    const label = mapping.label >= 0 && r[mapping.label] ? r[mapping.label].trim() : existing.label;
    const testing = mapping.testingFlow >= 0 ? parseNum(r[mapping.testingFlow] ?? "") : NaN;
    const mat1w =
      mapping.maturingWithin1WkPct >= 0 ? parseNum(r[mapping.maturingWithin1WkPct] ?? "") : NaN;

    return {
      ...existing,
      date,
      label,
      isHoliday: label.toLowerCase().includes("holiday"),
      cashForInvestment: isNaN(cash) ? existing.cashForInvestment : cash,
      testingFlow: isNaN(testing) ? existing.testingFlow : testing,
      maturingWithin1WkPct: isNaN(mat1w) ? existing.maturingWithin1WkPct : mat1w,
    };
  });
}

export function mapRowsToRoutineTds(
  rows: string[][],
  mapping: Record<string, number>
): RoutineTdPosition[] {
  const result: RoutineTdPosition[] = [];
  let weeklySlot = 1;
  rows.forEach((r, idx) => {
    const issuer = mapping.issuer >= 0 ? r[mapping.issuer]?.trim() : "";
    const amt =
      mapping.principalPlusInterest >= 0 ? parseNum(r[mapping.principalPlusInterest] ?? "") : NaN;
    if (!issuer || isNaN(amt) || amt <= 0) return;

    const rawBucket = (mapping.bucket >= 0 ? r[mapping.bucket] ?? "" : "ON").trim().toUpperCase();
    let bucket: RoutineTdPosition["bucket"] = "ON";
    if (rawBucket.includes("TN") || rawBucket.includes("T/N")) bucket = "TN";
    else if (rawBucket.includes("WEEK") || rawBucket.includes("1W")) bucket = "WEEKLY";
    else if (rawBucket.includes("LONG")) bucket = "LONG_DATED";

    const matT =
      mapping.maturityTPlus >= 0
        ? parseNum(r[mapping.maturityTPlus] ?? "")
        : bucket === "WEEKLY"
          ? 5
          : 1;
    const dueDate = mapping.dueDate >= 0 ? r[mapping.dueDate]?.trim() || undefined : undefined;

    result.push({
      id: `imp-td-${Date.now()}-${idx}`,
      bucket,
      slot: bucket === "WEEKLY" ? weeklySlot++ : undefined,
      issuer,
      principalPlusInterest: amt,
      maturityTPlus: isNaN(matT) ? (bucket === "WEEKLY" ? 5 : 1) : matT,
      dueDate,
    });
  });
  return result;
}

export function mapRowsToRates(
  rows: string[][],
  mapping: Record<string, number>
): BankRateQuote[] {
  const result: BankRateQuote[] = [];
  rows.forEach((row, idx) => {
    const bankName = mapping.bankName >= 0 ? row[mapping.bankName]?.trim() : "";
    if (!bankName) return;
    const rates: Partial<Record<TenorCode, number>> = {};
    for (const t of STANDARD_TENORS) {
      const col = mapping[`tenor_${t.code}`];
      if (col >= 0 && row[col]) {
        const val = parseNum(row[col]);
        if (!isNaN(val) && val > 0) {
          rates[t.code] = Math.round((val < 0.25 ? val * 100 : val) * 10000) / 10000;
        }
      }
    }
    if (Object.keys(rates).length > 0) {
      result.push({ id: `imp-q-${Date.now()}-${idx}`, bankName, rates });
    }
  });
  return result;
}

export function mapRowsToCounterparties(
  rows: string[][],
  mapping: Record<string, number>
): CounterpartyLimit[] {
  const result: CounterpartyLimit[] = [];
  rows.forEach((row, idx) => {
    const bankName = mapping.bankName >= 0 ? row[mapping.bankName]?.trim() : "";
    if (!bankName) return;
    const parentGroup =
      mapping.parentGroup >= 0 && row[mapping.parentGroup]?.trim()
        ? row[mapping.parentGroup].trim()
        : bankName;
    const creditRating =
      mapping.creditRating >= 0 && row[mapping.creditRating]?.trim()
        ? row[mapping.creditRating].trim()
        : "A";
    const pctRaw = mapping.maxIssuerPct >= 0 ? parseNum(row[mapping.maxIssuerPct] ?? "") : NaN;
    const maxIssuerPct = isNaN(pctRaw) ? 10 : pctRaw > 0 && pctRaw <= 1 ? pctRaw * 100 : pctRaw;
    const existRaw =
      mapping.existingNonRoutineExposure >= 0
        ? parseNum(row[mapping.existingNonRoutineExposure] ?? "")
        : NaN;
    const capResRaw =
      mapping.bankCapitalReserves >= 0 ? parseNum(row[mapping.bankCapitalReserves] ?? "") : NaN;
    const approved = mapping.approved >= 0 ? parseBool(row[mapping.approved] ?? "", true) : true;

    result.push({
      id: `imp-cp-${Date.now()}-${idx}`,
      bankName,
      parentGroup,
      isSFI: true,
      creditRating,
      maxIssuerPct,
      existingNonRoutineExposure: isNaN(existRaw) ? 0 : existRaw,
      bankCapitalReserves: isNaN(capResRaw) ? 0 : capResRaw,
      approved,
    });
  });
  return result;
}

export function downloadTemplate(dataset: ImportDatasetType, currency: Currency) {
  let data: (string | number)[][] = [];
  let filename = "";
  if (dataset === "horizon_cash") {
    filename = `MM_${currency}_Cash_Horizon_Template.xlsx`;
    data = [
      ["Date", "Label", "Cash for Investment", "Testing Flow", "Maturity <= 1W (%)"],
      ["2026-12-29", "T+0", 89000000, 0, 0],
      ["2026-12-30", "T+1", 87500000, 0, 0],
      ["2026-12-31", "Holiday", 87500000, 0, 0],
      ["2027-01-03", "T+2", 86000000, 0, 0],
      ["2027-01-04", "T+3", 86000000, 0, 0],
      ["2027-01-05", "T+4", 108000000, 0, 0],
      ["2027-01-06", "T+5", 108000000, 0, 0],
      ["2027-01-07", "T+6", 120000000, 0, 0],
    ];
  } else if (dataset === "routine_tds") {
    filename = `MM_${currency}_Routine_TDs_Template.xlsx`;
    data = [
      ["Bucket", "Issuer", "P+I Amount", "Maturity T+", "Due Date"],
      ["ON", "Bank Gamma", 32000000, 1, "2026-12-30"],
      ["ON", "Bank Delta", 4000000, 1, "2026-12-30"],
      ["WEEKLY", "Bank Delta", 44000000, 5, "2027-01-05"],
    ];
  } else if (dataset === "rates") {
    filename = `MM_${currency}_Bank_Rates_Template.xlsx`;
    data = [
      ["Bank", "O/N", "T/N", "1W", "2W", "1M", "2M", "3M"],
      ["Bank Alpha", 4.38, 4.36, 4.48, 4.54, 4.64, 4.70, 4.77],
      ["Bank Beta", 4.35, 4.34, 4.45, 4.51, 4.61, 4.68, 4.74],
      ["Bank Gamma", 4.42, 4.40, 4.50, 4.56, 4.66, 4.72, 4.79],
    ];
  } else {
    filename = `MM_${currency}_Issuer_Limits_Template.xlsx`;
    data = [
      ["Issuer", "Parent Group", "Rating", "Max Issuer Cap (%)", "Existing CD/CP/Long TD", "Bank Capital & Reserves", "Approved"],
      ["Bank Alpha", "Alpha Financial Group", "A+", 10, 0, 0, "Yes"],
      ["Bank Beta", "Beta Banking Group", "AA-", 10, 0, 0, "Yes"],
      ["Bank Gamma", "Gamma Holdings", "A+", 10, 0, 0, "Yes"],
    ];
  }
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Template");
  XLSX.writeFile(wb, filename);
}

/**
 * Exports a Master-Template-compatible .xlsx workbook containing:
 * 1. HGHKD / HGUSD Pro Forma Horizon Grid
 * 2. Proposed Deal Blotter
 * 3. Compliance & Issuer Exposure Check
 */
export function exportMasterWorkbook(
  fund: FundProfile,
  summary: HorizonComplianceSummary,
  deals: ProposedDeal[]
) {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Horizon Pro Forma matching HGHKD / HGUSD structure
  const datesRow = ["", "Date", ...summary.days.map((d) => d.date)];
  const labelsRow = [fund.code, "Horizon", ...summary.days.map((d) => d.label)];
  const horizonRows: (string | number)[][] = [
    datesRow,
    labelsRow,
    ["Projections/assumptions", "Cash for Investment", ...summary.days.map((d) => d.cashForInvestment)],
    ["TDs to Place", "O/N TD", ...summary.days.map((d) => d.onTdToPlace)],
    ["", "T/N TD", ...summary.days.map((d) => d.tnTdToPlace)],
    ["", "Weekly TD", ...summary.days.map((d) => d.weeklyTdToPlace)],
    ["", "Baseline Cash at Custodian", ...summary.days.map((d) => d.baselineCash)],
    ["", "Already in Weekly", ...summary.days.map((d) => d.alreadyInWeekly)],
    [],
    ["Routine Full Roll", "Cash at HSBC Custodian (<10%)", ...summary.days.map((d) => Number(d.baselineCashPct.toFixed(2)))],
    ["", "Daily Liquidity (>7.5%)", ...summary.days.map((d) => Number(d.baselineDailyLiqPct.toFixed(2)))],
    ["", "Weekly Liquidity (>15%)", ...summary.days.map((d) => Number(d.baselineWeeklyLiqPct.toFixed(2)))],
    [],
    ["Pro Forma Cashflows", "Routine Daily TD Flow", ...fund.horizonDays.map((d) => d.routineDailyTdFlow)],
    ["", "Routine TN TD Flow", ...fund.horizonDays.map((d) => d.routineTnTdFlow)],
    ["", "Routine Weekly TD Flow", ...fund.horizonDays.map((d) => d.routineWeeklyTdFlow)],
    ["", "1. Additional TD/CD/CP Flow", ...fund.horizonDays.map((d) => d.additionalTd1Flow)],
    ["", "2. Additional TD/CD/CP Flow", ...fund.horizonDays.map((d) => d.additionalTd2Flow)],
    ["", "UST Flow", ...fund.horizonDays.map((d) => d.ustFlow)],
    ["", "Testing Inflow/Outflow", ...fund.horizonDays.map((d) => d.testingFlow)],
    ["", "Cumulative Flow", ...summary.days.map((d) => d.cumulativeFlow)],
    ["", "Pro Forma Cash at Custodian", ...summary.days.map((d) => d.proFormaCash)],
    [],
    ["Pro Forma Scenario", "Pro Forma Cash (<10%)", ...summary.days.map((d) => Number(d.proFormaCashPct.toFixed(2)))],
    ["", "Pro Forma Daily Liquidity (>7.5%)", ...summary.days.map((d) => Number(d.proFormaDailyLiqPct.toFixed(2)))],
    ["", "Est. Weekly Liquidity (>15%)", ...summary.days.map((d) => Number(d.estWeeklyLiqPct.toFixed(2)))],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(horizonRows), fund.sheetName);

  // Sheet 2: Deal Blotter
  const dealRows: (string | number)[][] = [
    ["Fund", "Value Day", "Issuer / Bank", "Tenor", "Days", `Principal (${fund.currency})`, "Rate (%)", "Maturity Date", "Pro Forma Bucket", "Status"],
    ...deals.map((d) => [
      fund.code,
      fund.horizonDays[d.valueDayIndex]?.label ?? "T+0",
      d.bankName,
      d.tenor,
      d.tenorDays,
      d.amount,
      d.ratePct,
      d.maturityDate,
      d.proFormaBucket,
      d.locked ? (d.isManual ? "Manual" : "Locked") : "Optimized",
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dealRows), "Deal Blotter");

  // Sheet 3: Issuer & Regulatory Check
  const issuerRows: (string | number)[][] = [
    ["Issuer", "Parent Group", "O/N TD", "Weekly TD", "Non-Routine", "Proposed", "Post-Trade Total", "% NAV", "Cap %", "Room", "Status"],
    ...summary.issuers.map((i) => [
      i.bankName,
      i.parentGroup,
      i.routineOnAmount,
      i.routineWeeklyAmount,
      i.existingNonRoutineAmount,
      i.proposedDealsAmount,
      i.postTradeTotalAmount,
      Number(i.postTradePct.toFixed(2)),
      Number(i.capPct.toFixed(2)),
      Math.round(i.remainingRoomAmount),
      i.status.toUpperCase(),
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(issuerRows), "Issuer Exposure");

  XLSX.writeFile(wb, `${fund.sheetName}_ProForma_Blotter_${fund.baseDate}.xlsx`);
}

export function formatDealSummaryText(
  fund: FundProfile,
  summary: HorizonComplianceSummary,
  deals: ProposedDeal[]
): string {
  const lines = [
    `=== ${fund.code} (${fund.currency}) — MM Master Pro Forma & Deposit Blotter ===`,
    `Base Date: ${fund.baseDate} | NAV (T+1): ${formatCurrency(fund.navTPlus1, fund.currency)} | ACT/${fund.dayCountBasis}`,
    "",
    "PROPOSED PLACEMENTS:",
    ...(deals.length === 0
      ? ["  (No proposed placements)"]
      : deals.map(
          (d, i) =>
            `  ${i + 1}. ${d.bankName} | ${d.tenor} (${d.tenorDays}d, mat ${d.maturityDate}) | ${formatCurrency(d.amount, fund.currency)} @ ${formatPct(d.ratePct)}${d.locked ? " [LOCKED]" : ""}`
        )),
    "",
    "HORIZON COMPLIANCE (T+0..T+6):",
    `  Peak HSBC Custodian Cash: ${formatPct(summary.baselinePeakCashPct)} -> ${formatPct(summary.proFormaPeakCashPct)} (Cap < ${fund.rules.maxCustodianCashPct}%)`,
    `  Min Daily Liquidity:      ${formatPct(summary.baselineMinDailyLiqPct)} -> ${formatPct(summary.proFormaMinDailyLiqPct)} (Floor > ${fund.rules.minDailyLiquidityPct}%)`,
    `  Min Est. Weekly Liquidity:${formatPct(summary.baselineMinWeeklyLiqPct)} -> ${formatPct(summary.proFormaMinWeeklyLiqPct)} (Floor > ${fund.rules.minWeeklyLiquidityPct}%)`,
    `  Phoenix WAM:              ${formatDays(summary.preTradeWamDays)} -> ${formatDays(summary.postTradeWamDays)} (Cap < ${fund.rules.maxWamDays}d)`,
    `  Overall Post-Trade Status: ${summary.overallPostStatus.toUpperCase()} (${summary.breachCount} breaches, ${summary.warnCount} warnings)`,
  ];
  return lines.join("\n");
}
