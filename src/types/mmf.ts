export type Currency = "USD" | "HKD";

export type FundId = "HGHKD" | "HGUSD";

export type TenorCode = "O/N" | "T/N" | "1W" | "2W" | "1M" | "2M" | "3M" | "6M";

export interface TenorDefinition {
  code: TenorCode;
  label: string;
  days: number;
  isDla: boolean;
  isWla: boolean;
  proFormaRow: "dailyTd" | "tnTd" | "weeklyTd" | "additional1";
}

export const STANDARD_TENORS: TenorDefinition[] = [
  { code: "O/N", label: "Overnight (1D)", days: 1, isDla: true, isWla: true, proFormaRow: "dailyTd" },
  { code: "T/N", label: "Tom/Next (1D v/d T+1)", days: 1, isDla: true, isWla: true, proFormaRow: "tnTd" },
  { code: "1W", label: "1 Week (7D)", days: 7, isDla: false, isWla: true, proFormaRow: "weeklyTd" },
  { code: "2W", label: "2 Weeks (14D)", days: 14, isDla: false, isWla: false, proFormaRow: "additional1" },
  { code: "1M", label: "1 Month (30D)", days: 30, isDla: false, isWla: false, proFormaRow: "additional1" },
  { code: "2M", label: "2 Months (60D)", days: 60, isDla: false, isWla: false, proFormaRow: "additional1" },
  { code: "3M", label: "3 Months (90D)", days: 90, isDla: false, isWla: false, proFormaRow: "additional1" },
  { code: "6M", label: "6 Months (180D)", days: 180, isDla: false, isWla: false, proFormaRow: "additional1" },
];

export const TENOR_MAP: Record<TenorCode, TenorDefinition> = STANDARD_TENORS.reduce(
  (acc, t) => {
    acc[t.code] = t;
    return acc;
  },
  {} as Record<TenorCode, TenorDefinition>
);

export type RoutineTdBucket = "ON" | "TN" | "WEEKLY" | "LONG_DATED";

/**
 * Matches the right-hand TD Breakdown in HGHKD / HGUSD (Cols L–O, Rows 13–28):
 * O/N TDs, T/N TDs, Weekly Liquidity TDs (slots 1–3 with T+ maturity), Other Long Dated TDs
 */
export interface RoutineTdPosition {
  id: string;
  bucket: RoutineTdBucket;
  slot?: number; // 1, 2, 3 for Weekly Liquidity TDs
  issuer: string;
  principalPlusInterest: number; // P+I amount
  maturityTPlus: number; // e.g. 1 for O/N, 5 for Weekly TD
  dueDate?: string; // Optional YYYY-MM-DD
  ratePct?: number;
}

export type WamChangeBucket =
  | "ON"
  | "WEEKLY"
  | "2W"
  | "1M"
  | "2M"
  | "3M"
  | "4M"
  | "5M"
  | "6M"
  | "9M"
  | "12M"
  | "BROKEN";

export interface WamBucketDef {
  bucket: WamChangeBucket;
  label: string;
  shortLabel: string;
  days: number;
}

export const WAM_BUCKET_DEFS: WamBucketDef[] = [
  { bucket: "ON", label: "O/N TD (×1天)", shortLabel: "O/N", days: 1 },
  { bucket: "WEEKLY", label: "Weekly TD (×7天)", shortLabel: "1W", days: 7 },
  { bucket: "2W", label: "2W TD (×14天)", shortLabel: "2W", days: 14 },
  { bucket: "1M", label: "1M TD (×30天)", shortLabel: "1M", days: 30 },
  { bucket: "2M", label: "2M TD (×60天)", shortLabel: "2M", days: 60 },
  { bucket: "3M", label: "3M TD (×90天)", shortLabel: "3M", days: 90 },
  { bucket: "4M", label: "4M TD (×120天)", shortLabel: "4M", days: 120 },
  { bucket: "5M", label: "5M TD (×150天)", shortLabel: "5M", days: 150 },
  { bucket: "6M", label: "6M TD (×180天)", shortLabel: "6M", days: 180 },
  { bucket: "9M", label: "9M TD (×270天)", shortLabel: "9M", days: 270 },
  { bucket: "12M", label: "12M TD (×360天)", shortLabel: "12M", days: 360 },
  { bucket: "BROKEN", label: "Broken Day (自定义)", shortLabel: "Broken", days: 45 },
];

