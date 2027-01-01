import {
  ComplianceRuleResult,
  ComplianceStatus,
  CounterpartyLimit,
  FundProfile,
  HorizonComplianceSummary,
  HorizonDayComputed,
  IssuerExposureRow,
  ProposedDeal,
  RegulatoryRules,
  WAM_BUCKET_DEFS,
  WamChangeBucket,
  WamMarginalChangeItem,
  WamMarginalSummary,
} from "@/types/mmf";

export const DEFAULT_MASTER_RULES: RegulatoryRules = {
  maxCustodianCashPct: 10.0,
  amberCustodianCashPct: 8.5,
  minDailyLiquidityPct: 7.5,
  amberDailyLiquidityPct: 9.5,
  minWeeklyLiquidityPct: 15.0,
  amberWeeklyLiquidityPct: 17.5,
  maxWamDays: 60,
  amberWamDays: 55,
  maxWalDays: 120,
  amberWalDays: 110,
  maxSingleIssuerPct: 10.0,
  maxGroupPct: 20.0,
  maxBankCapitalPct: 10.0,
  maxCpProgramPct: 10.0,
  maxGovtPublicPct: 30.0,
  amberUtilizationRatio: 0.9,
};

export function addCalendarDays(baseDate: string, days: number): string {
  const [y, m, d] = baseDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function evalCashPctStatus(pct: number, rules: RegulatoryRules): ComplianceStatus {
  if (pct < -1e-4) return "breach"; // Overdraft
  if (pct >= rules.maxCustodianCashPct - 1e-4) return "breach"; // Must be < 10%
  if (pct >= rules.amberCustodianCashPct) return "warn";
  return "pass";
}

function evalMinLiqStatus(pct: number, hardMin: number, amberMin: number): ComplianceStatus {
  if (pct <= hardMin + 1e-4) return "breach"; // Must be > 7.5% or > 15%
  if (pct < amberMin) return "warn";
  return "pass";
}

function evalMaxRuleStatus(val: number, hardMax: number, amberMax: number): ComplianceStatus {
  if (val >= hardMax - 1e-4) return "breach"; // Strictly < 60d or < 10%
  if (val >= amberMax) return "warn";
  return "pass";
}

/**
 * Computes the exact HGHKD / HGUSD multi-day horizon projection (Rows 1-63),
 * Routine Full Roll Scenario, Pro Forma Projections, and Issuer Exposure crosschecks.
 */
export function evaluateHorizonAndCompliance(
  fund: FundProfile,
  dealsOverride?: ProposedDeal[]
): HorizonComplianceSummary {
  const { navTPlus1: nav, routineTds, horizonDays, counterparties, rules } = fund;
  const activeDeals = (dealsOverride ?? fund.proposedDeals).filter((d) => d.amount > 0);

  // Sum Routine TD Ladder (Cols L-O, Rows 13-24)
  const onTdTotalPI = routineTds
    .filter((t) => t.bucket === "ON")
    .reduce((s, t) => s + t.principalPlusInterest, 0);

  const tnTdTotalPI = routineTds
    .filter((t) => t.bucket === "TN")
    .reduce((s, t) => s + t.principalPlusInterest, 0);

  const weeklyList = routineTds.filter((t) => t.bucket === "WEEKLY");
  const weeklySlots = [1, 2, 3].map((slotNum) => {
    const found = weeklyList.find((w) => w.slot === slotNum) ?? weeklyList[slotNum - 1];
    return {
      slot: slotNum,
      issuer: found?.issuer ?? "",
      amount: found?.principalPlusInterest ?? 0,
      maturityTPlus: found?.maturityTPlus ?? 0,
      dueDate: found?.dueDate,
    };
  });
  // Avoid double counting if slot isn't explicitly numbered
  const weeklyTdTotalPI = weeklyList.reduce((s, t) => s + t.principalPlusInterest, 0);

  // Compute all 8 days (Cols C..J) matching exact Excel formulas
  const computedDays: HorizonDayComputed[] = [];
  let runningCumFlow = 0;
  let prevProFormaDailyTd = onTdTotalPI + tnTdTotalPI;
  let prevProFormaWeeklyTd = weeklyTdTotalPI;

  for (let k = 0; k < horizonDays.length; k++) {
    const day = horizonDays[k];

    // Row 6: O/N TD = $C$15 across all columns
    const onTdToPlace = onTdTotalPI;
    // Row 7: T/N TD = 0 on T+0 (k=0), $C$23 on k>=1
    const tnTdToPlace = k === 0 ? 0 : tnTdTotalPI;
    // Row 10: Already in T/N = $C$23 on T+0 (k=0), 0 on k>=1
    const alreadyInTn = k === 0 ? tnTdTotalPI : 0;

    // Row 8 & Row 11: Weekly TD roll schedule based on maturityTPlus <= k
    let weeklyTdToPlace = 0;
    let alreadyInWeekly = 0;
    for (const w of weeklyList) {
      if (w.principalPlusInterest <= 0) continue;
      if (w.maturityTPlus <= k) {
        weeklyTdToPlace += w.principalPlusInterest;
      } else {
        alreadyInWeekly += w.principalPlusInterest;
      }
    }

    // Row 9: Baseline Cash = C3 - C6 - C7 - C8
    const baselineCash = day.cashForInvestment - onTdToPlace - tnTdToPlace - weeklyTdToPlace;

    // Section 3: Routine Full Roll Scenario (Rows 26-28)
    const baselineCashPct = nav > 0 ? (baselineCash / nav) * 100 : 0;
    const baselineDailyLiqPct =
      nav > 0
        ? ((baselineCash + onTdToPlace + (k === 0 ? alreadyInTn : tnTdToPlace)) / nav) * 100
        : 0;
    const baselineWeeklyLiqPct =
      nav > 0
        ? ((onTdToPlace +
            weeklyTdToPlace +
            baselineCash +
            alreadyInWeekly +
            (k === 0 ? alreadyInTn : tnTdToPlace)) /
            nav) *
          100
        : 0;

    // Section 4: Pro Forma Projections (Rows 31-53)
    const netDayFlow =
      day.routineDailyTdFlow +
      day.routineTnTdFlow +
      day.routineWeeklyTdFlow +
      day.additionalTd1Flow +
      day.additionalTd2Flow +
      day.ustFlow +
      day.testingFlow;

    runningCumFlow = k === 0 ? netDayFlow : runningCumFlow + netDayFlow;

    // Row 42: Cash at custodian = Original cash (Row 9) + Cumulative Flow (Row 41)
    const proFormaCash = baselineCash + runningCumFlow;
    // Denominator in Excel Rows 43, 48, 53: ($C$13 + C40)
    const proFormaNav = Math.max(1, nav + day.testingFlow);
    const proFormaCashPct = (proFormaCash / proFormaNav) * 100;

    // Row 46: Daily TD Upsize = -C33 (for k=0), -(D33 + D34) (for k>=1)
    const dailyTdUpsize =
      k === 0 ? -day.routineDailyTdFlow : -(day.routineDailyTdFlow + day.routineTnTdFlow);
    const proFormaDailyTdTotal =
      k === 0 ? onTdTotalPI + tnTdTotalPI + dailyTdUpsize : prevProFormaDailyTd + dailyTdUpsize;
    prevProFormaDailyTd = proFormaDailyTdTotal;
    const proFormaDailyTdPct = (proFormaDailyTdTotal / proFormaNav) * 100;

    // Row 51: Weekly TD Upsize = -C35
    const weeklyTdUpsize = -day.routineWeeklyTdFlow;
    const proFormaWeeklyTdTotal =
      k === 0 ? weeklyTdTotalPI + weeklyTdUpsize : prevProFormaWeeklyTd + weeklyTdUpsize;
    prevProFormaWeeklyTd = proFormaWeeklyTdTotal;
    const proFormaWeeklyTdPct = (proFormaWeeklyTdTotal / proFormaNav) * 100;

    // Section 5: Pro Forma Scenario (Rows 56-60)
    const proFormaDailyLiqPct = proFormaCashPct + proFormaDailyTdPct;
    const proFormaWeeklyLiqPct = proFormaCashPct + proFormaDailyTdPct + proFormaWeeklyTdPct;
    const estWeeklyLiqPct = proFormaWeeklyLiqPct + day.maturingWithin1WkPct;

    computedDays.push({
      index: k,
      date: day.date,
      label: day.label,
      isHoliday: day.isHoliday,
      cashForInvestment: day.cashForInvestment,
      onTdToPlace,
      tnTdToPlace,
      weeklyTdToPlace,
      baselineCash,
      alreadyInTn,
      alreadyInWeekly,
      baselineCashPct,
      baselineDailyLiqPct,
      baselineWeeklyLiqPct,
      baselineCashStatus: evalCashPctStatus(baselineCashPct, rules),
      baselineDailyLiqStatus: evalMinLiqStatus(
        baselineDailyLiqPct,
        rules.minDailyLiquidityPct,
        rules.amberDailyLiquidityPct
      ),
      baselineWeeklyLiqStatus: evalMinLiqStatus(
        baselineWeeklyLiqPct,
        rules.minWeeklyLiquidityPct,
        rules.amberWeeklyLiquidityPct
      ),
      netDayFlow,
      cumulativeFlow: runningCumFlow,
      proFormaCash,
      proFormaNav,
      proFormaCashPct,
      dailyTdUpsize,
      proFormaDailyTdTotal,
      proFormaDailyTdPct,
      weeklyTdUpsize,
      proFormaWeeklyTdTotal,
      proFormaWeeklyTdPct,
      proFormaDailyLiqPct,
      proFormaWeeklyLiqPct,
      maturingWithin1WkPct: day.maturingWithin1WkPct,
      estWeeklyLiqPct,
      proFormaCashStatus: evalCashPctStatus(proFormaCashPct, rules),
      proFormaDailyLiqStatus: evalMinLiqStatus(
        proFormaDailyLiqPct,
        rules.minDailyLiquidityPct,
        rules.amberDailyLiquidityPct
      ),
      proFormaWeeklyLiqStatus: evalMinLiqStatus(
        estWeeklyLiqPct,
        rules.minWeeklyLiquidityPct,
        rules.amberWeeklyLiquidityPct
      ),
    });
  }

  // Horizon worst-case summaries across all 8 days
  const baselinePeakCashPct = Math.max(...computedDays.map((d) => d.baselineCashPct), 0);
  const proFormaPeakCashPct = Math.max(...computedDays.map((d) => d.proFormaCashPct), 0);
  const proFormaMinCashPct = Math.min(...computedDays.map((d) => d.proFormaCashPct), 0);

  const baselineMinDailyLiqPct = Math.min(...computedDays.map((d) => d.baselineDailyLiqPct), 100);
  const proFormaMinDailyLiqPct = Math.min(...computedDays.map((d) => d.proFormaDailyLiqPct), 100);

  const baselineMinWeeklyLiqPct = Math.min(...computedDays.map((d) => d.baselineWeeklyLiqPct), 100);
  const proFormaMinWeeklyLiqPct = Math.min(...computedDays.map((d) => d.estWeeklyLiqPct), 100);

  // Rows 62-63: T+0 O/N TD % & Weekly TD % Exposure (<10%)
  const t0 = horizonDays[0];
  const onTdExposurePct = nav > 0 ? ((onTdTotalPI - (t0?.routineDailyTdFlow ?? 0)) / nav) * 100 : 0;
  const weeklyTdExposurePct =
    nav > 0 ? ((weeklyTdTotalPI - (t0?.routineWeeklyTdFlow ?? 0)) / nav) * 100 : 0;

  // Compute how much T+0 cash needs to be deployed so peak custodian cash <= cap or target
  // Look at baselineCash across days: max(baselineCash[k] - capAmount) and max(baselineCash[k] - targetAmount),
  // capped by min(baselineCash[k]) so we don't overdraft later days like T+4 when Weekly TD rolls!
  const minBaselineCashAcrossHorizon = Math.min(...computedDays.map((d) => d.baselineCash));
  const maxBaselineCashAcrossHorizon = Math.max(...computedDays.map((d) => d.baselineCash));
  const capCashAmount = (rules.maxCustodianCashPct / 100) * nav;
  const targetCashAmount = (fund.optimizerSettings.targetCustodianCashPct / 100) * nav;

  const t0CashToDeployForCap = Math.max(0, maxBaselineCashAcrossHorizon - capCashAmount);
  // Safe deployable amount without causing negative cash on the tightest future day (e.g. T+4)
  const safeMaxAdditionalDeploy = Math.max(0, minBaselineCashAcrossHorizon);
  const desiredTargetDeploy = Math.max(0, (computedDays[0]?.baselineCash ?? 0) - targetCashAmount);
  const t0CashToDeployForTarget = Math.min(desiredTargetDeploy, safeMaxAdditionalDeploy);

  // Build Issuer Exposure table (SUMIFS across O/N, T/N, Weekly, Long-dated, Non-routine + Proposed Deals)
  const cpMap = new Map<string, CounterpartyLimit>();
  const allIssuers = new Map<string, string>();
  for (const cp of counterparties) {
    const key = cp.bankName.trim().toLowerCase();
    cpMap.set(key, cp);
    allIssuers.set(key, cp.bankName);
  }
  for (const td of routineTds) {
    if (!td.issuer.trim()) continue;
    const key = td.issuer.trim().toLowerCase();
    if (!allIssuers.has(key)) allIssuers.set(key, td.issuer.trim());
  }
  for (const deal of activeDeals) {
    const key = deal.bankName.trim().toLowerCase();
    if (!allIssuers.has(key)) allIssuers.set(key, deal.bankName.trim());
  }

  const issuers: IssuerExposureRow[] = [];
  let maxPreIssuerPct = 0;
  let maxPostIssuerPct = 0;
  let peakIssuerName = "";
  let peakIssuerCapPct = rules.maxSingleIssuerPct;
  let issuerBreach = 0;
  let issuerWarn = 0;

  for (const [key, displayName] of allIssuers.entries()) {
    const cp = cpMap.get(key);
    const matchingTds = routineTds.filter((t) => t.issuer.trim().toLowerCase() === key);
    const routineOnAmount = matchingTds
      .filter((t) => t.bucket === "ON")
      .reduce((s, t) => s + t.principalPlusInterest, 0);
    const routineTnAmount = matchingTds
      .filter((t) => t.bucket === "TN")
      .reduce((s, t) => s + t.principalPlusInterest, 0);
    const routineWeeklyAmount = matchingTds
      .filter((t) => t.bucket === "WEEKLY")
      .reduce((s, t) => s + t.principalPlusInterest, 0);
    const routineLongAmount = matchingTds
      .filter((t) => t.bucket === "LONG_DATED")
      .reduce((s, t) => s + t.principalPlusInterest, 0);
    const existingNonRoutineAmount = cp?.existingNonRoutineExposure ?? 0;

    const proposedDealsAmount = activeDeals
      .filter((d) => d.bankName.trim().toLowerCase() === key)
      .reduce((s, d) => s + d.amount, 0);

    const preTradeTotalAmount =
      routineOnAmount +
      routineTnAmount +
      routineWeeklyAmount +
      routineLongAmount +
      existingNonRoutineAmount;
    const postTradeTotalAmount = preTradeTotalAmount + proposedDealsAmount;

    const preTradePct = nav > 0 ? (preTradeTotalAmount / nav) * 100 : 0;
    const postTradePct = nav > 0 ? (postTradeTotalAmount / nav) * 100 : 0;

    const capPct =
      cp && cp.approved
        ? Math.min(rules.maxSingleIssuerPct, cp.maxIssuerPct > 0 ? cp.maxIssuerPct : rules.maxSingleIssuerPct)
        : cp && !cp.approved
          ? 0
          : rules.maxSingleIssuerPct;

    let capAmount = (capPct / 100) * nav;
    // Also check "max 10% of the bank's issued capital and reserves" if provided
    if (cp && cp.bankCapitalReserves > 0) {
      capAmount = Math.min(capAmount, (rules.maxBankCapitalPct / 100) * cp.bankCapitalReserves);
    }

    const effectiveCapPct = nav > 0 ? (capAmount / nav) * 100 : capPct;
    const remainingRoomAmount = capAmount - postTradeTotalAmount;
    const utilizationPct = capAmount > 0 ? (postTradeTotalAmount / capAmount) * 100 : postTradeTotalAmount > 0 ? 999 : 0;

    let status: ComplianceStatus = "pass";
    if (postTradeTotalAmount > capAmount + 1) {
      status = "breach";
      issuerBreach++;
    } else if (capAmount > 0 && postTradeTotalAmount >= capAmount * rules.amberUtilizationRatio) {
      status = "warn";
      issuerWarn++;
    }

    if (preTradePct > maxPreIssuerPct) maxPreIssuerPct = preTradePct;
    if (postTradePct > maxPostIssuerPct) {
      maxPostIssuerPct = postTradePct;
      peakIssuerName = displayName;
      peakIssuerCapPct = effectiveCapPct;
    }

    issuers.push({
      bankName: displayName,
      parentGroup: cp?.parentGroup ?? displayName,
      isSFI: cp?.isSFI ?? true,
      creditRating: cp?.creditRating ?? "A",
      approved: cp?.approved ?? true,
      routineOnAmount,
      routineTnAmount,
      routineWeeklyAmount,
      routineLongAmount,
      existingNonRoutineAmount,
      proposedDealsAmount,
      preTradeTotalAmount,
      postTradeTotalAmount,
      preTradePct,
      postTradePct,
      capPct: effectiveCapPct,
      capAmount,
      remainingRoomAmount,
      utilizationPct,
      status,
    });
  }

  issuers.sort((a, b) => b.postTradeTotalAmount - a.postTradeTotalAmount || a.bankName.localeCompare(b.bankName));

  // WAM & Portfolio Yield delta from Proposed Deals
  const totalProposedPlacement = activeDeals.reduce((s, d) => s + d.amount, 0);
  const preTradeWamDays = fund.phoenixWamDays;
  // Moving cash (0-day maturity, sweep rate) into proposed placements (tenorDays, ratePct)
  const wamDelta =
    nav > 0 ? activeDeals.reduce((s, d) => s + (d.amount * d.tenorDays) / nav, 0) : 0;
  const postTradeWamDays = preTradeWamDays + wamDelta;

  const preTradeYieldPct = fund.baselinePortfolioYieldPct;
  const yieldDeltaPct =
    nav > 0
      ? activeDeals.reduce(
          (s, d) => s + (d.amount * (d.ratePct - fund.custodianSweepRatePct)) / nav,
          0
        )
      : 0;
  const postTradeYieldPct = preTradeYieldPct + yieldDeltaPct;
  const incrementalYieldBps = yieldDeltaPct * 100;

  // Build unified Pre-Trade vs Post-Trade Regulatory Rule Table
  const worstCashDay = computedDays.reduce(
    (worst, d) => (d.proFormaCashPct > worst.proFormaCashPct ? d : worst),
    computedDays[0]
  );
  const minCashDay = computedDays.reduce(
    (min, d) => (d.proFormaCashPct < min.proFormaCashPct ? d : min),
    computedDays[0]
  );
  const minDailyDay = computedDays.reduce(
    (min, d) => (d.proFormaDailyLiqPct < min.proFormaDailyLiqPct ? d : min),
    computedDays[0]
  );
  const minWeeklyDay = computedDays.reduce(
    (min, d) => (d.estWeeklyLiqPct < min.estWeeklyLiqPct ? d : min),
    computedDays[0]
  );

  const postCashStatus: ComplianceStatus =
    proFormaMinCashPct < -1e-4
      ? "breach"
      : evalCashPctStatus(proFormaPeakCashPct, rules);

  const ruleList: ComplianceRuleResult[] = [
    {
      key: "custodian_cash_max",
      label: "HSBC Custodian Cash Peak (< 10%)",
      category: "Custodian Cash",
      preTradeValue: baselinePeakCashPct,
      postTradeValue: proFormaPeakCashPct,
      limitValue: rules.maxCustodianCashPct,
      unit: "%",
      direction: "max",
      preStatus: evalCashPctStatus(baselinePeakCashPct, rules),
      postStatus: postCashStatus,
      headroom: rules.maxCustodianCashPct - proFormaPeakCashPct,
      detail:
        proFormaMinCashPct < -1e-4
          ? `Overdraft on ${minCashDay?.label} (${proFormaMinCashPct.toFixed(2)}%)`
          : `Peak on ${worstCashDay?.label} (${worstCashDay?.date}) • Min: ${proFormaMinCashPct.toFixed(2)}%`,
    },
    {
      key: "daily_liquidity",
      label: "Daily Liquidity Min across T+0..T+6 (> 7.5%)",
      category: "Liquidity",
      preTradeValue: baselineMinDailyLiqPct,
      postTradeValue: proFormaMinDailyLiqPct,
      limitValue: rules.minDailyLiquidityPct,
      unit: "%",
      direction: "min",
      preStatus: evalMinLiqStatus(
        baselineMinDailyLiqPct,
        rules.minDailyLiquidityPct,
        rules.amberDailyLiquidityPct
      ),
      postStatus: evalMinLiqStatus(
        proFormaMinDailyLiqPct,
        rules.minDailyLiquidityPct,
        rules.amberDailyLiquidityPct
      ),
      headroom: proFormaMinDailyLiqPct - rules.minDailyLiquidityPct,
      detail: `Tightest on ${minDailyDay?.label} (${minDailyDay?.date}) • Cash + O/N + T/N TD`,
    },
    {
      key: "weekly_liquidity",
      label: "Est. Weekly Liquidity Min across T+0..T+6 (> 15%)",
      category: "Liquidity",
      preTradeValue: baselineMinWeeklyLiqPct,
      postTradeValue: proFormaMinWeeklyLiqPct,
      limitValue: rules.minWeeklyLiquidityPct,
      unit: "%",
      direction: "min",
      preStatus: evalMinLiqStatus(
        baselineMinWeeklyLiqPct,
        rules.minWeeklyLiquidityPct,
        rules.amberWeeklyLiquidityPct
      ),
      postStatus: evalMinLiqStatus(
        proFormaMinWeeklyLiqPct,
        rules.minWeeklyLiquidityPct,
        rules.amberWeeklyLiquidityPct
      ),
      headroom: proFormaMinWeeklyLiqPct - rules.minWeeklyLiquidityPct,
      detail: `Tightest on ${minWeeklyDay?.label} (${minWeeklyDay?.date}) • Daily + Weekly TDs + <=1W Mats`,
    },
    {
      key: "phoenix_wam",
      label: "Phoenix Portfolio WAM (< 60 days)",
      category: "Duration",
      preTradeValue: preTradeWamDays,
      postTradeValue: postTradeWamDays,
      limitValue: rules.maxWamDays,
      unit: "days",
      direction: "max",
      preStatus: evalMaxRuleStatus(preTradeWamDays, rules.maxWamDays, rules.amberWamDays),
      postStatus: evalMaxRuleStatus(postTradeWamDays, rules.maxWamDays, rules.amberWamDays),
      headroom: rules.maxWamDays - postTradeWamDays,
      detail: `SFC Ch. 8.2(f): Max < ${rules.maxWamDays}d (Amber >= ${rules.amberWamDays}d)`,
    },
    {
      key: "single_issuer",
      label: "Max Single Issuer Exposure (< 10%)",
      category: "Concentration",
      preTradeValue: maxPreIssuerPct,
      postTradeValue: maxPostIssuerPct,
      limitValue: peakIssuerCapPct,
      unit: "%",
      direction: "max",
      preStatus: evalMaxRuleStatus(
        maxPreIssuerPct,
        rules.maxSingleIssuerPct,
        rules.maxSingleIssuerPct * rules.amberUtilizationRatio
      ),
      postStatus: issuerBreach > 0 ? "breach" : issuerWarn > 0 ? "warn" : "pass",
      headroom: peakIssuerCapPct - maxPostIssuerPct,
      detail: peakIssuerName
        ? `Peak: ${peakIssuerName} (${maxPostIssuerPct.toFixed(2)}% / ${peakIssuerCapPct.toFixed(1)}% cap)`
        : `Max ${rules.maxSingleIssuerPct}% per issuer`,
    },
  ];

  const preBreach = ruleList.filter((r) => r.preStatus === "breach").length;
  const preWarn = ruleList.filter((r) => r.preStatus === "warn").length;
  const overallPreStatus: ComplianceStatus =
    preBreach > 0 ? "breach" : preWarn > 0 ? "warn" : "pass";

  const breachCount = ruleList.filter((r) => r.postStatus === "breach").length;
  const warnCount = ruleList.filter((r) => r.postStatus === "warn").length;
  const overallPostStatus: ComplianceStatus =
    breachCount > 0 ? "breach" : warnCount > 0 ? "warn" : "pass";

  return {
    days: computedDays,
    onTdTotalPI,
    tnTdTotalPI,
    weeklyTdTotalPI,
    weeklySlots,
    baselinePeakCashPct,
    proFormaPeakCashPct,
    proFormaMinCashPct,
    baselineMinDailyLiqPct,
    proFormaMinDailyLiqPct,
    baselineMinWeeklyLiqPct,
    proFormaMinWeeklyLiqPct,
    onTdExposurePct,
    weeklyTdExposurePct,
    preTradeWamDays,
    postTradeWamDays,
    preTradeYieldPct,
    postTradeYieldPct,
    incrementalYieldBps,
    totalProposedPlacement,
    t0CashToDeployForCap,
    t0CashToDeployForTarget,
    issuers,
    rules: ruleList,
    overallPreStatus,
    overallPostStatus,
    breachCount,
    warnCount,
  };
}

/**
 * Projects a list of ProposedDeals back into the T+0..T+6 Pro Forma cashflow rows
 * (preserving any user-entered Testing Inflow/Outflow stress shock and UST flows).
 */
export function syncDealsToHorizonFlows(
  fund: FundProfile,
  deals: ProposedDeal[]
): FundProfile {
  const nextHorizon = fund.horizonDays.map((day, idx) => {
    const dayDeals = deals.filter((d) => d.valueDayIndex === idx && d.amount > 0);
    // Convention in HGHKD / HGUSD: Placement / Upsize is NEGATIVE (-)
    const routineDailyTdFlow = -dayDeals
      .filter((d) => d.proFormaBucket === "dailyTd")
      .reduce((s, d) => s + d.amount, 0);
    const routineTnTdFlow = -dayDeals
      .filter((d) => d.proFormaBucket === "tnTd")
      .reduce((s, d) => s + d.amount, 0);
    const routineWeeklyTdFlow = -dayDeals
      .filter((d) => d.proFormaBucket === "weeklyTd")
      .reduce((s, d) => s + d.amount, 0);
    const additionalTd1Flow = -dayDeals
      .filter((d) => d.proFormaBucket === "additional1")
      .reduce((s, d) => s + d.amount, 0);
    const additionalTd2Flow = -dayDeals
      .filter((d) => d.proFormaBucket === "additional2")
      .reduce((s, d) => s + d.amount, 0);

    return {
      ...day,
      routineDailyTdFlow,
      routineTnTdFlow,
      routineWeeklyTdFlow,
      additionalTd1Flow,
      additionalTd2Flow,
    };
  });

  return {
    ...fund,
    horizonDays: nextHorizon,
    proposedDeals: deals,
  };
}

export function getWamBucketWeightDays(bucket: WamChangeBucket, customDays?: number): number {
  if (bucket === "BROKEN") {
    return Math.max(0, Number(customDays) || 0);
  }
  const def = WAM_BUCKET_DEFS.find((d) => d.bucket === bucket);
  return def ? def.days : 1;
}

/**
 * Calculates total WAM marginal impact across all fixed tenors (O/N, Weekly, 2W, 1M..12M)
 * and custom Broken Day TDs:
 * - Each TD change: (changeAmount / NAV) * weightDays
 * - Total WAM marginal change = net sum of all fixed + Broken Day marginal changes.
 */
export function calculateWamMarginalImpact(
  items: WamMarginalChangeItem[],
  nav: number,
  baseWamDays: number,
  rules: RegulatoryRules
): WamMarginalSummary {
  const safeNav = nav > 0 ? nav : 0;

  let onNetAmount = 0;
  let onWamDeltaDays = 0;
  let weeklyNetAmount = 0;
  let weeklyWamDeltaDays = 0;
  let termAndBrokenNetAmount = 0;
  let termAndBrokenWamDeltaDays = 0;

  const computedItems = items.map((item) => {
    const weightDays = getWamBucketWeightDays(item.bucket, item.customDays);
    const pctOfNav = safeNav > 0 ? (item.changeAmount / safeNav) * 100 : 0;
    const wamDeltaDays = safeNav > 0 ? (item.changeAmount / safeNav) * weightDays : 0;

    if (item.bucket === "ON") {
      onNetAmount += item.changeAmount;
      onWamDeltaDays += wamDeltaDays;
    } else if (item.bucket === "WEEKLY") {
      weeklyNetAmount += item.changeAmount;
      weeklyWamDeltaDays += wamDeltaDays;
    } else {
      termAndBrokenNetAmount += item.changeAmount;
      termAndBrokenWamDeltaDays += wamDeltaDays;
    }

    return {
      item,
      weightDays,
      pctOfNav,
      wamDeltaDays,
    };
  });

  const totalNetAmount = onNetAmount + weeklyNetAmount + termAndBrokenNetAmount;
  const totalWamDeltaDays = onWamDeltaDays + weeklyWamDeltaDays + termAndBrokenWamDeltaDays;
  const projectedWamDays = baseWamDays + totalWamDeltaDays;
  const status = evalMaxRuleStatus(projectedWamDays, rules.maxWamDays, rules.amberWamDays);

  return {
    items: computedItems,
    onNetAmount,
    onWamDeltaDays,
    weeklyNetAmount,
    weeklyWamDeltaDays,
    termAndBrokenNetAmount,
    termAndBrokenWamDeltaDays,
    totalNetAmount,
    totalWamDeltaDays,
    baseWamDays,
    projectedWamDays,
    status,
  };
}
