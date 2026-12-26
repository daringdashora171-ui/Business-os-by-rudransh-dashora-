/**
 * Deterministic Financial Analysis & Valuation Engine for BusinessOS OSCAR.
 * All math is executed directly in TypeScript (never guessed by an LLM).
 * Every calculation returns explicit formulas, assumptions, and step-by-step traces.
 */

export interface FinancialCalculationResult {
  analysisType: string;
  currency: string;
  results: Record<string, unknown>;
  formulas: Array<{ metric: string; formula: string }>;
  steps: string[];
  assumptions: string[];
  warnings: string[];
  disclaimer: string;
}

function round(val: number, decimals = 2): number {
  if (!Number.isFinite(val)) return 0;
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function safeDiv(num: number, den: number): number | null {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
  return num / den;
}

function pct(num: number, den: number): number | null {
  const ratio = safeDiv(num, den);
  return ratio === null ? null : round(ratio * 100, 2);
}

const DEFAULT_DISCLAIMER =
  'Deterministic calculation based strictly on supplied inputs. Outputs are for financial analysis and educational planning—not a certified audit, valuation opinion, or licensed investment/tax advice.';

// ---------------------------------------------------------------------------
// 1. Comprehensive Financial Ratios (Profitability, Liquidity, Solvency, Efficiency)
// ---------------------------------------------------------------------------

export interface RatioInputs {
  currency?: string;
  revenue: number;
  cogs?: number;
  operatingIncome?: number; // EBIT
  netIncome?: number;
  interestExpense?: number;
  depreciationAmortization?: number;
  totalAssets?: number;
  currentAssets?: number;
  cashAndEquivalents?: number;
  inventory?: number;
  accountsReceivable?: number;
  accountsPayable?: number;
  currentLiabilities?: number;
  totalDebt?: number;
  totalLiabilities?: number;
  shareholdersEquity?: number;
  operatingCashFlow?: number;
}

export function calculateFinancialRatios(input: RatioInputs): FinancialCalculationResult {
  const currency = (input.currency || 'USD').toUpperCase();
  const warnings: string[] = [];
  const steps: string[] = [];
  const formulas: Array<{ metric: string; formula: string }> = [];

  const rev = input.revenue;
  const cogs = input.cogs ?? 0;
  const grossProfit = input.cogs !== undefined ? rev - cogs : null;
  const ebit = input.operatingIncome;
  const ebitda =
    ebit !== undefined && input.depreciationAmortization !== undefined
      ? ebit + input.depreciationAmortization
      : null;

  const grossMarginPct = grossProfit !== null ? pct(grossProfit, rev) : null;
  const operatingMarginPct = ebit !== undefined ? pct(ebit, rev) : null;
  const netMarginPct = input.netIncome !== undefined ? pct(input.netIncome, rev) : null;
  const ebitdaMarginPct = ebitda !== null ? pct(ebitda, rev) : null;
  const roePct =
    input.netIncome !== undefined && input.shareholdersEquity !== undefined
      ? pct(input.netIncome, input.shareholdersEquity)
      : null;
  const roaPct =
    input.netIncome !== undefined && input.totalAssets !== undefined
      ? pct(input.netIncome, input.totalAssets)
      : null;

  const capitalEmployed =
    input.totalAssets !== undefined && input.currentLiabilities !== undefined
      ? input.totalAssets - input.currentLiabilities
      : input.totalDebt !== undefined && input.shareholdersEquity !== undefined
        ? input.totalDebt + input.shareholdersEquity
        : null;
  const rocePct =
    ebit !== undefined && capitalEmployed !== null ? pct(ebit, capitalEmployed) : null;

  const currentRatio =
    input.currentAssets !== undefined && input.currentLiabilities !== undefined
      ? safeDiv(input.currentAssets, input.currentLiabilities)
      : null;
  const quickAssets =
    input.currentAssets !== undefined
      ? input.currentAssets - (input.inventory ?? 0)
      : null;
  const quickRatio =
    quickAssets !== null && input.currentLiabilities !== undefined
      ? safeDiv(quickAssets, input.currentLiabilities)
      : null;
  const cashRatio =
    input.cashAndEquivalents !== undefined && input.currentLiabilities !== undefined
      ? safeDiv(input.cashAndEquivalents, input.currentLiabilities)
      : null;
  const workingCapital =
    input.currentAssets !== undefined && input.currentLiabilities !== undefined
      ? input.currentAssets - input.currentLiabilities
      : null;

  const debtToEquity =
    input.totalDebt !== undefined && input.shareholdersEquity !== undefined
      ? safeDiv(input.totalDebt, input.shareholdersEquity)
      : null;
  const debtToAssets =
    input.totalDebt !== undefined && input.totalAssets !== undefined
      ? safeDiv(input.totalDebt, input.totalAssets)
      : input.totalLiabilities !== undefined && input.totalAssets !== undefined
        ? safeDiv(input.totalLiabilities, input.totalAssets)
        : null;
  const interestCoverage =
    ebit !== undefined && input.interestExpense !== undefined && input.interestExpense > 0
      ? safeDiv(ebit, input.interestExpense)
      : null;

  const assetTurnover =
    input.totalAssets !== undefined ? safeDiv(rev, input.totalAssets) : null;
  const dsoDays =
    input.accountsReceivable !== undefined && rev > 0
      ? round((input.accountsReceivable / rev) * 365, 1)
      : null;
  const dioDays =
    input.inventory !== undefined && cogs > 0 ? round((input.inventory / cogs) * 365, 1) : null;
  const dpoDays =
    input.accountsPayable !== undefined && cogs > 0
      ? round((input.accountsPayable / cogs) * 365, 1)
      : null;
  const cashConversionCycleDays =
    dsoDays !== null && dioDays !== null && dpoDays !== null
      ? round(dsoDays + dioDays - dpoDays, 1)
      : null;
  const ocfMarginPct =
    input.operatingCashFlow !== undefined ? pct(input.operatingCashFlow, rev) : null;
  const ocfToCurrentLiabilities =
    input.operatingCashFlow !== undefined && input.currentLiabilities !== undefined
      ? safeDiv(input.operatingCashFlow, input.currentLiabilities)
      : null;

  if (currentRatio !== null && currentRatio < 1) {
    warnings.push(`Current ratio (${round(currentRatio)}) is below 1.0x — potential short-term liquidity pressure.`);
  }
  if (interestCoverage !== null && interestCoverage < 2) {
    warnings.push(`Interest coverage (${round(interestCoverage)}x) is below 2.0x — elevated debt servicing risk.`);
  }
  if (input.shareholdersEquity !== undefined && input.shareholdersEquity <= 0) {
    warnings.push('Shareholders equity is zero or negative; ROE and Debt-to-Equity should be interpreted with caution.');
  }

  formulas.push(
    { metric: 'Gross Margin', formula: '(Revenue - COGS) / Revenue × 100' },
    { metric: 'Operating Margin', formula: 'EBIT / Revenue × 100' },
    { metric: 'Net Margin', formula: 'Net Income / Revenue × 100' },
    { metric: 'ROCE', formula: 'EBIT / (Total Assets - Current Liabilities) × 100' },
    { metric: 'Current Ratio', formula: 'Current Assets / Current Liabilities' },
    { metric: 'Quick Ratio', formula: '(Current Assets - Inventory) / Current Liabilities' },
    { metric: 'Debt-to-Equity', formula: 'Total Debt / Shareholders Equity' },
    { metric: 'Interest Coverage', formula: 'EBIT / Interest Expense' },
    { metric: 'Cash Conversion Cycle', formula: 'DSO + DIO - DPO (days)' },
  );

  steps.push(`Revenue input: ${round(rev)} ${currency}`);
  if (grossProfit !== null) steps.push(`Gross Profit = ${round(rev)} - ${round(cogs)} = ${round(grossProfit)} (${grossMarginPct}%)`);
  if (workingCapital !== null) steps.push(`Working Capital = ${round(input.currentAssets!)} - ${round(input.currentLiabilities!)} = ${round(workingCapital)}`);
  if (cashConversionCycleDays !== null) {
    steps.push(`CCC = DSO (${dsoDays}d) + DIO (${dioDays}d) - DPO (${dpoDays}d) = ${cashConversionCycleDays} days`);
  }

  return {
    analysisType: 'financial_ratios',
    currency,
    results: {
      profitability: {
        grossProfit: grossProfit !== null ? round(grossProfit) : null,
        grossMarginPct,
        operatingMarginPct,
        ebitda: ebitda !== null ? round(ebitda) : null,
        ebitdaMarginPct,
        netMarginPct,
        roePct,
        roaPct,
        rocePct,
      },
      liquidity: {
        workingCapital: workingCapital !== null ? round(workingCapital) : null,
        currentRatio: currentRatio !== null ? round(currentRatio) : null,
        quickRatio: quickRatio !== null ? round(quickRatio) : null,
        cashRatio: cashRatio !== null ? round(cashRatio) : null,
      },
      solvency: {
        debtToEquity: debtToEquity !== null ? round(debtToEquity) : null,
        debtToAssets: debtToAssets !== null ? round(debtToAssets) : null,
        interestCoverage: interestCoverage !== null ? round(interestCoverage) : null,
      },
      efficiency: {
        assetTurnover: assetTurnover !== null ? round(assetTurnover) : null,
        dsoDays,
        dioDays,
        dpoDays,
        cashConversionCycleDays,
      },
      cashFlow: {
        operatingCashFlowMarginPct: ocfMarginPct,
        ocfToCurrentLiabilities: ocfToCurrentLiabilities !== null ? round(ocfToCurrentLiabilities) : null,
      },
    },
    formulas,
    steps,
    assumptions: [
      'Uses ending balance sheet figures unless average balances were provided.',
      'Days ratios assume a 365-day year.',
    ],
    warnings,
    disclaimer: DEFAULT_DISCLAIMER,
  };
}

// ---------------------------------------------------------------------------
// 2. DCF Valuation Model + WACC + 3x3 Sensitivity Matrix + Scenarios
// ---------------------------------------------------------------------------

export interface DcfInputs {
  currency?: string;
  baseFreeCashFlow: number;
  projectionYears?: number; // 1..10, default 5
  annualGrowthRatePct: number; // e.g. 12 means 12%
  terminalGrowthRatePct: number; // e.g. 3 means 3%
  waccPct?: number; // if omitted, computed via CAPM + debt cost
  riskFreeRatePct?: number;
  beta?: number;
  equityRiskPremiumPct?: number;
  costOfDebtPct?: number;
  taxRatePct?: number;
  debtWeightPct?: number; // % of total capital
  totalDebt?: number;
  cashAndEquivalents?: number;
  sharesOutstanding?: number;
  exitMultiple?: number;
}

export function calculateDcfValuation(input: DcfInputs): FinancialCalculationResult {
  const currency = (input.currency || 'USD').toUpperCase();
  const years = Math.min(10, Math.max(1, Math.round(input.projectionYears ?? 5)));
  const g = input.annualGrowthRatePct / 100;
  const tg = input.terminalGrowthRatePct / 100;
  const warnings: string[] = [];
  const steps: string[] = [];

  let wacc: number;
  let costOfEquityPct: number | null = null;
  let afterTaxCostOfDebtPct: number | null = null;
  if (typeof input.waccPct === 'number' && input.waccPct > 0) {
    wacc = input.waccPct / 100;
    steps.push(`Using provided WACC = ${round(wacc * 100, 2)}%`);
  } else {
    const rf = (input.riskFreeRatePct ?? 4.2) / 100;
    const beta = input.beta ?? 1.05;
    const erp = (input.equityRiskPremiumPct ?? 5.5) / 100;
    const ke = rf + beta * erp;
    const kd = (input.costOfDebtPct ?? 6.5) / 100;
    const tax = Math.min(0.6, Math.max(0, (input.taxRatePct ?? 25) / 100));
    const wd = Math.min(0.95, Math.max(0, (input.debtWeightPct ?? 20) / 100));
    const we = 1 - wd;
    wacc = we * ke + wd * kd * (1 - tax);
    costOfEquityPct = round(ke * 100, 2);
    afterTaxCostOfDebtPct = round(kd * (1 - tax) * 100, 2);
    steps.push(`CAPM Cost of Equity = ${round(rf * 100, 2)}% + ${beta} × ${round(erp * 100, 2)}% = ${costOfEquityPct}%`);
    steps.push(`WACC = (${round(we * 100, 1)}% × ${costOfEquityPct}%) + (${round(wd * 100, 1)}% × ${afterTaxCostOfDebtPct}%) = ${round(wacc * 100, 2)}%`);
  }

  if (wacc <= tg) {
    warnings.push('WACC must exceed Terminal Growth Rate for Gordon Growth Model. Adjusting floor gap to +0.5% for safe calculation.');
    wacc = tg + 0.005;
  }
  if (tg > 0.05) {
    warnings.push('Terminal growth rate above 5% typically exceeds long-term nominal GDP growth assumptions.');
  }

  const computeEv = (growth: number, discount: number, termGrowth: number) => {
    const effDiscount = discount <= termGrowth ? termGrowth + 0.005 : discount;
    const cashFlows: Array<{ year: number; projectedFcf: number; discountFactor: number; presentValue: number }> = [];
    let pvSum = 0;
    let fcf = input.baseFreeCashFlow;
    for (let y = 1; y <= years; y++) {
      fcf = fcf * (1 + growth);
      const df = 1 / (1 + effDiscount) ** y;
      const pv = fcf * df;
      pvSum += pv;
      cashFlows.push({
        year: y,
        projectedFcf: round(fcf),
        discountFactor: round(df, 4),
        presentValue: round(pv),
      });
    }
    const terminalFcf = fcf * (1 + termGrowth);
    const terminalValueGordon = terminalFcf / (effDiscount - termGrowth);
    const pvTerminalGordon = terminalValueGordon / (1 + effDiscount) ** years;
    const ev = pvSum + pvTerminalGordon;
    return { cashFlows, pvSum, terminalFcf, terminalValueGordon, pvTerminalGordon, ev };
  };

  const base = computeEv(g, wacc, tg);
  const totalDebt = input.totalDebt ?? 0;
  const cash = input.cashAndEquivalents ?? 0;
  const netDebt = totalDebt - cash;
  const equityValue = base.ev - netDebt;
  const intrinsicPerShare =
    input.sharesOutstanding && input.sharesOutstanding > 0
      ? round(equityValue / input.sharesOutstanding, 2)
      : null;

  const terminalValueExitMultiple =
    input.exitMultiple && base.cashFlows.length > 0
      ? base.cashFlows[base.cashFlows.length - 1].projectedFcf * input.exitMultiple
      : null;
  const pvTerminalExit =
    terminalValueExitMultiple !== null
      ? terminalValueExitMultiple / (1 + wacc) ** years
      : null;

  const terminalValueSharePct = base.ev > 0 ? round((base.pvTerminalGordon / base.ev) * 100, 1) : 0;
  if (terminalValueSharePct > 75) {
    warnings.push(`Terminal value accounts for ${terminalValueSharePct}% of Enterprise Value — valuation is highly sensitive to long-term assumptions.`);
  }

  // 3x3 sensitivity grid (WACC ±1%, Terminal Growth ±0.5%)
  const waccOffsets = [-0.01, 0, 0.01];
  const tgOffsets = [-0.005, 0, 0.005];
  const sensitivityMatrix = waccOffsets.map((wo) => {
    const testWacc = Math.max(0.01, wacc + wo);
    return {
      waccPct: round(testWacc * 100, 2),
      values: tgOffsets.map((to) => {
        const testTg = Math.max(0, tg + to);
        const ev = computeEv(g, testWacc, testTg).ev;
        const eqVal = ev - netDebt;
        return {
          terminalGrowthPct: round(testTg * 100, 2),
          enterpriseValue: round(ev),
          equityValue: round(eqVal),
          intrinsicPerShare:
            input.sharesOutstanding && input.sharesOutstanding > 0
              ? round(eqVal / input.sharesOutstanding, 2)
              : null,
        };
      }),
    };
  });

  // Bear / Base / Bull scenarios
  const bear = computeEv(g - 0.04, wacc + 0.01, Math.max(0, tg - 0.005));
  const bull = computeEv(g + 0.04, Math.max(0.01, wacc - 0.01), Math.min(0.05, tg + 0.005));

  steps.push(`Sum of PV of projected FCFs (${years} yrs) = ${round(base.pvSum)} ${currency}`);
  steps.push(`Terminal Value (Gordon Growth) = ${round(base.terminalFcf)} / (${round(wacc * 100, 2)}% - ${round(tg * 100, 2)}%) = ${round(base.terminalValueGordon)}`);
  steps.push(`PV of Terminal Value = ${round(base.pvTerminalGordon)} (${terminalValueSharePct}% of EV)`);
  steps.push(`Enterprise Value = ${round(base.ev)} | Equity Value = EV - Net Debt (${round(netDebt)}) = ${round(equityValue)}`);
  if (intrinsicPerShare !== null) {
    steps.push(`Intrinsic Value / Share = ${round(equityValue)} / ${input.sharesOutstanding} = ${intrinsicPerShare} ${currency}`);
  }

  return {
    analysisType: 'dcf_valuation',
    currency,
    results: {
      waccPct: round(wacc * 100, 2),
      costOfEquityPct,
      afterTaxCostOfDebtPct,
      projectionYears: years,
      projectedCashFlows: base.cashFlows,
      pvOfExplicitCashFlows: round(base.pvSum),
      terminalValueGordon: round(base.terminalValueGordon),
      pvOfTerminalValueGordon: round(base.pvTerminalGordon),
      terminalValueSharePct,
      enterpriseValue: round(base.ev),
      netDebt: round(netDebt),
      equityValue: round(equityValue),
      intrinsicPerShare,
      exitMultipleComparison:
        pvTerminalExit !== null
          ? {
              exitMultiple: input.exitMultiple,
              terminalValue: round(terminalValueExitMultiple!),
              enterpriseValue: round(base.pvSum + pvTerminalExit),
            }
          : null,
      scenarios: {
        bear: { growthPct: round((g - 0.04) * 100, 1), waccPct: round((wacc + 0.01) * 100, 2), enterpriseValue: round(bear.ev), equityValue: round(bear.ev - netDebt) },
        base: { growthPct: round(g * 100, 1), waccPct: round(wacc * 100, 2), enterpriseValue: round(base.ev), equityValue: round(equityValue) },
        bull: { growthPct: round((g + 0.04) * 100, 1), waccPct: round(Math.max(0.01, wacc - 0.01) * 100, 2), enterpriseValue: round(bull.ev), equityValue: round(bull.ev - netDebt) },
      },
      sensitivityMatrix,
    },
    formulas: [
      { metric: 'Cost of Equity (CAPM)', formula: 'Rf + Beta × Equity Risk Premium' },
      { metric: 'WACC', formula: '(E/V × Ke) + (D/V × Kd × (1 - Tax Rate))' },
      { metric: 'PV of FCF_t', formula: 'FCF_t / (1 + WACC)^t' },
      { metric: 'Terminal Value (Gordon)', formula: 'FCF_n × (1 + g) / (WACC - g)' },
      { metric: 'Equity Value', formula: 'Enterprise Value - Total Debt + Cash' },
    ],
    steps,
    assumptions: [
      `Constant annual FCF growth of ${input.annualGrowthRatePct}% during the ${years}-year explicit forecast.`,
      `Perpetual terminal growth rate of ${input.terminalGrowthRatePct}%.`,
      'End-of-year cash flow discounting convention.',
    ],
    warnings,
    disclaimer: DEFAULT_DISCLAIMER,
  };
}

// ---------------------------------------------------------------------------
// 3. Capital Budgeting (NPV, IRR, Payback, Discounted Payback, Profitability Index)
// ---------------------------------------------------------------------------

export function calculateCapitalBudgeting(input: {
  currency?: string;
  initialInvestment: number;
  cashFlows: number[];
  discountRatePct: number;
}): FinancialCalculationResult {
  const currency = (input.currency || 'USD').toUpperCase();
  const r = input.discountRatePct / 100;
  const inv = Math.abs(input.initialInvestment);
  const cfs = input.cashFlows;
  const warnings: string[] = [];

  let pvInflows = 0;
  let cumUndiscounted = -inv;
  let cumDiscounted = -inv;
  let paybackYears: number | null = null;
  let discountedPaybackYears: number | null = null;

  const schedule = cfs.map((cf, idx) => {
    const year = idx + 1;
    const pv = cf / (1 + r) ** year;
    const prevUndisc = cumUndiscounted;
    const prevDisc = cumDiscounted;
    cumUndiscounted += cf;
    cumDiscounted += pv;
    pvInflows += pv;
    if (paybackYears === null && cumUndiscounted >= 0 && cf > 0) {
      paybackYears = round(idx + Math.abs(prevUndisc) / cf, 2);
    }
    if (discountedPaybackYears === null && cumDiscounted >= 0 && pv > 0) {
      discountedPaybackYears = round(idx + Math.abs(prevDisc) / pv, 2);
    }
    return {
      year,
      cashFlow: round(cf),
      presentValue: round(pv),
      cumulativeCashFlow: round(cumUndiscounted),
      cumulativeDiscounted: round(cumDiscounted),
    };
  });

  const npv = pvInflows - inv;
  const pi = inv > 0 ? pvInflows / inv : null;

  // Compute IRR using bounded bisection + safety guard
  const npvAt = (rate: number) => {
    let val = -inv;
    for (let i = 0; i < cfs.length; i++) {
      val += cfs[i] / (1 + rate) ** (i + 1);
    }
    return val;
  };
  let irrPct: number | null = null;
  let lo = -0.9;
  let hi = 5.0;
  let fLo = npvAt(lo);
  let fHi = npvAt(hi);
  if (fLo * fHi <= 0) {
    for (let iter = 0; iter < 100; iter++) {
      const mid = (lo + hi) / 2;
      const fMid = npvAt(mid);
      if (Math.abs(fMid) < 1e-7) {
        irrPct = round(mid * 100, 2);
        break;
      }
      if (fLo * fMid <= 0) {
        hi = mid;
        fHi = fMid;
      } else {
        lo = mid;
        fLo = fMid;
      }
      irrPct = round(((lo + hi) / 2) * 100, 2);
    }
  } else {
    warnings.push('IRR could not be uniquely bracketed between -90% and 500% for the supplied cash flow pattern.');
  }

  return {
    analysisType: 'capital_budgeting',
    currency,
    results: {
      initialInvestment: round(inv),
      discountRatePct: input.discountRatePct,
      npv: round(npv),
      irrPct,
      profitabilityIndex: pi !== null ? round(pi, 3) : null,
      paybackYears,
      discountedPaybackYears,
      acceptRecommendation: npv > 0 ? 'Accept (NPV > 0)' : npv < 0 ? 'Reject (NPV < 0)' : 'Indifferent (NPV = 0)',
      schedule,
    },
    formulas: [
      { metric: 'NPV', formula: 'Σ [CF_t / (1 + r)^t] - Initial Investment' },
      { metric: 'IRR', formula: 'Discount rate r where NPV = 0' },
      { metric: 'Profitability Index', formula: 'PV of Future Cash Flows / Initial Investment' },
    ],
    steps: [
      `PV of future inflows at ${input.discountRatePct}% = ${round(pvInflows)} ${currency}`,
      `NPV = ${round(pvInflows)} - ${round(inv)} = ${round(npv)} ${currency}`,
      irrPct !== null ? `IRR (bisection solver) = ${irrPct}%` : 'IRR not uniquely bracketed.',
    ],
    assumptions: ['Cash flows occur at end of each period and intermediate inflows are reinvested at the discount rate (NPV) or IRR.'],
    warnings,
    disclaimer: DEFAULT_DISCLAIMER,
  };
}

// ---------------------------------------------------------------------------
// 4. Break-Even & Contribution Margin Analysis
// ---------------------------------------------------------------------------

export function calculateBreakEven(input: {
  currency?: string;
  fixedCosts: number;
  pricePerUnit: number;
  variableCostPerUnit: number;
  expectedUnitsSold?: number;
}): FinancialCalculationResult {
  const currency = (input.currency || 'USD').toUpperCase();
  const cm = input.pricePerUnit - input.variableCostPerUnit;
  const cmRatio = input.pricePerUnit > 0 ? cm / input.pricePerUnit : 0;
  const warnings: string[] = [];

  if (cm <= 0) {
    warnings.push('Contribution margin per unit is zero or negative — break-even cannot be reached without raising price or reducing variable cost.');
  }

  const breakEvenUnits = cm > 0 ? input.fixedCosts / cm : null;
  const breakEvenRevenue = cmRatio > 0 ? input.fixedCosts / cmRatio : null;
  const marginOfSafetyUnits =
    input.expectedUnitsSold !== undefined && breakEvenUnits !== null
      ? input.expectedUnitsSold - breakEvenUnits
      : null;
  const marginOfSafetyPct =
    marginOfSafetyUnits !== null && input.expectedUnitsSold && input.expectedUnitsSold > 0
      ? (marginOfSafetyUnits / input.expectedUnitsSold) * 100
      : null;

  return {
    analysisType: 'break_even',
    currency,
    results: {
      contributionMarginPerUnit: round(cm),
      contributionMarginRatioPct: round(cmRatio * 100, 2),
      breakEvenUnits: breakEvenUnits !== null ? Math.ceil(breakEvenUnits) : null,
      breakEvenRevenue: breakEvenRevenue !== null ? round(breakEvenRevenue) : null,
      marginOfSafetyUnits: marginOfSafetyUnits !== null ? round(marginOfSafetyUnits) : null,
      marginOfSafetyPct: marginOfSafetyPct !== null ? round(marginOfSafetyPct, 2) : null,
    },
    formulas: [
      { metric: 'Contribution Margin / Unit', formula: 'Selling Price - Variable Cost' },
      { metric: 'Break-Even Units', formula: 'Fixed Costs / Contribution Margin per Unit' },
      { metric: 'Break-Even Revenue', formula: 'Fixed Costs / Contribution Margin Ratio' },
    ],
    steps: [
      `Contribution Margin = ${input.pricePerUnit} - ${input.variableCostPerUnit} = ${round(cm)} ${currency}/unit (${round(cmRatio * 100, 2)}%)`,
      breakEvenUnits !== null ? `Break-Even = ${input.fixedCosts} / ${round(cm)} = ${round(breakEvenUnits, 2)} units` : 'Break-even unattainable at negative/zero margin.',
    ],
    assumptions: ['Assumes linear cost/revenue behavior and constant product mix within the relevant range.'],
    warnings,
    disclaimer: DEFAULT_DISCLAIMER,
  };
}

// ---------------------------------------------------------------------------
// 5. Bond Valuation, Duration & Convexity
// ---------------------------------------------------------------------------

export function calculateBondValuation(input: {
  currency?: string;
  faceValue: number;
  couponRatePct: number;
  ytmPct: number;
  yearsToMaturity: number;
  frequency?: 1 | 2 | 4;
}): FinancialCalculationResult {
  const currency = (input.currency || 'USD').toUpperCase();
  const freq = input.frequency ?? 2;
  const n = Math.max(1, Math.round(input.yearsToMaturity * freq));
  const c = (input.faceValue * (input.couponRatePct / 100)) / freq;
  const r = input.ytmPct / 100 / freq;

  let price = 0;
  let weightedTimeSum = 0;
  let convexitySum = 0;
  for (let t = 1; t <= n; t++) {
    const cf = t === n ? c + input.faceValue : c;
    const pv = cf / (1 + r) ** t;
    price += pv;
    weightedTimeSum += (t / freq) * pv;
    convexitySum += (t * (t + 1) * pv) / (1 + r) ** 2;
  }

  const macaulayDuration = price > 0 ? weightedTimeSum / price : 0;
  const modifiedDuration = macaulayDuration / (1 + r);
  const convexity = price > 0 ? convexitySum / (price * freq ** 2) : 0;
  const currentYieldPct = price > 0 ? ((input.faceValue * (input.couponRatePct / 100)) / price) * 100 : 0;

  return {
    analysisType: 'bond_valuation',
    currency,
    results: {
      cleanPrice: round(price, 2),
      priceStatus: price > input.faceValue ? 'Premium' : price < input.faceValue ? 'Discount' : 'Par',
      currentYieldPct: round(currentYieldPct, 2),
      macaulayDurationYears: round(macaulayDuration, 3),
      modifiedDurationYears: round(modifiedDuration, 3),
      convexity: round(convexity, 3),
      approxPriceChangeFor1PctRateUp: round((-modifiedDuration * 0.01 + 0.5 * convexity * 0.0001) * price, 2),
    },
    formulas: [
      { metric: 'Bond Price', formula: 'Σ [C / (1 + r/m)^t] + F / (1 + r/m)^(n×m)' },
      { metric: 'Modified Duration', formula: 'Macaulay Duration / (1 + YTM / m)' },
    ],
    steps: [
      `Coupon per period = ${round(c)} ${currency}, ${n} periods at ${round(r * 100, 3)}%/period.`,
      `Present value (Bond Price) = ${round(price)} ${currency}.`,
      `Modified Duration = ${round(modifiedDuration, 3)} years (est. price drop per +100bps yield shock).`,
    ],
    assumptions: [`Assumes ${freq} coupon payment(s) per year and flat reinvestment rate equal to YTM.`],
    warnings: [],
    disclaimer: DEFAULT_DISCLAIMER,
  };
}

// ---------------------------------------------------------------------------
// 6. Credit Risk Quick Check (Altman Z-Score - Private/Non-Manufacturing variant)
// ---------------------------------------------------------------------------

export function calculateCreditRiskZScore(input: {
  currency?: string;
  workingCapital: number;
  retainedEarnings: number;
  ebit: number;
  bookValueEquity: number;
  totalLiabilities: number;
  totalAssets: number;
  sales?: number;
  mode?: 'non_manufacturing' | 'manufacturing';
}): FinancialCalculationResult {
  const currency = (input.currency || 'USD').toUpperCase();
  const ta = input.totalAssets;
  if (ta <= 0 || input.totalLiabilities <= 0) {
    return {
      analysisType: 'credit_risk_zscore',
      currency,
      results: { zScore: null, zone: 'Insufficient positive assets/liabilities' },
      formulas: [],
      steps: [],
      assumptions: [],
      warnings: ['Total assets and total liabilities must be positive to compute Altman Z-Score.'],
      disclaimer: DEFAULT_DISCLAIMER,
    };
  }

  const x1 = input.workingCapital / ta;
  const x2 = input.retainedEarnings / ta;
  const x3 = input.ebit / ta;
  const x4 = input.bookValueEquity / input.totalLiabilities;
  const x5 = input.sales !== undefined ? input.sales / ta : 0;

  let z: number;
  let zone: string;
  let formulaStr: string;
  if (input.mode === 'manufacturing' && input.sales !== undefined) {
    z = 0.717 * x1 + 0.847 * x2 + 3.107 * x3 + 0.42 * x4 + 0.998 * x5;
    zone = z > 2.9 ? 'Safe Zone' : z >= 1.23 ? 'Grey Zone' : 'Distress Zone';
    formulaStr = "Z' = 0.717·X1 + 0.847·X2 + 3.107·X3 + 0.420·X4 + 0.998·X5";
  } else {
    z = 6.56 * x1 + 3.26 * x2 + 6.72 * x3 + 1.05 * x4;
    zone = z > 2.6 ? 'Safe Zone' : z >= 1.1 ? 'Grey Zone' : 'Distress Zone';
    formulaStr = 'Z" = 6.56·X1 + 3.26·X2 + 6.72·X3 + 1.05·X4';
  }

  return {
    analysisType: 'credit_risk_zscore',
    currency,
    results: {
      zScore: round(z, 3),
      zone,
      components: {
        x1_wcToAssets: round(x1, 4),
        x2_reToAssets: round(x2, 4),
        x3_ebitToAssets: round(x3, 4),
        x4_equityToLiabilities: round(x4, 4),
        ...(input.mode === 'manufacturing' ? { x5_salesToAssets: round(x5, 4) } : {}),
      },
    },
    formulas: [{ metric: 'Altman Z-Score', formula: formulaStr }],
    steps: [`Computed components relative to Total Assets (${round(ta)} ${currency}).`, `Z-Score = ${round(z, 3)} → ${zone}`],
    assumptions: ['Altman Z-Score is a screening heuristic calibrated on historical corporate samples, not a credit rating.'],
    warnings: zone === 'Distress Zone' ? ['Score falls in historical Distress Zone — perform deeper cash flow, covenant, and liquidity diligence.'] : [],
    disclaimer: DEFAULT_DISCLAIMER,
  };
}

export function runFinancialAnalysis(
  analysisType: string,
  payload: Record<string, unknown>,
): FinancialCalculationResult {
  const num = (k: string, fallback?: number): number | undefined => {
    const v = payload[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
    return fallback;
  };
  const currency = typeof payload.currency === 'string' ? payload.currency : 'USD';

  switch (analysisType) {
    case 'dcf_valuation':
      return calculateDcfValuation({
        currency,
        baseFreeCashFlow: num('baseFreeCashFlow', 100000)!,
        projectionYears: num('projectionYears', 5),
        annualGrowthRatePct: num('annualGrowthRatePct', 10)!,
        terminalGrowthRatePct: num('terminalGrowthRatePct', 3)!,
        waccPct: num('waccPct'),
        riskFreeRatePct: num('riskFreeRatePct'),
        beta: num('beta'),
        equityRiskPremiumPct: num('equityRiskPremiumPct'),
        costOfDebtPct: num('costOfDebtPct'),
        taxRatePct: num('taxRatePct'),
        debtWeightPct: num('debtWeightPct'),
        totalDebt: num('totalDebt'),
        cashAndEquivalents: num('cashAndEquivalents'),
        sharesOutstanding: num('sharesOutstanding'),
        exitMultiple: num('exitMultiple'),
      });
    case 'capital_budgeting':
      return calculateCapitalBudgeting({
        currency,
        initialInvestment: num('initialInvestment', 100000)!,
        cashFlows: Array.isArray(payload.cashFlows)
          ? payload.cashFlows.map((x) => Number(x)).filter((x) => Number.isFinite(x))
          : [],
        discountRatePct: num('discountRatePct', 10)!,
      });
    case 'break_even':
      return calculateBreakEven({
        currency,
        fixedCosts: num('fixedCosts', 0)!,
        pricePerUnit: num('pricePerUnit', 100)!,
        variableCostPerUnit: num('variableCostPerUnit', 40)!,
        expectedUnitsSold: num('expectedUnitsSold'),
      });
    case 'bond_valuation':
      return calculateBondValuation({
        currency,
        faceValue: num('faceValue', 1000)!,
        couponRatePct: num('couponRatePct', 6)!,
        ytmPct: num('ytmPct', 6.5)!,
        yearsToMaturity: num('yearsToMaturity', 5)!,
        frequency: payload.frequency === 1 || payload.frequency === 4 ? payload.frequency : 2,
      });
    case 'credit_risk_zscore':
      return calculateCreditRiskZScore({
        currency,
        workingCapital: num('workingCapital', 0)!,
        retainedEarnings: num('retainedEarnings', 0)!,
        ebit: num('ebit', 0)!,
        bookValueEquity: num('bookValueEquity', 0)!,
        totalLiabilities: num('totalLiabilities', 1)!,
        totalAssets: num('totalAssets', 1)!,
        sales: num('sales'),
        mode: payload.mode === 'manufacturing' ? 'manufacturing' : 'non_manufacturing',
      });
    case 'financial_ratios':
    default:
      return calculateFinancialRatios({
        currency,
        revenue: num('revenue', 0)!,
        cogs: num('cogs'),
        operatingIncome: num('operatingIncome'),
        netIncome: num('netIncome'),
        interestExpense: num('interestExpense'),
        depreciationAmortization: num('depreciationAmortization'),
        totalAssets: num('totalAssets'),
        currentAssets: num('currentAssets'),
        cashAndEquivalents: num('cashAndEquivalents'),
        inventory: num('inventory'),
        accountsReceivable: num('accountsReceivable'),
        accountsPayable: num('accountsPayable'),
        currentLiabilities: num('currentLiabilities'),
        totalDebt: num('totalDebt'),
        totalLiabilities: num('totalLiabilities'),
        shareholdersEquity: num('shareholdersEquity'),
        operatingCashFlow: num('operatingCashFlow'),
      });
  }
}