export interface WamMarginalChangeItem {
  id: string;
  bucket: WamChangeBucket;
  issuer: string;
  changeAmount: number; // Positive (+) = upsize/add TD, Negative (-) = downsize/reduce TD
  customDays?: number; // Used when bucket === "BROKEN"
}

export interface WamMarginalItemResult {
  item: WamMarginalChangeItem;
  weightDays: number;
  pctOfNav: number;
  wamDeltaDays: number;
}

export interface WamMarginalSummary {
  items: WamMarginalItemResult[];
  onNetAmount: number;
  onWamDeltaDays: number;
  weeklyNetAmount: number;
  weeklyWamDeltaDays: number;
  termAndBrokenNetAmount: number;
  termAndBrokenWamDeltaDays: number;
  totalNetAmount: number;
  totalWamDeltaDays: number;
  baseWamDays: number;
  projectedWamDays: number;
  status: ComplianceStatus;
}

/**
 * One column in the 8-day horizon strip (Cols C–J of HGHKD / HGUSD).
 */
export interface HorizonDayInput {
  index: number; // 0..7 (Col C..J)
  date: string; // YYYY-MM-DD
  label: string; // "T+0", "T+1", "Holiday", "T+2", ...
  isHoliday: boolean;
  cashForInvestment: number; // Row 3 (Hardcoded / Pasted)
  // Pro Forma Proposed Cashflows (Rows 33-40):
  // Convention from HGHKD/HGUSD: Downsize / Uplift = (+), Upsize / Placement = (-)
  routineDailyTdFlow: number; // Row 33: Routine Daily TD Downsize (+)/Upsize (-)
  routineTnTdFlow: number; // Row 34: Routine TN TD Downsize (+)/Upsize (-)
  routineWeeklyTdFlow: number; // Row 35: Routine Weekly TD Downsize (+)/Upsize (-)
  additionalTd1Flow: number; // Row 36: 1. Additional TD/CD/CP Uplift (+)/Placement (-)
  additionalTd2Flow: number; // Row 37: 2. Additional TD/CD/CP Uplift (+)/Placement (-)
  ustFlow: number; // Row 38: UST Uplift (+)/Placement (-)
  testingFlow: number; // Row 40: Testing inflow (+)/outflow (-) (also adjusts denominator NAV+C40)
  maturingWithin1WkPct: number; // Row 59: Additional Phoenix securities maturity <= 1 week (% of NAV, e.g. 0.0 -> 0%)
}

export interface CounterpartyLimit {
  id: string;
  bankName: string; // Exact issuer code/name e.g. "CACIB", "ING", "OCBC", "HANG SENG", "Natixis"
  parentGroup: string;
  isSFI: boolean;
  creditRating: string;
  maxIssuerPct: number; // Default 10% per HGHKD/HGUSD "Max 10% Exposure per Issuer"
  existingNonRoutineExposure: number; // Existing CD/CP/Long TD exposure outside the routine ladder
  bankCapitalReserves: number; // Optional: Bank issued capital & reserves (for 10% cap check)
  approved: boolean;
}

export interface BankRateQuote {
  id: string;
  bankName: string;
  rates: Partial<Record<TenorCode, number>>; // Annualized %
}

