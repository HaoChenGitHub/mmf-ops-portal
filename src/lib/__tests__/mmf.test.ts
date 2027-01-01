import { describe, expect, it } from "vitest";
import { createMasterTemplateFunds } from "@/data/sampleFunds";
import { evaluateHorizonAndCompliance, syncDealsToHorizonFlows } from "@/lib/horizonEngine";
import { createManualDeal, optimizeDeposits } from "@/lib/optimizer";
import {
  mapRowsToCounterparties,
  mapRowsToHorizonCash,
  mapRowsToRates,
  mapRowsToRoutineTds,
  parseTabularText,
  suggestColumnMapping,
} from "@/lib/excelAndPaste";

describe("HGHKD & HGUSD Multi-Day Horizon Formula Engine", () => {
  it("computes HGHKD cash, weekly roll flip on T+4, liquidity ratios, and issuer % accurately", () => {
    const { HGHKD } = createMasterTemplateFunds();
    const s = evaluateHorizonAndCompliance(HGHKD);

    expect(s.onTdTotalPI).toBe(360_000_000);
    expect(s.weeklyTdTotalPI).toBe(380_000_000);

    // T+0 (index 0): 780M - 360M = 420M (8.40%)
    expect(s.days[0].baselineCash).toBe(420_000_000);
    expect(s.days[0].baselineCashPct).toBeCloseTo(8.4, 2);
    expect(s.days[0].baselineDailyLiqPct).toBeCloseTo(15.6, 2);
    expect(s.days[0].baselineWeeklyLiqPct).toBeCloseTo(23.2, 2);
    expect(s.days[0].weeklyTdToPlace).toBe(0);
    expect(s.days[0].alreadyInWeekly).toBe(380_000_000);

    // T+4 (index 5): Weekly TDs mature & roll! 810M - 360M - 380M = 70M (1.40%)
    expect(s.days[5].weeklyTdToPlace).toBe(380_000_000);
    expect(s.days[5].alreadyInWeekly).toBe(0);
    expect(s.days[5].baselineCash).toBe(70_000_000);
    expect(s.days[5].baselineCashPct).toBeCloseTo(1.4, 2);
    expect(s.days[5].baselineDailyLiqPct).toBeCloseTo(8.6, 2);
    expect(s.days[5].baselineWeeklyLiqPct).toBeCloseTo(16.2, 2);

    // Issuer SUMIFS
    const alpha = s.issuers.find((i) => i.bankName === "Bank Alpha");
    const beta = s.issuers.find((i) => i.bankName === "Bank Beta");
    const gamma = s.issuers.find((i) => i.bankName === "Bank Gamma");
    expect(alpha?.preTradePct).toBeCloseTo(7.2, 2);
    expect(beta?.preTradePct).toBeCloseTo(2.8, 2);
    expect(gamma?.preTradePct).toBeCloseTo(4.8, 2);
  });

  it("flags HGUSD baseline >10% custodian cash breach on T+0, T+1, and Holiday", () => {
    const { HGUSD } = createMasterTemplateFunds();
    const s = evaluateHorizonAndCompliance(HGUSD);

    expect(s.onTdTotalPI).toBe(36_000_000);
    expect(s.weeklyTdTotalPI).toBe(44_000_000);

    // T+0: 89M - 36M = 53M (10.60% BREACH)
    expect(s.days[0].baselineCash).toBe(53_000_000);
    expect(s.days[0].baselineCashPct).toBeCloseTo(10.6, 2);
    expect(s.days[0].baselineCashStatus).toBe("breach");
    expect(s.days[0].baselineDailyLiqPct).toBeCloseTo(17.8, 2);
    expect(s.days[0].baselineWeeklyLiqPct).toBeCloseTo(26.6, 2);

    // T+1 & Holiday: 87.5M - 36M = 51.5M (10.30% BREACH)
    expect(s.days[1].baselineCashPct).toBeCloseTo(10.3, 2);
    expect(s.days[1].baselineCashStatus).toBe("breach");
    expect(s.days[2].isHoliday).toBe(true);
    expect(s.days[2].baselineCashStatus).toBe("breach");

    // T+4: 108M - 36M - 44M = 28M (5.60%)
    expect(s.days[5].baselineCash).toBe(28_000_000);
    expect(s.days[5].baselineCashPct).toBeCloseTo(5.6, 2);
    expect(s.days[5].baselineDailyLiqPct).toBeCloseTo(12.8, 2);
    expect(s.days[5].baselineWeeklyLiqPct).toBeCloseTo(21.6, 2);
  });
});

