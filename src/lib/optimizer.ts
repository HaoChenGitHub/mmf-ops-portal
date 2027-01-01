import {
  FundProfile,
  OptimizationResult,
  ProposedDeal,
  STANDARD_TENORS,
  TenorCode,
  TENOR_MAP,
} from "@/types/mmf";
import {
  addCalendarDays,
  evaluateHorizonAndCompliance,
  syncDealsToHorizonFlows,
} from "./horizonEngine";

interface CandidateVar {
  bankName: string;
  bankKey: string;
  tenor: TenorCode;
  days: number;
  ratePct: number;
  isDla: boolean;
  isWla: boolean;
  proFormaBucket: ProposedDeal["proFormaBucket"];
}

interface LinearConstraint {
  name: string;
  coeffs: number[];
  rhs: number;
}

/**
 * Exact Simplex LP Solver for Maximize c^T x s.t. A x <= b, x >= 0
 */
function solveSimplexMax(
  c: number[],
  constraints: LinearConstraint[]
): { x: number[]; objective: number; bindingNames: string[] } {
  const n = c.length;
  const m = constraints.length;
  if (n === 0 || m === 0) {
    return { x: new Array(n).fill(0), objective: 0, bindingNames: [] };
  }

  const totalCols = n + m + 1;
  const tableau: number[][] = [];

  for (let i = 0; i < m; i++) {
    const row = new Array(totalCols).fill(0);
    for (let j = 0; j < n; j++) {
      row[j] = constraints[i].coeffs[j];
    }
    row[n + i] = 1;
    row[totalCols - 1] = Math.max(0, constraints[i].rhs);
    tableau.push(row);
  }

  const objRow = new Array(totalCols).fill(0);
  for (let j = 0; j < n; j++) {
    objRow[j] = -c[j];
  }
  tableau.push(objRow);

  const basis: number[] = Array.from({ length: m }, (_, i) => n + i);
  const EPS = 1e-9;
  const MAX_ITER = 2500;

  for (let iter = 0; iter < MAX_ITER; iter++) {
    let enterCol = -1;
    let minReduced = -EPS;
    for (let j = 0; j < n + m; j++) {
      if (tableau[m][j] < minReduced) {
        minReduced = tableau[m][j];
        enterCol = j;
      }
    }
    if (enterCol === -1) break;

    let leaveRow = -1;
    let minRatio = Infinity;
    for (let i = 0; i < m; i++) {
      const a = tableau[i][enterCol];
      if (a > EPS) {
        const ratio = tableau[i][totalCols - 1] / a;
        if (
          ratio < minRatio - EPS ||
          (Math.abs(ratio - minRatio) <= EPS && leaveRow !== -1 && basis[i] < basis[leaveRow])
        ) {
          minRatio = ratio;
          leaveRow = i;
        }
      }
    }
    if (leaveRow === -1) break;

    const pivot = tableau[leaveRow][enterCol];
    for (let j = 0; j < totalCols; j++) {
      tableau[leaveRow][j] /= pivot;
    }
    for (let i = 0; i <= m; i++) {
      if (i === leaveRow) continue;
      const factor = tableau[i][enterCol];
      if (Math.abs(factor) > EPS) {
        for (let j = 0; j < totalCols; j++) {
          tableau[i][j] -= factor * tableau[leaveRow][j];
        }
      }
    }
    basis[leaveRow] = enterCol;
  }

  const x = new Array(n).fill(0);
  for (let i = 0; i < m; i++) {
    if (basis[i] < n) {
      x[basis[i]] = Math.max(0, tableau[i][totalCols - 1]);
    }
  }

  const bindingNames: string[] = [];
  for (let i = 0; i < m; i++) {
    if (tableau[m][n + i] > 1e-6) {
      bindingNames.push(constraints[i].name);
    }
  }

  return { x, objective: tableau[m][totalCols - 1], bindingNames };
}