export interface RegulatoryRules {
  // Exact thresholds from HGHKD & HGUSD sheets
  maxCustodianCashPct: number; // < 10.0% ("Cash Levels at HSBC Custodian (<10%)")
  amberCustodianCashPct: number; // 8.5% early warning
  minDailyLiquidityPct: number; // > 7.5% ("Daily Liquidity (>7.5%)")
  amberDailyLiquidityPct: number; // 9.5% early warning
  minWeeklyLiquidityPct: number; // > 15.0% ("Weekly Liquidity (>15%)")
  amberWeeklyLiquidityPct: number; // 17.5% early warning
  maxWamDays: number; // < 60 ("Phoenix WAM (<60)")
  amberWamDays: number; // 55 days
  maxWalDays: number; // <= 120
  amberWalDays: number; // 110 days
  maxSingleIssuerPct: number; // < 10.0% ("Max 10% Exposure per Issuer")
  maxGroupPct: number; // <= 20.0%
  maxBankCapitalPct: number; // <= 10.0% of bank's issued capital and reserves
  maxCpProgramPct: number; // <= 10.0% of CP program size
  maxGovtPublicPct: number; // <= 30.0% TNA per govt/public security
  amberUtilizationRatio: number; // 0.90
}

export interface OptimizerSettings {
  targetCustodianCashPct: number; // e.g. 5.0% ("Keep cash levels ~5%" from Abbrev & SD note!)
  useSafetyBuffers: boolean;
  wamBufferDays: number; // 2d
  dlaBufferPct: number; // +1.0% above 7.5%
  wlaBufferPct: number; // +1.5% above 15%
  issuerBufferPct: number; // 0.25% below 10%
  roundingStep: number; // e.g. 1_000_000 for USD, 10_000_000 for HKD
  minTicketSize: number;
  allowDownsizeRoutine: boolean;
}

export interface ProposedDeal {
  id: string;
  bankName: string;
  tenor: TenorCode;
  tenorDays: number;
  amount: number; // Positive = placement/upsize
  ratePct: number;
  valueDayIndex: number; // 0 = T+0, 1 = T+1, etc.
  maturityDate: string;
  proFormaBucket: "dailyTd" | "tnTd" | "weeklyTd" | "additional1" | "additional2";
  locked: boolean;
  isManual?: boolean;
}

export interface FundProfile {
  id: FundId;
  sheetName: "HGHKD" | "HGUSD";
  code: "H/GHKD" | "H/GUSD";
  name: string;
  currency: Currency;
  dayCountBasis: 360 | 365;
  baseDate: string; // C2 (e.g. "2026-12-29" or "2026-12-30")
  navTPlus1: number; // C13: NAV (T+1)
  phoenixWamDays: number; // C14: Phoenix WAM (<60)
  baselinePortfolioYieldPct: number; // Current portfolio yield before new placements
  custodianSweepRatePct: number; // Interest earned on HSBC custodian cash
  horizonDays: HorizonDayInput[]; // 8 columns C..J
  routineTds: RoutineTdPosition[]; // Cols L..O breakdown
  wamMarginalItems?: WamMarginalChangeItem[]; // Manual / synced O/N & Weekly TD WAM marginal simulator
  counterparties: CounterpartyLimit[];
  rateQuotes: BankRateQuote[];
  rules: RegulatoryRules;
  optimizerSettings: OptimizerSettings;
  proposedDeals: ProposedDeal[];
}

export type ComplianceStatus = "pass" | "warn" | "breach";