describe("Multi-Day Horizon-Aware Simplex LP Optimizer", () => {
  it("cures HGUSD >10% custodian cash breach across all 8 days with zero breaches and positive yield lift", () => {
    const { HGUSD } = createMasterTemplateFunds();
    const res = optimizeDeposits(HGUSD);
    const synced = syncDealsToHorizonFlows(HGUSD, res.deals);
    const post = evaluateHorizonAndCompliance(synced, res.deals);

    expect(res.deals.length).toBeGreaterThan(0);
    expect(post.breachCount).toBe(0);
    expect(post.proFormaPeakCashPct).toBeLessThan(10.0);
    expect(post.proFormaMinCashPct).toBeGreaterThanOrEqual(0);
    expect(post.proFormaMinDailyLiqPct).toBeGreaterThan(7.5);
    expect(post.proFormaMinWeeklyLiqPct).toBeGreaterThan(15.0);
    expect(post.postTradeWamDays).toBeLessThan(60);
    expect(res.incrementalYieldBps).toBeGreaterThan(0);

    for (const d of res.deals) {
      expect(d.amount % HGUSD.optimizerSettings.roundingStep).toBe(0);
    }
  });

  it("optimizes HGHKD safely around T+4 cash dip with zero breaches across all 8 days", () => {
    const { HGHKD } = createMasterTemplateFunds();
    const res = optimizeDeposits(HGHKD);
    const synced = syncDealsToHorizonFlows(HGHKD, res.deals);
    const post = evaluateHorizonAndCompliance(synced, res.deals);

    expect(res.deals.length).toBeGreaterThan(0);
    expect(post.breachCount).toBe(0);
    expect(post.proFormaPeakCashPct).toBeLessThan(10.0);
    expect(post.proFormaMinCashPct).toBeGreaterThanOrEqual(0);
    expect(post.proFormaMinDailyLiqPct).toBeGreaterThan(7.5);
    expect(post.proFormaMinWeeklyLiqPct).toBeGreaterThan(15.0);
    expect(res.incrementalYieldBps).toBeGreaterThan(0);

    for (const d of res.deals) {
      expect(d.amount % HGHKD.optimizerSettings.roundingStep).toBe(0);
    }
  });

  it("preserves locked manual deals when re-optimizing", () => {
    const { HGUSD } = createMasterTemplateFunds();
    const locked = createManualDeal("Bank Alpha", "1W", 4_000_000, 4.48, HGUSD.baseDate, 0);
    const fundWithLock = syncDealsToHorizonFlows(HGUSD, [locked]);

    const res = optimizeDeposits(fundWithLock);
    const synced = syncDealsToHorizonFlows(fundWithLock, res.deals);
    const post = evaluateHorizonAndCompliance(synced, res.deals);

    expect(res.deals.some((d) => d.id === locked.id && d.amount === 4_000_000 && d.locked)).toBe(true);
    expect(post.breachCount).toBe(0);
  });
});

describe("Excel & Copy-Paste Data Ingestion", () => {
  it("parses horizontal C3:J3 Cash for Investment row pasted straight from Excel", () => {
    const { HGUSD } = createMasterTemplateFunds();
    const tsv = "80000000\t82000000\t82000000\t85000000\t85000000\t95000000\t95000000\t100000000";
    const parsed = parseTabularText(tsv);
    const mapping = suggestColumnMapping(parsed.headers, "horizon_cash");
    const nextDays = mapRowsToHorizonCash(parsed.rows, mapping, HGUSD.horizonDays);

    expect(nextDays[0].cashForInvestment).toBe(80_000_000);
    expect(nextDays[5].cashForInvestment).toBe(95_000_000);
    expect(nextDays[7].cashForInvestment).toBe(100_000_000);
  });

  it("parses Routine TD ladder, Bank Rates, and Issuer Limits cleanly", () => {
    const tdTsv = "Bucket\tIssuer\tP+I Amount\tMaturity T+\nON\tBank Alpha\t360,000,000\t1\nWEEKLY\tBank Beta\t140,000,000\t5";
    const tdParsed = parseTabularText(tdTsv);
    const tds = mapRowsToRoutineTds(tdParsed.rows, suggestColumnMapping(tdParsed.headers, "routine_tds"));
    expect(tds).toHaveLength(2);
    expect(tds[0].bucket).toBe("ON");
    expect(tds[1].bucket).toBe("WEEKLY");
    expect(tds[1].maturityTPlus).toBe(5);

    const rateCsv = "Bank,O/N,1W,1M\nBank Alpha,0.0438,4.48%,4.64";
    const rateParsed = parseTabularText(rateCsv);
    const quotes = mapRowsToRates(rateParsed.rows, suggestColumnMapping(rateParsed.headers, "rates"));
    expect(quotes[0].rates["O/N"]).toBe(4.38);
    expect(quotes[0].rates["1W"]).toBe(4.48);
    expect(quotes[0].rates["1M"]).toBe(4.64);

    const cpTsv = "Issuer\tParent Group\tRating\tLimit %\tApproved\nBank Alpha\tAlpha Financial Group\tA+\t10%\tYes";
    const cpParsed = parseTabularText(cpTsv);
    const cps = mapRowsToCounterparties(
      cpParsed.rows,
      suggestColumnMapping(cpParsed.headers, "counterparties")
    );
    expect(cps[0].bankName).toBe("Bank Alpha");
    expect(cps[0].maxIssuerPct).toBe(10);
    expect(cps[0].approved).toBe(true);
  });
});
