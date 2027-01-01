import { FundId, FundProfile, HorizonDayInput } from "@/types/mmf";
import { DEFAULT_MASTER_RULES } from "@/lib/horizonEngine";

function makeDays(cashValues: number[]): HorizonDayInput[] {
  const meta: Array<{ date: string; label: string; isHoliday: boolean }> = [
    { date: "2026-12-29", label: "T+0", isHoliday: false },
    { date: "2026-12-30", label: "T+1", isHoliday: false },
    { date: "2026-12-31", label: "Holiday", isHoliday: true },
    { date: "2027-01-03", label: "T+2", isHoliday: false },
    { date: "2027-01-04", label: "T+3", isHoliday: false },
    { date: "2027-01-05", label: "T+4", isHoliday: false },
    { date: "2027-01-06", label: "T+5", isHoliday: false },
    { date: "2027-01-07", label: "T+6", isHoliday: false },
  ];

  return meta.map((m, index) => ({
    index,
    date: m.date,
    label: m.label,
    isHoliday: m.isHoliday,
    cashForInvestment: cashValues[index] ?? 0,
    routineDailyTdFlow: 0,
    routineTnTdFlow: 0,
    routineWeeklyTdFlow: 0,
    additionalTd1Flow: 0,
    additionalTd2Flow: 0,
    ustFlow: 0,
    testingFlow: 0,
    maturingWithin1WkPct: 0,
  }));
}

/**
 * Anonymized synthetic demo datasets following the HGHKD & HGUSD Master Template structure.
 * Upload your live Master Template (.xlsm/.xlsx) locally in the browser to load actual fund data.
 */