/**
 * Multi-Day Horizon-Aware Simplex LP Optimizer for H/GHKD & H/GUSD.
 * Solves for T+0 deposit placements that maximize yield while ensuring across ALL 8 days (T+0..T+6):
 *  1. HSBC Custodian Cash < 10% (and >= 0%, no overdraft on T+4 Weekly TD roll)
 *  2. Pro Forma Daily Liquidity > 7.5% (+ optional safety buffer)
 *  3. Pro Forma Est. Weekly Liquidity > 15% (+ optional safety buffer)
 *  4. Phoenix WAM < 60 days (- optional safety buffer)
 *  5. Single Issuer Exposure < 10% (- optional safety buffer) & < 10% Bank Capital
 */
export function optimizeDeposits(
  fund: FundProfile,
  customTargetDeploy?: number
): OptimizationResult {
  const { navTPlus1: nav, rules, optimizerSettings: opt, counterparties, rateQuotes } = fund;

  // Baseline evaluation with zero proposed deals (preserving testingFlow / ustFlow)
  const zeroDealsFund = syncDealsToHorizonFlows(fund, []);
  const preSummary = evaluateHorizonAndCompliance(zeroDealsFund, []);

  // Keep locked deals fixed as part of the base state
  const lockedDeals = fund.proposedDeals.filter((d) => d.locked && d.amount > 0);
  const lockedAmount = lockedDeals.reduce((s, d) => s + d.amount, 0);
  const baseWithLockedFund = syncDealsToHorizonFlows(fund, lockedDeals);
  const baseSummary = evaluateHorizonAndCompliance(baseWithLockedFund, lockedDeals);

  // Determine how much additional T+0 cash we can safely deploy across all 8 days without overdraft
  const minCashAcrossHorizon = Math.min(...baseSummary.days.map((d) => d.proFormaCash));
  const safeMaxCashBudget = Math.max(0, minCashAcrossHorizon);

  // Target deploy: either explicit user amount, or enough to bring T+0 cash down to targetCustodianCashPct (~5%)
  // (at minimum enough to cure any >10% custodian cash breach across the horizon)
  const targetCashAmt = (opt.targetCustodianCashPct / 100) * nav;
  const t0CashAfterLocked = baseSummary.days[0]?.proFormaCash ?? 0;
  const neededForTarget = Math.max(0, t0CashAfterLocked - targetCashAmt);
  const capCashAmt = ((rules.maxCustodianCashPct - (opt.useSafetyBuffers ? 0.25 : 0)) / 100) * nav;
  const peakCashAfterLocked = Math.max(...baseSummary.days.map((d) => d.proFormaCash));
  const neededForCap = Math.max(0, peakCashAfterLocked - capCashAmt);

  const desiredAdditionalDeploy =
    customTargetDeploy !== undefined
      ? Math.max(0, customTargetDeploy - lockedAmount)
      : Math.max(neededForTarget, neededForCap);

  const remainingBudget = Math.min(desiredAdditionalDeploy, safeMaxCashBudget);

  if (nav <= 0 || remainingBudget <= 1) {
    return {
      deals: lockedDeals,
      status: baseSummary.breachCount > 0 ? "feasible_with_warnings" : "optimal",
      message:
        remainingBudget <= 1
          ? "Custodian cash across T+0..T+6 is already at or below target/minimum liquidity buffer."
          : "NAV must be positive to optimize.",
      allocatedAmount: lockedAmount,
      targetDeployAmount: lockedAmount + remainingBudget,
      incrementalYieldBps: baseSummary.incrementalYieldBps,
      postTradeYieldPct: baseSummary.postTradeYieldPct,
      preTradeYieldPct: preSummary.preTradeYieldPct,
      bindingConstraints: [],
    };
  }

  // Build candidate variables from bank rate matrix (exclude T/N from T+0 spot placement if needed, or include all positive quotes)
  const cpMap = new Map(counterparties.map((c) => [c.bankName.trim().toLowerCase(), c]));
  const candidates: CandidateVar[] = [];

  for (const quote of rateQuotes) {
    const bKey = quote.bankName.trim().toLowerCase();
    const cp = cpMap.get(bKey);
    if (cp && !cp.approved) continue;
    const displayBank = cp?.bankName ?? quote.bankName;

    for (const tDef of STANDARD_TENORS) {
      if (tDef.code === "T/N") continue; // T/N settles T+1; T+0 optimizer places O/N, 1W, 2W, 1M..6M
      const rate = quote.rates[tDef.code];
      if (!rate || rate <= 0) continue;
      candidates.push({
        bankName: displayBank,
        bankKey: bKey,
        tenor: tDef.code,
        days: tDef.days,
        ratePct: rate,
        isDla: tDef.isDla,
        isWla: tDef.isWla,
        proFormaBucket: tDef.proFormaRow,
      });
    }
  }

  if (candidates.length === 0) {
    return {
      deals: lockedDeals,
      status: "infeasible",
      message: "No eligible bank rate quotes available for approved counterparties.",
      allocatedAmount: lockedAmount,
      targetDeployAmount: lockedAmount + remainingBudget,
      incrementalYieldBps: baseSummary.incrementalYieldBps,
      postTradeYieldPct: baseSummary.postTradeYieldPct,
      preTradeYieldPct: preSummary.preTradeYieldPct,
      bindingConstraints: [],
    };
  }

  const useBuf = opt.useSafetyBuffers;
  const targetMaxWam = Math.max(1, rules.maxWamDays - (useBuf ? opt.wamBufferDays : 0.1));
  const targetMinDlaPct = rules.minDailyLiquidityPct + (useBuf ? opt.dlaBufferPct : 0.05);
  const targetMinWlaPct = rules.minWeeklyLiquidityPct + (useBuf ? opt.wlaBufferPct : 0.05);
  const issuerBufPct = useBuf ? opt.issuerBufferPct : 0.05;

  // Objective: maximize incremental yield over custodian sweep rate
  const c = candidates.map((v) => Math.max(0.0001, v.ratePct - fund.custodianSweepRatePct));
  const constraints: LinearConstraint[] = [];

  // 1. Safe Multi-Day Cash Budget (ensures no overdraft on tightest day e.g. T+4)
  constraints.push({
    name: `Deployable Cash Budget (T+0..T+6 Safe)`,
    coeffs: candidates.map(() => 1),
    rhs: remainingBudget,
  });

  // 2. Phoenix WAM Constraint (< 60d): sum(x_j * days_j) <= (targetMaxWam - baseWam) * nav
  const wamHeadroom = Math.max(0, (targetMaxWam - baseSummary.postTradeWamDays) * nav);
  constraints.push({
    name: `Phoenix WAM (< ${targetMaxWam.toFixed(1)}d)`,
    coeffs: candidates.map((v) => v.days),
    rhs: wamHeadroom,
  });

  // 3. Multi-Day Daily Liquidity Floor (> 7.5%) across ALL 8 days (T+0..T+6)
  // Non-DLA placements reduce Daily Liquidity equally on every day k.
  const nonDlaHeadroomPerDay = baseSummary.days.map((d) => {
    const currentDlaAmt = d.proFormaCash + d.proFormaDailyTdTotal;
    const minReqAmt = (targetMinDlaPct / 100) * d.proFormaNav;
    return currentDlaAmt - minReqAmt;
  });
  const minNonDlaHeadroom = Math.max(0, Math.min(...nonDlaHeadroomPerDay));
  const tightestDlaDayIdx = nonDlaHeadroomPerDay.indexOf(Math.min(...nonDlaHeadroomPerDay));
  constraints.push({
    name: `Daily Liq > ${targetMinDlaPct.toFixed(2)}% (${baseSummary.days[tightestDlaDayIdx]?.label ?? "T+4"})`,
    coeffs: candidates.map((v) => (v.isDla ? 0 : 1)),
    rhs: minNonDlaHeadroom,
  });

  // 4. Multi-Day Weekly Liquidity Floor (> 15%) across ALL 8 days (T+0..T+6)
  const nonWlaHeadroomPerDay = baseSummary.days.map((d) => {
    const currentWlaAmt =
      d.proFormaCash +
      d.proFormaDailyTdTotal +
      d.proFormaWeeklyTdTotal +
      (d.maturingWithin1WkPct / 100) * d.proFormaNav;
    const minReqAmt = (targetMinWlaPct / 100) * d.proFormaNav;
    return currentWlaAmt - minReqAmt;
  });
  const minNonWlaHeadroom = Math.max(0, Math.min(...nonWlaHeadroomPerDay));
  const tightestWlaDayIdx = nonWlaHeadroomPerDay.indexOf(Math.min(...nonWlaHeadroomPerDay));
  constraints.push({
    name: `Weekly Liq > ${targetMinWlaPct.toFixed(2)}% (${baseSummary.days[tightestWlaDayIdx]?.label ?? "T+4"})`,
    coeffs: candidates.map((v) => (v.isWla ? 0 : 1)),
    rhs: minNonWlaHeadroom,
  });

  // 5. Single Issuer Exposure Caps (< 10% NAV & < 10% Bank Capital)
  const uniqueBanks = Array.from(new Set(candidates.map((v) => v.bankKey)));
  const bankHeadroomMap = new Map<string, number>();

  for (const bKey of uniqueBanks) {
    const issuerRow = baseSummary.issuers.find(
      (i) => i.bankName.trim().toLowerCase() === bKey
    );
    const cp = cpMap.get(bKey);
    const baseExp = issuerRow?.postTradeTotalAmount ?? 0;
    const rawCapPct = issuerRow?.capPct ?? rules.maxSingleIssuerPct;
    const bufferedPct = Math.max(0, rawCapPct - issuerBufPct);
    const capAmt = (bufferedPct / 100) * nav;
    const headroom = Math.max(0, capAmt - baseExp);
    bankHeadroomMap.set(bKey, headroom);

    const displayBank = cp?.bankName ?? candidates.find((v) => v.bankKey === bKey)!.bankName;
    constraints.push({
      name: `Issuer Cap: ${displayBank} (< ${bufferedPct.toFixed(2)}%)`,
      coeffs: candidates.map((v) => (v.bankKey === bKey ? 1 : 0)),
      rhs: headroom,
    });
  }

  // Solve Simplex LP
  const lpResult = solveSimplexMax(c, constraints);
  const rawAmounts = [...lpResult.x];

  // Apply institutional ticket rounding + greedy whole-step fill
  const step = Math.max(0, opt.roundingStep);
  const minTicket = Math.max(0, opt.minTicketSize);
  let finalAmounts: number[];

  if (step > 0) {
    finalAmounts = rawAmounts.map((amt) => {
      const floored = Math.floor((amt + 1e-6) / step) * step;
      return floored >= minTicket ? floored : 0;
    });

    let remBudget = remainingBudget - finalAmounts.reduce((s, a) => s + a, 0);
    let remWam = wamHeadroom - finalAmounts.reduce((s, a, i) => s + a * candidates[i].days, 0);
    let remNonDla =
      minNonDlaHeadroom - finalAmounts.reduce((s, a, i) => s + (candidates[i].isDla ? 0 : a), 0);
    let remNonWla =
      minNonWlaHeadroom - finalAmounts.reduce((s, a, i) => s + (candidates[i].isWla ? 0 : a), 0);

    const remBank = new Map(bankHeadroomMap);
    for (let i = 0; i < candidates.length; i++) {
      if (finalAmounts[i] > 0) {
        const k = candidates[i].bankKey;
        remBank.set(k, (remBank.get(k) ?? 0) - finalAmounts[i]);
      }
    }

    const sortedIdx = candidates
      .map((_, i) => i)
      .sort((a, b) => candidates[b].ratePct - candidates[a].ratePct);

    for (let iter = 0; iter < 500 && remBudget >= step - 1e-6; iter++) {
      let placed = false;
      for (const idx of sortedIdx) {
        const v = candidates[idx];
        const chunk =
          finalAmounts[idx] === 0 && minTicket > step
            ? Math.ceil(minTicket / step) * step
            : step;
        if (chunk > remBudget + 1e-6) continue;
        if (chunk * v.days > remWam + 1e-6) continue;
        if (!v.isDla && chunk > remNonDla + 1e-6) continue;
        if (!v.isWla && chunk > remNonWla + 1e-6) continue;
        if (chunk > (remBank.get(v.bankKey) ?? 0) + 1e-6) continue;

        finalAmounts[idx] += chunk;
        remBudget -= chunk;
        remWam -= chunk * v.days;
        if (!v.isDla) remNonDla -= chunk;
        if (!v.isWla) remNonWla -= chunk;
        remBank.set(v.bankKey, (remBank.get(v.bankKey) ?? 0) - chunk);
        placed = true;
        break;
      }
      if (!placed) break;
    }
  } else {
    finalAmounts = rawAmounts.map((amt) =>
      amt >= Math.max(1, minTicket) ? Math.round(amt * 100) / 100 : 0
    );
  }

  const newDeals: ProposedDeal[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const amt = finalAmounts[i];
    if (amt <= 0) continue;
    const v = candidates[i];
    newDeals.push({
      id: `opt-${v.bankKey}-${v.tenor}-${i}`,
      bankName: v.bankName,
      tenor: v.tenor,
      tenorDays: v.days,
      amount: amt,
      ratePct: v.ratePct,
      valueDayIndex: 0,
      maturityDate: addCalendarDays(fund.baseDate, v.days),
      proFormaBucket: v.proFormaBucket,
      locked: false,
      isManual: false,
    });
  }

  newDeals.sort((a, b) => b.amount - a.amount || a.tenorDays - b.tenorDays);
  const combinedDeals = [...lockedDeals, ...newDeals];
  const syncedFund = syncDealsToHorizonFlows(fund, combinedDeals);
  const postSummary = evaluateHorizonAndCompliance(syncedFund, combinedDeals);

  const allocatedAmount = combinedDeals.reduce((s, d) => s + d.amount, 0);
  const status: OptimizationResult["status"] =
    postSummary.breachCount > 0 ? "feasible_with_warnings" : "optimal";

  const message =
    postSummary.breachCount === 0
      ? `Optimal placement across ${combinedDeals.length} ticket${combinedDeals.length === 1 ? "" : "s"} — zero breaches across T+0..T+6 (Peak Cash ${postSummary.proFormaPeakCashPct.toFixed(2)}%, Min DLA ${postSummary.proFormaMinDailyLiqPct.toFixed(2)}%, Min WLA ${postSummary.proFormaMinWeeklyLiqPct.toFixed(2)}%).`
      : `Optimized available cash, but ${postSummary.breachCount} guideline breach(es) remain across the 8-day horizon.`;

  return {
    deals: combinedDeals,
    status,
    message,
    allocatedAmount,
    targetDeployAmount: lockedAmount + remainingBudget,
    incrementalYieldBps: postSummary.incrementalYieldBps,
    postTradeYieldPct: postSummary.postTradeYieldPct,
    preTradeYieldPct: preSummary.preTradeYieldPct,
    bindingConstraints: Array.from(new Set(lpResult.bindingNames)).slice(0, 6),
  };
}

export function createManualDeal(
  bankName: string,
  tenor: TenorCode,
  amount: number,
  ratePct: number,
  baseDate: string,
  valueDayIndex = 0
): ProposedDeal {
  const def = TENOR_MAP[tenor];
  return {
    id: `man-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    bankName,
    tenor,
    tenorDays: def.days,
    amount,
    ratePct,
    valueDayIndex,
    maturityDate: addCalendarDays(baseDate, def.days + valueDayIndex),
    proFormaBucket: def.proFormaRow,
    locked: true,
    isManual: true,
  };
}