export interface HorizonDayComputed {
  index: number;
  date: string;
  label: string;
  isHoliday: boolean;
  // Section 1: Projections / Assumptions (Rows 3-11)
  cashForInvestment: number; // Row 3
  onTdToPlace: number; // Row 6
  tnTdToPlace: number; // Row 7
  weeklyTdToPlace: number; // Row 8
  baselineCash: number; // Row 9 = C3 - C6 - C7 - C8
  alreadyInTn: number; // Row 10
  alreadyInWeekly: number; // Row 11
  // Section 3: Routine Full Roll Scenario (Rows 26-28)
  baselineCashPct: number; // Row 26 (<10%)
  baselineDailyLiqPct: number; // Row 27 (>7.5%)
  baselineWeeklyLiqPct: number; // Row 28 (>15%)
  baselineCashStatus: ComplianceStatus;
  baselineDailyLiqStatus: ComplianceStatus;
  baselineWeeklyLiqStatus: ComplianceStatus;
  // Section 4: Pro Forma Projections (Rows 31-53)
  netDayFlow: number; // SUM(Row33:Row40)
  cumulativeFlow: number; // Row 41
  proFormaCash: number; // Row 42
  proFormaNav: number; // NAV + Row40
  proFormaCashPct: number; // Row 43
  dailyTdUpsize: number; // Row 46
  proFormaDailyTdTotal: number; // Row 47
  proFormaDailyTdPct: number; // Row 48
  weeklyTdUpsize: number; // Row 51
  proFormaWeeklyTdTotal: number; // Row 52
  proFormaWeeklyTdPct: number; // Row 53
  // Section 5: Pro Forma Scenario (Rows 56-60)
  proFormaDailyLiqPct: number; // Row 57 = Row43 + Row48
  proFormaWeeklyLiqPct: number; // Row 58 = Row43 + Row48 + Row53
  maturingWithin1WkPct: number; // Row 59
  estWeeklyLiqPct: number; // Row 60 = Row58 + Row59
  proFormaCashStatus: ComplianceStatus;
  proFormaDailyLiqStatus: ComplianceStatus;
  proFormaWeeklyLiqStatus: ComplianceStatus;
}

export interface IssuerExposureRow {
  bankName: string;
  parentGroup: string;
  isSFI: boolean;
  creditRating: string;
  approved: boolean;
  routineOnAmount: number;
  routineTnAmount: number;
  routineWeeklyAmount: number;
  routineLongAmount: number;
  existingNonRoutineAmount: number;
  proposedDealsAmount: number;
  preTradeTotalAmount: number;
  postTradeTotalAmount: number;
  preTradePct: number;
  postTradePct: number;
  capPct: number;
  capAmount: number;
  remainingRoomAmount: number;
  utilizationPct: number;
  status: ComplianceStatus;
}

export interface ComplianceRuleResult {
  key: string;
  label: string;
  category: "Custodian Cash" | "Liquidity" | "Duration" | "Concentration";
  preTradeValue: number;
  postTradeValue: number;
  limitValue: number;
  unit: "days" | "%";
  direction: "max" | "min";
  preStatus: ComplianceStatus;
  postStatus: ComplianceStatus;
  headroom: number;
  detail: string;
}

export interface HorizonComplianceSummary {
  days: HorizonDayComputed[];
  onTdTotalPI: number; // C15
  tnTdTotalPI: number; // C23
  weeklyTdTotalPI: number; // C16
  weeklySlots: Array<{ slot: number; issuer: string; amount: number; maturityTPlus: number; dueDate?: string }>;
  // Key horizon worst-case metrics (across T+0..T+6)
  baselinePeakCashPct: number;
  proFormaPeakCashPct: number;
  proFormaMinCashPct: number;
  baselineMinDailyLiqPct: number;
  proFormaMinDailyLiqPct: number;
  baselineMinWeeklyLiqPct: number;
  proFormaMinWeeklyLiqPct: number;
  // T+0 routine exposure ratios (Rows 62-63)
  onTdExposurePct: number; // Row 62
  weeklyTdExposurePct: number; // Row 63
  // Portfolio WAM & Yield impact
  preTradeWamDays: number;
  postTradeWamDays: number;
  preTradeYieldPct: number;
  postTradeYieldPct: number;
  incrementalYieldBps: number;
  totalProposedPlacement: number;
  // Excess cash needed to cure custodian cash > target/cap
  t0CashToDeployForCap: number;
  t0CashToDeployForTarget: number;
  // Issuer & rule arrays
  issuers: IssuerExposureRow[];
  rules: ComplianceRuleResult[];
  overallPreStatus: ComplianceStatus;
  overallPostStatus: ComplianceStatus;
  breachCount: number;
  warnCount: number;
}

export interface OptimizationResult {
  deals: ProposedDeal[];
  status: "optimal" | "feasible_with_warnings" | "infeasible";
  message: string;
  allocatedAmount: number;
  targetDeployAmount: number;
  incrementalYieldBps: number;
  postTradeYieldPct: number;
  preTradeYieldPct: number;
  bindingConstraints: string[];
}