export function createMasterTemplateFunds(): Record<FundId, FundProfile> {
  const hghkd: FundProfile = {
    id: "HGHKD",
    sheetName: "HGHKD",
    code: "H/GHKD",
    name: "H/GHKD Money Market Fund (Demo)",
    currency: "HKD",
    dayCountBasis: 365,
    baseDate: "2026-12-29",
    navTPlus1: 5_000_000_000, // Synthetic HK$5.00B demo NAV
    phoenixWamDays: 50.0,
    baselinePortfolioYieldPct: 3.80,
    custodianSweepRatePct: 2.80,
    horizonDays: makeDays([
      780_000_000, // T+0
      790_000_000, // T+1
      790_000_000, // Holiday
      785_000_000, // T+2
      785_000_000, // T+3
      810_000_000, // T+4 (Weekly TD roll day)
      810_000_000, // T+5
      860_000_000, // T+6
    ]),
    routineTds: [
      {
        id: "hkd-on-1",
        bucket: "ON",
        issuer: "Bank Alpha",
        principalPlusInterest: 360_000_000,
        maturityTPlus: 1,
        ratePct: 3.62,
      },
      {
        id: "hkd-wk-1",
        bucket: "WEEKLY",
        slot: 1,
        issuer: "Bank Beta",
        principalPlusInterest: 140_000_000,
        maturityTPlus: 5,
        dueDate: "2027-01-05",
        ratePct: 3.70,
      },
      {
        id: "hkd-wk-2",
        bucket: "WEEKLY",
        slot: 2,
        issuer: "Bank Gamma",
        principalPlusInterest: 240_000_000,
        maturityTPlus: 5,
        dueDate: "2027-01-05",
        ratePct: 3.74,
      },
    ],
    counterparties: [
      {
        id: "hkd-cp-1",
        bankName: "Bank Alpha",
        parentGroup: "Alpha Financial Group",
        isSFI: true,
        creditRating: "A+",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 0,
        bankCapitalReserves: 0,
        approved: true,
      },
      {
        id: "hkd-cp-2",
        bankName: "Bank Beta",
        parentGroup: "Beta Banking Group",
        isSFI: true,
        creditRating: "AA-",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 0,
        bankCapitalReserves: 0,
        approved: true,
      },
      {
        id: "hkd-cp-3",
        bankName: "Bank Gamma",
        parentGroup: "Gamma Holdings",
        isSFI: true,
        creditRating: "A+",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 0,
        bankCapitalReserves: 0,
        approved: true,
      },
      {
        id: "hkd-cp-4",
        bankName: "Bank Delta",
        parentGroup: "Delta Group",
        isSFI: true,
        creditRating: "AA-",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 0,
        bankCapitalReserves: 0,
        approved: true,
      },
      {
        id: "hkd-cp-5",
        bankName: "Bank Epsilon",
        parentGroup: "Epsilon Corp",
        isSFI: true,
        creditRating: "A",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 200_000_000,
        bankCapitalReserves: 0,
        approved: true,
      },
      {
        id: "hkd-cp-6",
        bankName: "Bank Zeta",
        parentGroup: "Zeta Financial",
        isSFI: true,
        creditRating: "A",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 150_000_000,
        bankCapitalReserves: 0,
        approved: true,
      },
    ],
    rateQuotes: [
      { id: "hkd-q-1", bankName: "Bank Alpha", rates: { "O/N": 3.62, "T/N": 3.60, "1W": 3.70, "2W": 3.75, "1M": 3.84, "2M": 3.90, "3M": 3.96 } },
      { id: "hkd-q-2", bankName: "Bank Beta", rates: { "O/N": 3.55, "T/N": 3.54, "1W": 3.66, "2W": 3.72, "1M": 3.82, "2M": 3.88, "3M": 3.94 } },
      { id: "hkd-q-3", bankName: "Bank Gamma", rates: { "O/N": 3.70, "T/N": 3.68, "1W": 3.76, "2W": 3.82, "1M": 3.92, "2M": 3.98, "3M": 4.04 } },
      { id: "hkd-q-4", bankName: "Bank Delta", rates: { "O/N": 3.58, "T/N": 3.56, "1W": 3.68, "2W": 3.74, "1M": 3.85, "2M": 3.92, "3M": 3.98 } },
      { id: "hkd-q-5", bankName: "Bank Epsilon", rates: { "O/N": 3.65, "1W": 3.78, "2W": 3.84, "1M": 3.95, "2M": 4.02, "3M": 4.08 } },
      { id: "hkd-q-6", bankName: "Bank Zeta", rates: { "O/N": 3.68, "1W": 3.80, "2W": 3.86, "1M": 3.96, "2M": 4.04, "3M": 4.10 } },
    ],
    rules: { ...DEFAULT_MASTER_RULES },
    optimizerSettings: {
      targetCustodianCashPct: 5.0,
      useSafetyBuffers: true,
      wamBufferDays: 2,
      dlaBufferPct: 0.75,
      wlaBufferPct: 1.0,
      issuerBufferPct: 0.25,
      roundingStep: 10_000_000,
      minTicketSize: 20_000_000,
      allowDownsizeRoutine: false,
    },
    proposedDeals: [],
  };

  const hgusd: FundProfile = {
    id: "HGUSD",
    sheetName: "HGUSD",
    code: "H/GUSD",
    name: "H/GUSD Money Market Fund (Demo)",
    currency: "USD",
    dayCountBasis: 360,
    baseDate: "2026-12-29",
    navTPlus1: 500_000_000, // Synthetic US$500.00M demo NAV
    phoenixWamDays: 52.0,
    baselinePortfolioYieldPct: 4.55,
    custodianSweepRatePct: 3.90,
    horizonDays: makeDays([
      89_000_000, // T+0 -> 10.60% cash (intentional demo breach >10% for optimizer showcase)
      87_500_000, // T+1 -> 10.30% cash
      87_500_000, // Holiday -> 10.30% cash
      86_000_000, // T+2
      86_000_000, // T+3
      108_000_000, // T+4 (Weekly TD rolls)
      108_000_000, // T+5
      120_000_000, // T+6
    ]),
    routineTds: [
      {
        id: "usd-on-1",
        bucket: "ON",
        issuer: "Bank Gamma",
        principalPlusInterest: 32_000_000,
        maturityTPlus: 1,
        ratePct: 4.40,
      },
      {
        id: "usd-on-2",
        bucket: "ON",
        issuer: "Bank Delta",
        principalPlusInterest: 4_000_000,
        maturityTPlus: 1,
        ratePct: 4.35,
      },
      {
        id: "usd-wk-1",
        bucket: "WEEKLY",
        slot: 1,
        issuer: "Bank Delta",
        principalPlusInterest: 44_000_000,
        maturityTPlus: 5,
        dueDate: "2027-01-05",
        ratePct: 4.46,
      },
    ],
    counterparties: [
      {
        id: "usd-cp-1",
        bankName: "Bank Alpha",
        parentGroup: "Alpha Financial Group",
        isSFI: true,
        creditRating: "A+",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 0,
        bankCapitalReserves: 0,
        approved: true,
      },
      {
        id: "usd-cp-2",
        bankName: "Bank Beta",
        parentGroup: "Beta Banking Group",
        isSFI: true,
        creditRating: "AA-",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 0,
        bankCapitalReserves: 0,
        approved: true,
      },
      {
        id: "usd-cp-3",
        bankName: "Bank Gamma",
        parentGroup: "Gamma Holdings",
        isSFI: true,
        creditRating: "A+",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 0,
        bankCapitalReserves: 0,
        approved: true,
      },
      {
        id: "usd-cp-4",
        bankName: "Bank Delta",
        parentGroup: "Delta Group",
        isSFI: true,
        creditRating: "AA-",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 0,
        bankCapitalReserves: 0,
        approved: true,
      },
      {
        id: "usd-cp-5",
        bankName: "Bank Epsilon",
        parentGroup: "Epsilon Corp",
        isSFI: true,
        creditRating: "A",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 10_000_000,
        bankCapitalReserves: 0,
        approved: true,
      },
      {
        id: "usd-cp-6",
        bankName: "Bank Zeta",
        parentGroup: "Zeta Financial",
        isSFI: true,
        creditRating: "A",
        maxIssuerPct: 10,
        existingNonRoutineExposure: 0,
        bankCapitalReserves: 0,
        approved: true,
      },
    ],
    rateQuotes: [
      { id: "usd-q-1", bankName: "Bank Alpha", rates: { "O/N": 4.38, "T/N": 4.36, "1W": 4.48, "2W": 4.54, "1M": 4.64, "2M": 4.70, "3M": 4.77 } },
      { id: "usd-q-2", bankName: "Bank Beta", rates: { "O/N": 4.35, "T/N": 4.34, "1W": 4.45, "2W": 4.51, "1M": 4.61, "2M": 4.68, "3M": 4.74 } },
      { id: "usd-q-3", bankName: "Bank Gamma", rates: { "O/N": 4.42, "T/N": 4.40, "1W": 4.50, "2W": 4.56, "1M": 4.66, "2M": 4.72, "3M": 4.79 } },
      { id: "usd-q-4", bankName: "Bank Delta", rates: { "O/N": 4.36, "T/N": 4.35, "1W": 4.46, "2W": 4.52, "1M": 4.62, "2M": 4.68, "3M": 4.75 } },
      { id: "usd-q-5", bankName: "Bank Epsilon", rates: { "O/N": 4.45, "1W": 4.56, "2W": 4.63, "1M": 4.74, "2M": 4.82, "3M": 4.88 } },
      { id: "usd-q-6", bankName: "Bank Zeta", rates: { "O/N": 4.41, "1W": 4.53, "2W": 4.59, "1M": 4.70, "2M": 4.77, "3M": 4.84 } },
    ],
    rules: { ...DEFAULT_MASTER_RULES },
    optimizerSettings: {
      targetCustodianCashPct: 5.0,
      useSafetyBuffers: true,
      wamBufferDays: 2,
      dlaBufferPct: 0.75,
      wlaBufferPct: 1.0,
      issuerBufferPct: 0.25,
      roundingStep: 1_000_000,
      minTicketSize: 2_000_000,
      allowDownsizeRoutine: false,
    },
    proposedDeals: [],
  };

  return {
    HGHKD: hghkd,
    HGUSD: hgusd,
  };
}
