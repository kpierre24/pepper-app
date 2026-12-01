import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Download, Printer, RotateCcw } from 'lucide-react';
import { useApp, getOrderBottleCount } from '../context/AppContext';

type ScenarioKey = 'conservative' | 'realistic' | 'expansion' | 'custom';
type OrderScope = 'all_active' | 'fulfilled_only';
type ChartMode = 'monthly_12' | 'three_year';

interface ForecastAssumptions {
  scenario: ScenarioKey;
  orderScope: OrderScope;
  baselineMonthlySalesOverride: number | null;
  grossMarginOverride: number | null;
  monthlyOverheadOverride: number | null;
  // Potential monthly sales drivers
  potentialMarketRevenue: number;
  potentialWholesaleRevenue: number;
  potentialBundle250Revenue: number;
  potentialOnlineRevenue: number;
  // Growth & seasonality
  holidayLiftPct: number; // Applied to Nov & Dec
  year1MonthlyGrowthPct: number;
  year2AnnualGrowthPct: number;
  year3AnnualGrowthPct: number;
  // Optional per-month manual revenue adjustments (index 0..11 => Nov..Oct)
  monthlyPotentialOverrides: Record<number, number>;
  monthlyOverheadOverrides: Record<number, number>;
}

interface MonthlyForecastRow {
  index: number;
  monthKey: string;
  monthLabel: string;
  shortLabel: string;
  monthNumber: number; // 0-11
  isNovemberCurrent: boolean;
  seasonalityFactor: number;
  actualSales: number;
  baselineSales: number;
  potentialSales: number;
  totalRevenue: number;
  estimatedCogs: number;
  grossProfit: number;
  operatingExpenses: number;
  netIncome: number;
  netMarginPct: number;
  cumulativeNetIncome: number;
  estimatedBottles: number;
  hasOverride: boolean;
}

interface YearlyForecastRow {
  yearNumber: 1 | 2 | 3;
  label: string;
  period: string;
  baselineSales: number;
  potentialSales: number;
  totalRevenue: number;
  estimatedCogs: number;
  grossProfit: number;
  grossMarginPct: number;
  operatingExpenses: number;
  netIncome: number;
  netMarginPct: number;
  estimatedBottles: number;
  avgMonthlyRevenue: number;
}

const STORAGE_KEY = 'reneas_artisanal_forecast_assumptions_v1';

const SCENARIO_PRESETS: Record<
  Exclude<ScenarioKey, 'custom'>,
  {
    label: string;
    description: string;
    potentialMarketRevenue: number;
    potentialWholesaleRevenue: number;
    potentialBundle250Revenue: number;
    potentialOnlineRevenue: number;
    holidayLiftPct: number;
    year1MonthlyGrowthPct: number;
    year2AnnualGrowthPct: number;
    year3AnnualGrowthPct: number;
  }
> = {
  conservative: {
    label: 'Conservative',
    description: 'Steady repeat orders with modest holiday & wholesale expansion',
    potentialMarketRevenue: 300,
    potentialWholesaleRevenue: 240,
    potentialBundle250Revenue: 170,
    potentialOnlineRevenue: 150,
    holidayLiftPct: 15,
    year1MonthlyGrowthPct: 2.0,
    year2AnnualGrowthPct: 20,
    year3AnnualGrowthPct: 25,
  },
  realistic: {
    label: 'Realistic Base',
    description: 'Balanced growth from 250 ml / 500 ml upsells, markets & wholesale accounts',
    potentialMarketRevenue: 600,
    potentialWholesaleRevenue: 480,
    potentialBundle250Revenue: 336,
    potentialOnlineRevenue: 250,
    holidayLiftPct: 25,
    year1MonthlyGrowthPct: 4.0,
    year2AnnualGrowthPct: 35,
    year3AnnualGrowthPct: 40,
  },
  expansion: {
    label: 'Expansion',
    description: 'Active retail/grocery rollouts, weekly markets & Trio gift sets',
    potentialMarketRevenue: 1100,
    potentialWholesaleRevenue: 960,
    potentialBundle250Revenue: 630,
    potentialOnlineRevenue: 500,
    holidayLiftPct: 35,
    year1MonthlyGrowthPct: 6.0,
    year2AnnualGrowthPct: 55,
    year3AnnualGrowthPct: 60,
  },
};

function formatCurrency(val: number): string {
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return val < 0 ? `-$${formatted}` : `$${formatted}`;
}

function formatCompactCurrency(val: number): string {
  if (Math.abs(val) >= 1000) {
    return `${val < 0 ? '-' : ''}$${(Math.abs(val) / 1000).toFixed(1)}k`;
  }
  return `${val < 0 ? '-' : ''}$${Math.round(Math.abs(val))}`;
}

function csvEscape(val: string | number): string {
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const SalesForecastView: React.FC = () => {
  const {
    orders,
    products,
    expenses,
    user,
    cloudPlanningConfigs,
    savePlanningConfig,
  } = useApp();

  const parseNumericOverrides = (raw: unknown): Record<number, number> => {
    if (!raw || typeof raw !== 'object') return {};
    const result: Record<number, number> = {};
    Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
      const idx = Number(k);
      const num = Number(v);
      if (Number.isInteger(idx) && idx >= 0 && idx < 12 && Number.isFinite(num)) {
        result[idx] = num;
      }
    });
    return result;
  };

  const [assumptions, setAssumptions] = useState<ForecastAssumptions>(() => {
    const preset = SCENARIO_PRESETS.realistic;
    const defaults: ForecastAssumptions = {
      scenario: 'realistic',
      orderScope: 'all_active',
      baselineMonthlySalesOverride: null,
      grossMarginOverride: null,
      monthlyOverheadOverride: null,
      potentialMarketRevenue: preset.potentialMarketRevenue,
      potentialWholesaleRevenue: preset.potentialWholesaleRevenue,
      potentialBundle250Revenue: preset.potentialBundle250Revenue,
      potentialOnlineRevenue: preset.potentialOnlineRevenue,
      holidayLiftPct: preset.holidayLiftPct,
      year1MonthlyGrowthPct: preset.year1MonthlyGrowthPct,
      year2AnnualGrowthPct: preset.year2AnnualGrowthPct,
      year3AnnualGrowthPct: preset.year3AnnualGrowthPct,
      monthlyPotentialOverrides: {},
      monthlyOverheadOverrides: {},
    };
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...defaults,
          ...parsed,
          monthlyPotentialOverrides: parseNumericOverrides(parsed.monthlyPotentialOverrides),
          monthlyOverheadOverrides: parseNumericOverrides(parsed.monthlyOverheadOverrides),
        };
      }
    } catch {
      // ignore invalid stored state
    }
    return defaults;
  });

  const [chartMode, setChartMode] = useState<ChartMode>('monthly_12');
  const [hoveredMonthly, setHoveredMonthly] = useState<MonthlyForecastRow | null>(null);
  const [hoveredYearly, setHoveredYearly] = useState<YearlyForecastRow | null>(null);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartSvgRef = useRef<SVGSVGElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(800);
  const lastCloudSerializedRef = useRef<string>('');
  const skipNextCloudSaveRef = useRef<boolean>(false);

  // Pull cloud-synced Income Forecast assumptions when available
  useEffect(() => {
    const cloudPayload = cloudPlanningConfigs.income_forecast;
    if (!cloudPayload || typeof cloudPayload !== 'object') return;
    const incomingJson = JSON.stringify(cloudPayload);
    if (incomingJson === lastCloudSerializedRef.current) return;
    lastCloudSerializedRef.current = incomingJson;
    skipNextCloudSaveRef.current = true;
    setAssumptions((prev) => ({
      ...prev,
      ...(cloudPayload as Partial<ForecastAssumptions>),
      monthlyPotentialOverrides: parseNumericOverrides(
        (cloudPayload as Partial<ForecastAssumptions>).monthlyPotentialOverrides
      ),
      monthlyOverheadOverrides: parseNumericOverrides(
        (cloudPayload as Partial<ForecastAssumptions>).monthlyOverheadOverrides
      ),
    }));
  }, [cloudPlanningConfigs.income_forecast]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(assumptions));
    } catch {
      // ignore storage errors
    }

    if (!user) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      const payload = assumptions as unknown as Record<string, unknown>;
      lastCloudSerializedRef.current = JSON.stringify(payload);
      savePlanningConfig('income_forecast', assumptions.scenario, payload);
    }, 500);

    return () => window.clearTimeout(timer);
  }, [assumptions, user, savePlanningConfig]);

  // Anchor forecast starting November of current year (Nov 2026 -> Oct 2027)
  const anchorNovYear = useMemo(() => {
    const now = new Date();
    // If month is Dec (11), still anchor to current year's Nov or next; if Jan-Oct, anchor to previous Nov or upcoming Nov.
    // Current environment date is November, so getMonth() === 10 -> current year.
    return now.getMonth() >= 10 ? now.getFullYear() : now.getFullYear();
  }, []);

  // 1. Derive live business baseline from actual orders, products & expenses
  const liveBaseline = useMemo(() => {
    const nonCancelled = orders.filter((o) => o.status !== 'cancelled');
    const scopedOrders =
      assumptions.orderScope === 'fulfilled_only'
        ? nonCancelled.filter((o) => o.status === 'fulfilled')
        : nonCancelled;

    const totalRevenue = scopedOrders.reduce((sum, o) => sum + o.total, 0);
    const totalCogs = scopedOrders.reduce((sum, o) => sum + o.totalProductionCost, 0);
    const totalGrossProfit = scopedOrders.reduce((sum, o) => sum + o.totalGrossProfit, 0);
    const totalBottles = scopedOrders.reduce((sum, o) => sum + getOrderBottleCount(o), 0);

    // Distinct active months in order data
    const monthBuckets = new Map<string, number>();
    let novActualSales = 0;
    let novActualOrders = 0;
    let novActualBottles = 0;

    scopedOrders.forEach((o) => {
      const d = new Date(o.createdAt);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthBuckets.set(key, (monthBuckets.get(key) || 0) + o.total);

      if (d.getFullYear() === anchorNovYear && d.getMonth() === 10) {
        novActualSales += o.total;
        novActualOrders += 1;
        novActualBottles += getOrderBottleCount(o);
      }
    });

    const activeMonthsCount = Math.max(1, monthBuckets.size);
    const avgMonthlySalesFromOrders = totalRevenue > 0 ? totalRevenue / activeMonthsCount : 0;

    // Fallback average margin & price from product catalog if no scoped orders exist
    const catalogAvgRetailPrice =
      products.length > 0
        ? products.reduce((sum, p) => sum + p.retailPrice, 0) / products.length
        : 25;
    const catalogAvgMarginPct =
      products.length > 0
        ? products.reduce((sum, p) => {
            const margin = p.retailPrice > 0 ? ((p.retailPrice - p.productionCost) / p.retailPrice) * 100 : 0;
            return sum + margin;
          }, 0) / products.length
        : 65;

    const realizedGrossMarginPct =
      totalRevenue > 0 ? (totalGrossProfit / totalRevenue) * 100 : catalogAvgMarginPct;

    const avgBottleRevenue = totalBottles > 0 ? totalRevenue / totalBottles : catalogAvgRetailPrice;

    // Monthly operating overhead from logged expenses
    const totalLoggedExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
    const expenseMonths = new Set(
      expenses
        .map((e) => e.date?.slice(0, 7))
        .filter((m): m is string => Boolean(m && m.length === 7))
    );
    const derivedMonthlyOverhead =
      totalLoggedExpenses > 0
        ? Number((totalLoggedExpenses / Math.max(1, expenseMonths.size)).toFixed(2))
        : 325;

    // Baseline monthly revenue uses actual Nov if higher, else monthly average across active months
    const computedBaselineMonthly = Number(
      Math.max(novActualSales, avgMonthlySalesFromOrders, 0).toFixed(2)
    );

    return {
      scopedOrderCount: scopedOrders.length,
      allNonCancelledCount: nonCancelled.length,
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalCogs: Number(totalCogs.toFixed(2)),
      totalGrossProfit: Number(totalGrossProfit.toFixed(2)),
      totalBottles,
      activeMonthsCount,
      novActualSales: Number(novActualSales.toFixed(2)),
      novActualOrders,
      novActualBottles,
      computedBaselineMonthly,
      realizedGrossMarginPct: Number(realizedGrossMarginPct.toFixed(1)),
      avgBottleRevenue: Number(avgBottleRevenue.toFixed(2)),
      totalLoggedExpenses: Number(totalLoggedExpenses.toFixed(2)),
      derivedMonthlyOverhead,
    };
  }, [orders, products, expenses, assumptions.orderScope, anchorNovYear]);

  const effectiveBaselineMonthly =
    assumptions.baselineMonthlySalesOverride !== null
      ? assumptions.baselineMonthlySalesOverride
      : liveBaseline.computedBaselineMonthly;

  const effectiveGrossMarginPct =
    assumptions.grossMarginOverride !== null
      ? assumptions.grossMarginOverride
      : liveBaseline.realizedGrossMarginPct;

  const effectiveMonthlyOverhead =
    assumptions.monthlyOverheadOverride !== null
      ? assumptions.monthlyOverheadOverride
      : liveBaseline.derivedMonthlyOverhead;

  const basePotentialMonthlyTotal =
    assumptions.potentialMarketRevenue +
    assumptions.potentialWholesaleRevenue +
    assumptions.potentialBundle250Revenue +
    assumptions.potentialOnlineRevenue;

  // 2. Build 12-Month Rolling Projection Sheet (November -> October)
  const monthlyRows = useMemo<MonthlyForecastRow[]>(() => {
    const rows: MonthlyForecastRow[] = [];
    const marginRatio = Math.min(0.95, Math.max(0.05, effectiveGrossMarginPct / 100));
    const monthlyGrowthRate = assumptions.year1MonthlyGrowthPct / 100;
    const holidayMultiplier = 1 + assumptions.holidayLiftPct / 100;

    let cumulativeNet = 0;

    for (let i = 0; i < 12; i++) {
      const d = new Date(anchorNovYear, 10 + i, 1); // 10 = November
      const monthNum = d.getMonth();
      const yearNum = d.getFullYear();
      const monthKey = `${yearNum}-${String(monthNum + 1).padStart(2, '0')}`;
      const monthLabel = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const shortLabel = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });

      // Holiday seasonality in Nov & Dec + slight summer market bump in Jun-Aug
      const isHoliday = monthNum === 10 || monthNum === 11;
      const isSummerMarket = monthNum >= 5 && monthNum <= 7;
      const seasonalityFactor = isHoliday
        ? holidayMultiplier
        : isSummerMarket
        ? 1.08
        : 1.0;

      const growthFactor = Math.pow(1 + monthlyGrowthRate, i);

      // For November (index 0): combine recorded actuals + remaining baseline run-rate if needed
      const formulaBaseline =
        i === 0 && liveBaseline.novActualSales > effectiveBaselineMonthly
          ? liveBaseline.novActualSales
          : effectiveBaselineMonthly * growthFactor * seasonalityFactor;

      const formulaPotential = basePotentialMonthlyTotal * growthFactor * seasonalityFactor;

      const hasPotentialOverride = assumptions.monthlyPotentialOverrides[i] !== undefined;
      const hasOverheadOverride = assumptions.monthlyOverheadOverrides[i] !== undefined;

      const potentialSales = hasPotentialOverride
        ? assumptions.monthlyPotentialOverrides[i]
        : Number(formulaPotential.toFixed(2));

      const baselineSales = Number(formulaBaseline.toFixed(2));
      const totalRevenue = Number((baselineSales + potentialSales).toFixed(2));
      const grossProfit = Number((totalRevenue * marginRatio).toFixed(2));
      const estimatedCogs = Number((totalRevenue - grossProfit).toFixed(2));

      const operatingExpenses = hasOverheadOverride
        ? assumptions.monthlyOverheadOverrides[i]
        : Number(effectiveMonthlyOverhead.toFixed(2));

      const netIncome = Number((grossProfit - operatingExpenses).toFixed(2));
      const netMarginPct = totalRevenue > 0 ? Number(((netIncome / totalRevenue) * 100).toFixed(1)) : 0;
      cumulativeNet = Number((cumulativeNet + netIncome).toFixed(2));

      const avgPrice = liveBaseline.avgBottleRevenue > 0 ? liveBaseline.avgBottleRevenue : 25;
      const estimatedBottles = Math.round(totalRevenue / avgPrice);

      rows.push({
        index: i,
        monthKey,
        monthLabel,
        shortLabel,
        monthNumber: monthNum,
        isNovemberCurrent: i === 0,
        seasonalityFactor,
        actualSales: i === 0 ? liveBaseline.novActualSales : 0,
        baselineSales,
        potentialSales,
        totalRevenue,
        estimatedCogs,
        grossProfit,
        operatingExpenses,
        netIncome,
        netMarginPct,
        cumulativeNetIncome: cumulativeNet,
        estimatedBottles,
        hasOverride: hasPotentialOverride || hasOverheadOverride,
      });
    }

    return rows;
  }, [
    anchorNovYear,
    effectiveBaselineMonthly,
    effectiveGrossMarginPct,
    effectiveMonthlyOverhead,
    basePotentialMonthlyTotal,
    assumptions.year1MonthlyGrowthPct,
    assumptions.holidayLiftPct,
    assumptions.monthlyPotentialOverrides,
    assumptions.monthlyOverheadOverrides,
    liveBaseline.novActualSales,
    liveBaseline.avgBottleRevenue,
  ]);

  // 3. Build 3-Year Pro-Forma Projection Summary (Year 1, Year 2, Year 3)
  const yearlyRows = useMemo<YearlyForecastRow[]>(() => {
    const marginRatio = Math.min(0.95, Math.max(0.05, effectiveGrossMarginPct / 100));

    const y1Baseline = monthlyRows.reduce((s, r) => s + r.baselineSales, 0);
    const y1Potential = monthlyRows.reduce((s, r) => s + r.potentialSales, 0);
    const y1Revenue = monthlyRows.reduce((s, r) => s + r.totalRevenue, 0);
    const y1Cogs = monthlyRows.reduce((s, r) => s + r.estimatedCogs, 0);
    const y1GrossProfit = monthlyRows.reduce((s, r) => s + r.grossProfit, 0);
    const y1Overhead = monthlyRows.reduce((s, r) => s + r.operatingExpenses, 0);
    const y1Net = monthlyRows.reduce((s, r) => s + r.netIncome, 0);
    const y1Bottles = monthlyRows.reduce((s, r) => s + r.estimatedBottles, 0);

    const buildScaledYear = (
      yearNum: 2 | 3,
      prevBaseline: number,
      prevPotential: number,
      prevOverhead: number,
      annualGrowthPct: number,
      overheadStepFactor: number
    ): YearlyForecastRow => {
      const g = 1 + annualGrowthPct / 100;
      const baselineSales = Number((prevBaseline * g).toFixed(2));
      const potentialSales = Number((prevPotential * g).toFixed(2));
      const totalRevenue = Number((baselineSales + potentialSales).toFixed(2));
      const grossProfit = Number((totalRevenue * marginRatio).toFixed(2));
      const estimatedCogs = Number((totalRevenue - grossProfit).toFixed(2));
      // Operating overhead grows modestly with scale (15% capacity/marketing step per year)
      const operatingExpenses = Number((prevOverhead * overheadStepFactor).toFixed(2));
      const netIncome = Number((grossProfit - operatingExpenses).toFixed(2));
      const avgPrice = liveBaseline.avgBottleRevenue > 0 ? liveBaseline.avgBottleRevenue : 25;

      const startYr = anchorNovYear + (yearNum - 1);
      return {
        yearNumber: yearNum,
        label: `Year ${yearNum}`,
        period: `Nov ${startYr} – Oct ${startYr + 1}`,
        baselineSales,
        potentialSales,
        totalRevenue,
        estimatedCogs,
        grossProfit,
        grossMarginPct: totalRevenue > 0 ? Number(((grossProfit / totalRevenue) * 100).toFixed(1)) : 0,
        operatingExpenses,
        netIncome,
        netMarginPct: totalRevenue > 0 ? Number(((netIncome / totalRevenue) * 100).toFixed(1)) : 0,
        estimatedBottles: Math.round(totalRevenue / avgPrice),
        avgMonthlyRevenue: Number((totalRevenue / 12).toFixed(2)),
      };
    };

    const y1: YearlyForecastRow = {
      yearNumber: 1,
      label: 'Year 1',
      period: `Nov ${anchorNovYear} – Oct ${anchorNovYear + 1}`,
      baselineSales: Number(y1Baseline.toFixed(2)),
      potentialSales: Number(y1Potential.toFixed(2)),
      totalRevenue: Number(y1Revenue.toFixed(2)),
      estimatedCogs: Number(y1Cogs.toFixed(2)),
      grossProfit: Number(y1GrossProfit.toFixed(2)),
      grossMarginPct: y1Revenue > 0 ? Number(((y1GrossProfit / y1Revenue) * 100).toFixed(1)) : 0,
      operatingExpenses: Number(y1Overhead.toFixed(2)),
      netIncome: Number(y1Net.toFixed(2)),
      netMarginPct: y1Revenue > 0 ? Number(((y1Net / y1Revenue) * 100).toFixed(1)) : 0,
      estimatedBottles: y1Bottles,
      avgMonthlyRevenue: Number((y1Revenue / 12).toFixed(2)),
    };

    const y2 = buildScaledYear(
      2,
      y1.baselineSales,
      y1.potentialSales,
      y1.operatingExpenses,
      assumptions.year2AnnualGrowthPct,
      1.15
    );
    const y3 = buildScaledYear(
      3,
      y2.baselineSales,
      y2.potentialSales,
      y2.operatingExpenses,
      assumptions.year3AnnualGrowthPct,
      1.15
    );

    return [y1, y2, y3];
  }, [
    monthlyRows,
    effectiveGrossMarginPct,
    assumptions.year2AnnualGrowthPct,
    assumptions.year3AnnualGrowthPct,
    anchorNovYear,
    liveBaseline.avgBottleRevenue,
  ]);

  const threeYearTotals = useMemo(() => {
    const baselineSales = yearlyRows.reduce((s, r) => s + r.baselineSales, 0);
    const potentialSales = yearlyRows.reduce((s, r) => s + r.potentialSales, 0);
    const totalRevenue = yearlyRows.reduce((s, r) => s + r.totalRevenue, 0);
    const estimatedCogs = yearlyRows.reduce((s, r) => s + r.estimatedCogs, 0);
    const grossProfit = yearlyRows.reduce((s, r) => s + r.grossProfit, 0);
    const operatingExpenses = yearlyRows.reduce((s, r) => s + r.operatingExpenses, 0);
    const netIncome = yearlyRows.reduce((s, r) => s + r.netIncome, 0);
    const estimatedBottles = yearlyRows.reduce((s, r) => s + r.estimatedBottles, 0);
    return {
      baselineSales,
      potentialSales,
      totalRevenue,
      estimatedCogs,
      grossProfit,
      grossMarginPct: totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0,
      operatingExpenses,
      netIncome,
      netMarginPct: totalRevenue > 0 ? (netIncome / totalRevenue) * 100 : 0,
      estimatedBottles,
    };
  }, [yearlyRows]);

  // Observe chart container width
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setContainerWidth(next);
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateWidth());
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Render D3 Projection Chart (12-Month Stacked + Net Income Line OR 3-Year Grouped Bars)
  useEffect(() => {
    const svgEl = chartSvgRef.current;
    if (!svgEl) return;

    const height = 290;
    const isCompact = containerWidth < 560;
    const margin = {
      top: 22,
      right: isCompact ? 18 : 26,
      bottom: 44,
      left: isCompact ? 50 : 64,
    };
    const innerWidth = Math.max(200, containerWidth - margin.left - margin.right);
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg
      .attr('viewBox', `0 0 ${containerWidth} ${height}`)
      .attr('width', containerWidth)
      .attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    if (chartMode === 'monthly_12') {
      const x = d3
        .scaleBand<string>()
        .domain(monthlyRows.map((d) => d.shortLabel))
        .range([0, innerWidth])
        .padding(0.28);

      const maxRev = d3.max(monthlyRows, (d) => d.totalRevenue) || 1000;
      const minVal = Math.min(0, d3.min(monthlyRows, (d) => d.netIncome) || 0);
      const y = d3
        .scaleLinear()
        .domain([minVal * 1.1, maxRev * 1.15])
        .nice()
        .range([innerHeight, 0]);

      // Horizontal gridlines
      g.append('g')
        .call(
          d3
            .axisLeft(y)
            .ticks(5)
            .tickSize(-innerWidth)
            .tickFormat(() => '')
        )
        .call((axis) => axis.select('.domain').remove())
        .call((axis) =>
          axis
            .selectAll('.tick line')
            .attr('stroke', '#e7e5e4')
            .attr('stroke-dasharray', '3,3')
        );

      // Left Y Axis
      g.append('g')
        .call(
          d3
            .axisLeft(y)
            .ticks(5)
            .tickFormat((d) => formatCompactCurrency(Number(d)))
        )
        .call((axis) => axis.select('.domain').attr('stroke', '#d6d3d1'))
        .call((axis) => axis.selectAll('.tick line').remove())
        .call((axis) =>
          axis
            .selectAll('text')
            .attr('fill', '#78716c')
            .attr('font-size', '11px')
            .style('font-family', "'JetBrains Mono', monospace")
        );

      // X Axis
      g.append('g')
        .attr('transform', `translate(0,${innerHeight})`)
        .call(d3.axisBottom(x))
        .call((axis) => axis.select('.domain').attr('stroke', '#d6d3d1'))
        .call((axis) => axis.selectAll('.tick line').remove())
        .call((axis) =>
          axis
            .selectAll('text')
            .attr('fill', '#44403c')
            .attr('font-size', isCompact ? '9px' : '11px')
            .attr('font-weight', '600')
        );

      const yZero = y(0);

      // Baseline Sales bars (bottom stack)
      g.selectAll('.bar-baseline')
        .data(monthlyRows)
        .enter()
        .append('rect')
        .attr('x', (d) => x(d.shortLabel) ?? 0)
        .attr('y', (d) => y(d.baselineSales))
        .attr('width', x.bandwidth())
        .attr('height', (d) => Math.max(0, yZero - y(d.baselineSales)))
        .attr('fill', '#b45309')
        .attr('rx', 2);

      // Potential Sales bars (top stack)
      g.selectAll('.bar-potential')
        .data(monthlyRows)
        .enter()
        .append('rect')
        .attr('x', (d) => x(d.shortLabel) ?? 0)
        .attr('y', (d) => y(d.totalRevenue))
        .attr('width', x.bandwidth())
        .attr('height', (d) => Math.max(0, y(d.baselineSales) - y(d.totalRevenue)))
        .attr('fill', '#f59e0b')
        .attr('rx', 2);

      // Net Income Line
      const netLine = d3
        .line<MonthlyForecastRow>()
        .x((d) => (x(d.shortLabel) ?? 0) + x.bandwidth() / 2)
        .y((d) => y(d.netIncome))
        .curve(d3.curveMonotoneX);

      g.append('path')
        .datum(monthlyRows)
        .attr('fill', 'none')
        .attr('stroke', '#047857')
        .attr('stroke-width', 2.5)
        .attr('d', netLine);

      // Net Income dots
      g.selectAll('.dot-net')
        .data(monthlyRows)
        .enter()
        .append('circle')
        .attr('cx', (d) => (x(d.shortLabel) ?? 0) + x.bandwidth() / 2)
        .attr('cy', (d) => y(d.netIncome))
        .attr('r', 4)
        .attr('fill', '#ffffff')
        .attr('stroke', '#047857')
        .attr('stroke-width', 2);

      // Hover hit zones
      g.selectAll('.hit-zone')
        .data(monthlyRows)
        .enter()
        .append('rect')
        .attr('x', (d) => x(d.shortLabel) ?? 0)
        .attr('y', 0)
        .attr('width', x.bandwidth())
        .attr('height', innerHeight)
        .attr('fill', 'transparent')
        .style('cursor', 'pointer')
        .on('mouseenter', (_ev, d) => setHoveredMonthly(d))
        .on('mouseleave', () => setHoveredMonthly(null));
    } else {
      // 3-Year Grouped Bars: Total Revenue, Gross Profit, Net Income
      const x0 = d3
        .scaleBand<string>()
        .domain(yearlyRows.map((d) => d.label))
        .range([0, innerWidth])
        .padding(0.28);

      const metrics = ['totalRevenue', 'grossProfit', 'netIncome'] as const;
      const metricColors: Record<(typeof metrics)[number], string> = {
        totalRevenue: '#b45309',
        grossProfit: '#f59e0b',
        netIncome: '#047857',
      };

      const x1 = d3
        .scaleBand<string>()
        .domain([...metrics])
        .range([0, x0.bandwidth()])
        .padding(0.12);

      const maxVal = d3.max(yearlyRows, (d) => d.totalRevenue) || 10000;
      const minVal = Math.min(0, d3.min(yearlyRows, (d) => d.netIncome) || 0);
      const y = d3
        .scaleLinear()
        .domain([minVal * 1.1, maxVal * 1.16])
        .nice()
        .range([innerHeight, 0]);

      g.append('g')
        .call(
          d3
            .axisLeft(y)
            .ticks(5)
            .tickSize(-innerWidth)
            .tickFormat(() => '')
        )
        .call((axis) => axis.select('.domain').remove())
        .call((axis) =>
          axis
            .selectAll('.tick line')
            .attr('stroke', '#e7e5e4')
            .attr('stroke-dasharray', '3,3')
        );

      g.append('g')
        .call(
          d3
            .axisLeft(y)
            .ticks(5)
            .tickFormat((d) => formatCompactCurrency(Number(d)))
        )
        .call((axis) => axis.select('.domain').attr('stroke', '#d6d3d1'))
        .call((axis) => axis.selectAll('.tick line').remove())
        .call((axis) =>
          axis
            .selectAll('text')
            .attr('fill', '#78716c')
            .attr('font-size', '11px')
            .style('font-family', "'JetBrains Mono', monospace")
        );

      g.append('g')
        .attr('transform', `translate(0,${innerHeight})`)
        .call(d3.axisBottom(x0))
        .call((axis) => axis.select('.domain').attr('stroke', '#d6d3d1'))
        .call((axis) => axis.selectAll('.tick line').remove())
        .call((axis) =>
          axis
            .selectAll('text')
            .attr('fill', '#1c1917')
            .attr('font-size', '12px')
            .attr('font-weight', '700')
        );

      const yZero = y(0);

      const yearGroups = g
        .selectAll('.year-group')
        .data(yearlyRows)
        .enter()
        .append('g')
        .attr('transform', (d) => `translate(${x0(d.label) ?? 0},0)`)
        .style('cursor', 'pointer')
        .on('mouseenter', (_ev, d) => setHoveredYearly(d))
        .on('mouseleave', () => setHoveredYearly(null));

      metrics.forEach((metric) => {
        yearGroups
          .append('rect')
          .attr('x', x1(metric) ?? 0)
          .attr('y', (d) => (d[metric] >= 0 ? y(d[metric]) : yZero))
          .attr('width', x1.bandwidth())
          .attr('height', (d) => Math.max(2, Math.abs(y(d[metric]) - yZero)))
          .attr('fill', metricColors[metric])
          .attr('rx', 3);

        yearGroups
          .append('text')
          .attr('x', (x1(metric) ?? 0) + x1.bandwidth() / 2)
          .attr('y', (d) => (d[metric] >= 0 ? y(d[metric]) - 6 : y(d[metric]) + 14))
          .attr('text-anchor', 'middle')
          .attr('font-size', isCompact ? '9px' : '10px')
          .attr('font-weight', '700')
          .attr('fill', '#44403c')
          .style('font-family', "'JetBrains Mono', monospace")
          .text((d) => formatCompactCurrency(d[metric]));
      });
    }
  }, [chartMode, monthlyRows, yearlyRows, containerWidth]);

  // Handlers
  const applyScenario = (key: Exclude<ScenarioKey, 'custom'>) => {
    const preset = SCENARIO_PRESETS[key];
    setAssumptions((prev) => ({
      ...prev,
      scenario: key,
      potentialMarketRevenue: preset.potentialMarketRevenue,
      potentialWholesaleRevenue: preset.potentialWholesaleRevenue,
      potentialBundle250Revenue: preset.potentialBundle250Revenue,
      potentialOnlineRevenue: preset.potentialOnlineRevenue,
      holidayLiftPct: preset.holidayLiftPct,
      year1MonthlyGrowthPct: preset.year1MonthlyGrowthPct,
      year2AnnualGrowthPct: preset.year2AnnualGrowthPct,
      year3AnnualGrowthPct: preset.year3AnnualGrowthPct,
      monthlyPotentialOverrides: {},
      monthlyOverheadOverrides: {},
    }));
  };

  const updateCustomField = <K extends keyof ForecastAssumptions>(
    field: K,
    value: ForecastAssumptions[K]
  ) => {
    setAssumptions((prev) => ({
      ...prev,
      scenario: 'custom',
      [field]: value,
    }));
  };

  const handleResetToLiveSales = () => {
    const preset = SCENARIO_PRESETS.realistic;
    setAssumptions({
      scenario: 'realistic',
      orderScope: 'all_active',
      baselineMonthlySalesOverride: null,
      grossMarginOverride: null,
      monthlyOverheadOverride: null,
      potentialMarketRevenue: preset.potentialMarketRevenue,
      potentialWholesaleRevenue: preset.potentialWholesaleRevenue,
      potentialBundle250Revenue: preset.potentialBundle250Revenue,
      potentialOnlineRevenue: preset.potentialOnlineRevenue,
      holidayLiftPct: preset.holidayLiftPct,
      year1MonthlyGrowthPct: preset.year1MonthlyGrowthPct,
      year2AnnualGrowthPct: preset.year2AnnualGrowthPct,
      year3AnnualGrowthPct: preset.year3AnnualGrowthPct,
      monthlyPotentialOverrides: {},
      monthlyOverheadOverrides: {},
    });
  };

  const handleExportCSV = () => {
    const lines: string[] = [];

    lines.push("Renee's Artisanal - Income Forecast & 3-Year Projection Sheet");
    lines.push(`Generated,${csvEscape(new Date().toISOString().split('T')[0])}`);
    lines.push(
      `Order Scope,${csvEscape(
        assumptions.orderScope === 'all_active' ? 'All Active & Fulfilled Orders' : 'Fulfilled Orders Only'
      )}`
    );
    lines.push(`Scenario,${csvEscape(assumptions.scenario)}`);
    lines.push('');

    lines.push('YOUR LIVE SALES & COST BASELINE');
    lines.push(`Scoped Orders,${liveBaseline.scopedOrderCount}`);
    lines.push(`Total Recorded Sales ($),${liveBaseline.totalRevenue.toFixed(2)}`);
    lines.push(`November Recorded Sales ($),${liveBaseline.novActualSales.toFixed(2)}`);
    lines.push(`Monthly Baseline Sales Used ($),${effectiveBaselineMonthly.toFixed(2)}`);
    lines.push(`Gross Margin (%),${effectiveGrossMarginPct.toFixed(1)}`);
    lines.push(`Monthly Overhead Expenses ($),${effectiveMonthlyOverhead.toFixed(2)}`);
    lines.push(`Monthly Potential Upside Base ($),${basePotentialMonthlyTotal.toFixed(2)}`);
    lines.push('');

    lines.push('12-MONTH INCOME FORECAST (NOVEMBER TO YEARLY)');
    lines.push(
      'Month,Seasonality Factor,Est. Bottles,Baseline Sales ($),Potential Sales ($),Total Projected Revenue ($),Production COGS ($),Gross Profit ($),Operating Expenses ($),Projected Net Income ($),Net Margin (%),Cumulative Net Income ($)'
    );
    monthlyRows.forEach((r) => {
      lines.push(
        [
          csvEscape(r.monthLabel),
          r.seasonalityFactor.toFixed(2),
          r.estimatedBottles,
          r.baselineSales.toFixed(2),
          r.potentialSales.toFixed(2),
          r.totalRevenue.toFixed(2),
          r.estimatedCogs.toFixed(2),
          r.grossProfit.toFixed(2),
          r.operatingExpenses.toFixed(2),
          r.netIncome.toFixed(2),
          r.netMarginPct.toFixed(1),
          r.cumulativeNetIncome.toFixed(2),
        ].join(',')
      );
    });
    const y1 = yearlyRows[0];
    lines.push(
      [
        'Year 1 Total (Nov-Oct)',
        '',
        y1.estimatedBottles,
        y1.baselineSales.toFixed(2),
        y1.potentialSales.toFixed(2),
        y1.totalRevenue.toFixed(2),
        y1.estimatedCogs.toFixed(2),
        y1.grossProfit.toFixed(2),
        y1.operatingExpenses.toFixed(2),
        y1.netIncome.toFixed(2),
        y1.netMarginPct.toFixed(1),
        y1.netIncome.toFixed(2),
      ].join(',')
    );
    lines.push('');

    lines.push('3-YEAR INCOME FORECAST PROJECTION');
    lines.push(
      'Year,Period,Est. Bottles,Baseline Sales ($),Potential Upside ($),Total Revenue ($),Production COGS ($),Gross Profit ($),Gross Margin (%),Operating Expenses ($),Net Income ($),Net Margin (%),Avg Monthly Revenue ($)'
    );
    yearlyRows.forEach((yr) => {
      lines.push(
        [
          yr.label,
          csvEscape(yr.period),
          yr.estimatedBottles,
          yr.baselineSales.toFixed(2),
          yr.potentialSales.toFixed(2),
          yr.totalRevenue.toFixed(2),
          yr.estimatedCogs.toFixed(2),
          yr.grossProfit.toFixed(2),
          yr.grossMarginPct.toFixed(1),
          yr.operatingExpenses.toFixed(2),
          yr.netIncome.toFixed(2),
          yr.netMarginPct.toFixed(1),
          yr.avgMonthlyRevenue.toFixed(2),
        ].join(',')
      );
    });
    lines.push(
      [
        '3-Year Cumulative Total',
        `Nov ${anchorNovYear} - Oct ${anchorNovYear + 3}`,
        threeYearTotals.estimatedBottles,
        threeYearTotals.baselineSales.toFixed(2),
        threeYearTotals.potentialSales.toFixed(2),
        threeYearTotals.totalRevenue.toFixed(2),
        threeYearTotals.estimatedCogs.toFixed(2),
        threeYearTotals.grossProfit.toFixed(2),
        threeYearTotals.grossMarginPct.toFixed(1),
        threeYearTotals.operatingExpenses.toFixed(2),
        threeYearTotals.netIncome.toFixed(2),
        threeYearTotals.netMarginPct.toFixed(1),
        (threeYearTotals.totalRevenue / 36).toFixed(2),
      ].join(',')
    );

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `renees-artisanal-income-forecast-${anchorNovYear}-${anchorNovYear + 3}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const hasMonthlyOverrides =
    Object.keys(assumptions.monthlyPotentialOverrides).length > 0 ||
    Object.keys(assumptions.monthlyOverheadOverrides).length > 0;

  return (
    <div id="printable-forecast" className="space-y-8">
      {/* Header & Export Actions */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
            <span>Financial Planning</span>
            <span aria-hidden="true">·</span>
            <span>Nov {anchorNovYear} – Oct {anchorNovYear + 1} Rolling Sheet</span>
            <span aria-hidden="true">·</span>
            <span>3-Year Outlook ({anchorNovYear}–{anchorNovYear + 3})</span>
            <span aria-hidden="true">·</span>
            <span className={user ? 'text-emerald-700 font-semibold' : 'text-stone-500'}>
              {user ? 'Cloud Synced' : 'Local Saved'}
            </span>
          </div>
          <h2 className="font-serif-brand text-2xl sm:text-3xl font-bold text-stone-900">
            Income Forecast &amp; 3-Year Sales Projection Sheet
          </h2>
          <p className="text-sm text-stone-600 max-w-3xl">
            Built directly from your recorded sales, sauce production costs, and expenses—combined with editable potential sales channels for November through Year 3.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleResetToLiveSales}
            className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Sync Live Sales</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="px-4 py-2 bg-amber-950 hover:bg-stone-900 text-amber-50 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-sm transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV Sheet</span>
          </button>
        </div>
      </div>

      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
          <div className="text-xs font-semibold text-stone-500">Your Live Baseline</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-numbers text-stone-900 tabular-nums">
            {formatCurrency(effectiveBaselineMonthly)}
            <span className="text-xs font-normal text-stone-500"> / mo</span>
          </div>
          <div className="mt-2 text-xs text-stone-500">
            {liveBaseline.scopedOrderCount} orders · {liveBaseline.totalBottles} bottles ·{' '}
            {liveBaseline.realizedGrossMarginPct.toFixed(1)}% avg margin
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
          <div className="text-xs font-semibold text-stone-500">
            November {anchorNovYear} Forecast
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono-numbers text-amber-900 tabular-nums">
            {formatCurrency(monthlyRows[0]?.totalRevenue || 0)}
          </div>
          <div className="mt-2 text-xs text-stone-500">
            Actual Nov MTD: {formatCurrency(liveBaseline.novActualSales)} · Net est:{' '}
            <span className="font-semibold text-emerald-700">
              {formatCurrency(monthlyRows[0]?.netIncome || 0)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
          <div className="text-xs font-semibold text-stone-500">
            Year 1 Total (Nov–Oct)
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono-numbers text-stone-900 tabular-nums">
            {formatCurrency(yearlyRows[0].totalRevenue)}
          </div>
          <div className="mt-2 text-xs text-stone-500">
            Est. {yearlyRows[0].estimatedBottles.toLocaleString()} bottles · Net:{' '}
            <span className="font-semibold text-emerald-700">
              {formatCurrency(yearlyRows[0].netIncome)} ({yearlyRows[0].netMarginPct}%)
            </span>
          </div>
        </div>

        <div className="bg-amber-950 text-amber-50 rounded-2xl border border-amber-900 p-5 shadow-sm">
          <div className="text-xs font-semibold text-amber-300">
            3-Year Projected Revenue
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono-numbers text-white tabular-nums">
            {formatCurrency(threeYearTotals.totalRevenue)}
          </div>
          <div className="mt-2 text-xs text-amber-200">
            3-Yr Net Income:{' '}
            <span className="font-semibold text-emerald-300">
              {formatCurrency(threeYearTotals.netIncome)} ({threeYearTotals.netMarginPct.toFixed(1)}%)
            </span>
          </div>
        </div>
      </div>

      {/* Controls & Assumptions Workbench (Your Data + Potential Data) */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-stone-200">
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              01. Actual Sales Baseline &amp; Potential Sales Drivers
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Choose a scenario or customize monthly baselines, potential new channels, and growth assumptions. All changes update the sheet live.
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {/* Order Scope Toggle */}
            <div className="inline-flex items-center p-1 bg-stone-100 rounded-xl border border-stone-200 text-xs">
              <button
                type="button"
                onClick={() =>
                  setAssumptions((prev) => ({ ...prev, orderScope: 'all_active' }))
                }
                className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition ${
                  assumptions.orderScope === 'all_active'
                    ? 'bg-white text-stone-900 shadow-xs font-semibold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                All Booked ({liveBaseline.allNonCancelledCount})
              </button>
              <button
                type="button"
                onClick={() =>
                  setAssumptions((prev) => ({ ...prev, orderScope: 'fulfilled_only' }))
                }
                className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition ${
                  assumptions.orderScope === 'fulfilled_only'
                    ? 'bg-white text-stone-900 shadow-xs font-semibold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Fulfilled Only
              </button>
            </div>

            {/* Scenario Preset Buttons */}
            <div className="inline-flex items-center p-1 bg-stone-100 rounded-xl border border-stone-200 text-xs">
              {(['conservative', 'realistic', 'expansion'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyScenario(key)}
                  className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition ${
                    assumptions.scenario === key
                      ? 'bg-amber-950 text-amber-50 shadow-xs font-semibold'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {SCENARIO_PRESETS[key].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
          {/* Column A: From Your Actual Data */}
          <div className="space-y-3">
            <div className="text-xs font-bold text-stone-800">
              Your Recorded Sales &amp; Costs
            </div>
            <div>
              <label className="block text-stone-600 font-medium mb-1">
                Monthly Baseline Sales ($){' '}
                <span className="text-stone-400">
                  (Live: {formatCurrency(liveBaseline.computedBaselineMonthly)})
                </span>
              </label>
              <input
                type="number"
                min={0}
                step={25}
                value={effectiveBaselineMonthly}
                onChange={(e) =>
                  updateCustomField(
                    'baselineMonthlySalesOverride',
                    Math.max(0, parseFloat(e.target.value) || 0)
                  )
                }
                className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
              />
            </div>

            <div>
              <label className="block text-stone-600 font-medium mb-1">
                Realized Gross Margin (%){' '}
                <span className="text-stone-400">
                  (Live: {liveBaseline.realizedGrossMarginPct}%)
                </span>
              </label>
              <input
                type="number"
                min={5}
                max={95}
                step={0.5}
                value={effectiveGrossMarginPct}
                onChange={(e) =>
                  updateCustomField(
                    'grossMarginOverride',
                    Math.min(95, Math.max(5, parseFloat(e.target.value) || 0))
                  )
                }
                className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
              />
            </div>

            <div>
              <label className="block text-stone-600 font-medium mb-1">
                Monthly Operating Overhead ($){' '}
                <span className="text-stone-400">
                  (Logged: {formatCurrency(liveBaseline.totalLoggedExpenses)})
                </span>
              </label>
              <input
                type="number"
                min={0}
                step={25}
                value={effectiveMonthlyOverhead}
                onChange={(e) =>
                  updateCustomField(
                    'monthlyOverheadOverride',
                    Math.max(0, parseFloat(e.target.value) || 0)
                  )
                }
                className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
              />
            </div>
          </div>

          {/* Column B: Potential New Sales Channels */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-stone-800">
                Potential Monthly Sales Channels
              </span>
              <span className="font-mono-numbers font-bold text-amber-800">
                +{formatCurrency(basePotentialMonthlyTotal)}/mo
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  Farmers Markets ($/mo)
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={assumptions.potentialMarketRevenue}
                  onChange={(e) =>
                    updateCustomField(
                      'potentialMarketRevenue',
                      Math.max(0, parseFloat(e.target.value) || 0)
                    )
                  }
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
                />
              </div>

              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  New Wholesale ($/mo)
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={assumptions.potentialWholesaleRevenue}
                  onChange={(e) =>
                    updateCustomField(
                      'potentialWholesaleRevenue',
                      Math.max(0, parseFloat(e.target.value) || 0)
                    )
                  }
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
                />
              </div>

              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  250 ml / 500 ml &amp; Trio Upsells ($/mo)
                </label>
                <input
                  type="number"
                  min={0}
                  step={25}
                  value={assumptions.potentialBundle250Revenue}
                  onChange={(e) =>
                    updateCustomField(
                      'potentialBundle250Revenue',
                      Math.max(0, parseFloat(e.target.value) || 0)
                    )
                  }
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
                />
              </div>

              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  Online / Direct ($/mo)
                </label>
                <input
                  type="number"
                  min={0}
                  step={25}
                  value={assumptions.potentialOnlineRevenue}
                  onChange={(e) =>
                    updateCustomField(
                      'potentialOnlineRevenue',
                      Math.max(0, parseFloat(e.target.value) || 0)
                    )
                  }
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
                />
              </div>
            </div>
          </div>

          {/* Column C: Growth & Seasonality Multipliers */}
          <div className="space-y-3">
            <div className="text-xs font-bold text-stone-800">
              Seasonality &amp; 3-Year Growth Rates
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  Nov–Dec Holiday Lift (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  step={5}
                  value={assumptions.holidayLiftPct}
                  onChange={(e) =>
                    updateCustomField(
                      'holidayLiftPct',
                      Math.max(0, parseFloat(e.target.value) || 0)
                    )
                  }
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
                />
              </div>

              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  Year 1 Monthly Growth (%)
                </label>
                <input
                  type="number"
                  min={-20}
                  max={50}
                  step={0.5}
                  value={assumptions.year1MonthlyGrowthPct}
                  onChange={(e) =>
                    updateCustomField(
                      'year1MonthlyGrowthPct',
                      parseFloat(e.target.value) || 0
                    )
                  }
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
                />
              </div>

              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  Year 2 Annual Growth (%)
                </label>
                <input
                  type="number"
                  min={-50}
                  max={300}
                  step={5}
                  value={assumptions.year2AnnualGrowthPct}
                  onChange={(e) =>
                    updateCustomField(
                      'year2AnnualGrowthPct',
                      parseFloat(e.target.value) || 0
                    )
                  }
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
                />
              </div>

              <div>
                <label className="block text-stone-600 font-medium mb-1">
                  Year 3 Annual Growth (%)
                </label>
                <input
                  type="number"
                  min={-50}
                  max={300}
                  step={5}
                  value={assumptions.year3AnnualGrowthPct}
                  onChange={(e) =>
                    updateCustomField(
                      'year3AnnualGrowthPct',
                      parseFloat(e.target.value) || 0
                    )
                  }
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive D3 Chart Section */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              02. Revenue &amp; Net Income Trajectory
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              {chartMode === 'monthly_12'
                ? `Stacked monthly revenue (Baseline + Potential Upside) vs. Net Income from Nov ${anchorNovYear} to Oct ${anchorNovYear + 1}.`
                : `Comparison of Total Revenue, Gross Profit, and Net Income across Year 1, Year 2, and Year 3.`}
            </p>
          </div>

          <div className="no-print inline-flex items-center p-1 bg-stone-100 rounded-xl border border-stone-200 text-xs self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setChartMode('monthly_12')}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition ${
                chartMode === 'monthly_12'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              12-Month (Nov–Oct)
            </button>
            <button
              type="button"
              onClick={() => setChartMode('three_year')}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition ${
                chartMode === 'three_year'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              3-Year Outlook
            </button>
          </div>
        </div>

        {/* Legend & Live Hover Detail */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs border-y border-stone-100 py-2.5">
          {chartMode === 'monthly_12' ? (
            <div className="flex flex-wrap items-center gap-4 text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-amber-700 inline-block" />
                Baseline Sales (Your Data)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-amber-500 inline-block" />
                Potential Sales Upside
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-emerald-700 inline-block" />
                Net Income
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4 text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-amber-700 inline-block" />
                Total Projected Revenue
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-amber-500 inline-block" />
                Gross Profit
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-emerald-700 inline-block" />
                Net Income
              </span>
            </div>
          )}

          <div className="font-mono-numbers text-stone-700 tabular-nums">
            {chartMode === 'monthly_12' && hoveredMonthly ? (
              <span>
                <strong>{hoveredMonthly.monthLabel}:</strong> Total{' '}
                {formatCurrency(hoveredMonthly.totalRevenue)} · Net{' '}
                <strong className="text-emerald-700">
                  {formatCurrency(hoveredMonthly.netIncome)}
                </strong>{' '}
                ({hoveredMonthly.estimatedBottles} btls)
              </span>
            ) : chartMode === 'three_year' && hoveredYearly ? (
              <span>
                <strong>
                  {hoveredYearly.label} ({hoveredYearly.period}):
                </strong>{' '}
                Rev {formatCurrency(hoveredYearly.totalRevenue)} · Net{' '}
                <strong className="text-emerald-700">
                  {formatCurrency(hoveredYearly.netIncome)}
                </strong>
              </span>
            ) : (
              <span className="text-stone-400">Hover bars to inspect period totals</span>
            )}
          </div>
        </div>

        <div ref={chartContainerRef} className="w-full overflow-hidden">
          <svg ref={chartSvgRef} className="w-full block" />
        </div>
      </div>

      {/* 12-Month Rolling Projection Sheet (Nov -> Yearly) */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              03. November to Yearly Income Forecast Sheet (Year 1: Nov {anchorNovYear} – Oct {anchorNovYear + 1})
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              You can directly edit any month&apos;s Potential Upside ($) or Overhead ($) cell below to model special market events or wholesale launches.
            </p>
          </div>
          {hasMonthlyOverrides && (
            <button
              type="button"
              onClick={() =>
                setAssumptions((prev) => ({
                  ...prev,
                  monthlyPotentialOverrides: {},
                  monthlyOverheadOverrides: {},
                }))
              }
              className="no-print text-xs font-semibold text-amber-800 hover:text-amber-950 cursor-pointer self-start sm:self-auto"
            >
              Clear Manual Cell Edits
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500 font-semibold">
                <th className="py-2.5 px-2.5">Month</th>
                <th className="py-2.5 px-2.5 text-right">Est. Bottles</th>
                <th className="py-2.5 px-2.5 text-right">Baseline Sales</th>
                <th className="py-2.5 px-2.5 text-right">Potential Upside</th>
                <th className="py-2.5 px-2.5 text-right">Total Revenue</th>
                <th className="py-2.5 px-2.5 text-right">Prod. COGS</th>
                <th className="py-2.5 px-2.5 text-right">Gross Profit</th>
                <th className="py-2.5 px-2.5 text-right">Overhead</th>
                <th className="py-2.5 px-2.5 text-right">Net Income</th>
                <th className="py-2.5 px-2.5 text-right">Cumulative Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 font-mono-numbers tabular-nums">
              {monthlyRows.map((row) => (
                <tr
                  key={row.monthKey}
                  className={
                    row.isNovemberCurrent
                      ? 'bg-amber-50/50 hover:bg-amber-50'
                      : 'hover:bg-stone-50/80'
                  }
                >
                  <td className="py-2.5 px-2.5 font-sans">
                    <div className="font-semibold text-stone-900">{row.monthLabel}</div>
                    <div className="text-[11px] text-stone-500">
                      {row.isNovemberCurrent
                        ? `Actual MTD: ${formatCurrency(row.actualSales)}`
                        : row.seasonalityFactor > 1.1
                        ? `Holiday +${assumptions.holidayLiftPct}%`
                        : row.seasonalityFactor > 1
                        ? 'Summer +8%'
                        : 'Standard'}
                    </div>
                  </td>
                  <td className="py-2.5 px-2.5 text-right text-stone-700">
                    {row.estimatedBottles}
                  </td>
                  <td className="py-2.5 px-2.5 text-right text-stone-800">
                    {formatCurrency(row.baselineSales)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right">
                    <input
                      type="number"
                      min={0}
                      step={25}
                      aria-label={`Potential sales for ${row.monthLabel}`}
                      value={row.potentialSales}
                      onChange={(e) => {
                        const val = Math.max(0, parseFloat(e.target.value) || 0);
                        setAssumptions((prev) => ({
                          ...prev,
                          scenario: 'custom',
                          monthlyPotentialOverrides: {
                            ...prev.monthlyPotentialOverrides,
                            [row.index]: val,
                          },
                        }));
                      }}
                      className="w-24 text-right px-2 py-1 bg-stone-50 hover:bg-white focus:bg-white border border-stone-200 focus:border-amber-600 rounded font-mono-numbers text-amber-900 font-semibold"
                    />
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-bold text-stone-900">
                    {formatCurrency(row.totalRevenue)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right text-stone-600">
                    {formatCurrency(row.estimatedCogs)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-semibold text-stone-800">
                    {formatCurrency(row.grossProfit)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right">
                    <input
                      type="number"
                      min={0}
                      step={25}
                      aria-label={`Operating overhead for ${row.monthLabel}`}
                      value={row.operatingExpenses}
                      onChange={(e) => {
                        const val = Math.max(0, parseFloat(e.target.value) || 0);
                        setAssumptions((prev) => ({
                          ...prev,
                          scenario: 'custom',
                          monthlyOverheadOverrides: {
                            ...prev.monthlyOverheadOverrides,
                            [row.index]: val,
                          },
                        }));
                      }}
                      className="w-22 text-right px-2 py-1 bg-stone-50 hover:bg-white focus:bg-white border border-stone-200 focus:border-amber-600 rounded font-mono-numbers text-stone-700"
                    />
                  </td>
                  <td
                    className={`py-2.5 px-2.5 text-right font-bold ${
                      row.netIncome >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatCurrency(row.netIncome)}
                  </td>
                  <td
                    className={`py-2.5 px-2.5 text-right font-semibold ${
                      row.cumulativeNetIncome >= 0 ? 'text-emerald-800' : 'text-red-700'
                    }`}
                  >
                    {formatCurrency(row.cumulativeNetIncome)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-stone-300 bg-stone-100/80 font-mono-numbers tabular-nums font-bold text-stone-900">
                <td className="py-3 px-2.5 font-sans">Year 1 Total (12 Months)</td>
                <td className="py-3 px-2.5 text-right">
                  {yearlyRows[0].estimatedBottles.toLocaleString()}
                </td>
                <td className="py-3 px-2.5 text-right">
                  {formatCurrency(yearlyRows[0].baselineSales)}
                </td>
                <td className="py-3 px-2.5 text-right text-amber-900">
                  {formatCurrency(yearlyRows[0].potentialSales)}
                </td>
                <td className="py-3 px-2.5 text-right">
                  {formatCurrency(yearlyRows[0].totalRevenue)}
                </td>
                <td className="py-3 px-2.5 text-right text-stone-700">
                  {formatCurrency(yearlyRows[0].estimatedCogs)}
                </td>
                <td className="py-3 px-2.5 text-right">
                  {formatCurrency(yearlyRows[0].grossProfit)}
                </td>
                <td className="py-3 px-2.5 text-right text-stone-700">
                  {formatCurrency(yearlyRows[0].operatingExpenses)}
                </td>
                <td
                  className={`py-3 px-2.5 text-right ${
                    yearlyRows[0].netIncome >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatCurrency(yearlyRows[0].netIncome)}
                </td>
                <td className="py-3 px-2.5 text-right text-stone-600">
                  {yearlyRows[0].netMarginPct}% net
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 3-Year Pro-Forma Income Projection Table */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm space-y-4">
        <div>
          <h3 className="font-serif-brand text-lg font-bold text-stone-900">
            04. 3-Year Potential Sales &amp; Net Income Projection ({anchorNovYear}–{anchorNovYear + 3})
          </h3>
          <p className="text-xs text-stone-500 mt-0.5">
            Annualized profit &amp; loss outlook applying Year 2 (+{assumptions.year2AnnualGrowthPct}%) and Year 3 (+{assumptions.year3AnnualGrowthPct}%) expansion rates with +15%/yr operational capacity overhead.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500 font-semibold">
                <th className="py-2.5 px-3">Projection Year</th>
                <th className="py-2.5 px-3 text-right">Est. Bottles</th>
                <th className="py-2.5 px-3 text-right">Baseline Revenue</th>
                <th className="py-2.5 px-3 text-right">Potential Upside</th>
                <th className="py-2.5 px-3 text-right">Total Revenue</th>
                <th className="py-2.5 px-3 text-right">Avg / Month</th>
                <th className="py-2.5 px-3 text-right">Prod. COGS</th>
                <th className="py-2.5 px-3 text-right">Gross Profit</th>
                <th className="py-2.5 px-3 text-right">Overhead</th>
                <th className="py-2.5 px-3 text-right">Net Income</th>
                <th className="py-2.5 px-3 text-right">Net Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 font-mono-numbers tabular-nums">
              {yearlyRows.map((yr) => (
                <tr key={yr.yearNumber} className="hover:bg-stone-50/80">
                  <td className="py-3 px-3 font-sans">
                    <div className="font-bold text-stone-900">{yr.label}</div>
                    <div className="text-[11px] text-stone-500">{yr.period}</div>
                  </td>
                  <td className="py-3 px-3 text-right text-stone-700">
                    {yr.estimatedBottles.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right text-stone-800">
                    {formatCurrency(yr.baselineSales)}
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-amber-900">
                    {formatCurrency(yr.potentialSales)}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-stone-900">
                    {formatCurrency(yr.totalRevenue)}
                  </td>
                  <td className="py-3 px-3 text-right text-stone-600">
                    {formatCurrency(yr.avgMonthlyRevenue)}
                  </td>
                  <td className="py-3 px-3 text-right text-stone-600">
                    {formatCurrency(yr.estimatedCogs)}
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-stone-800">
                    {formatCurrency(yr.grossProfit)}
                  </td>
                  <td className="py-3 px-3 text-right text-stone-600">
                    {formatCurrency(yr.operatingExpenses)}
                  </td>
                  <td
                    className={`py-3 px-3 text-right font-bold ${
                      yr.netIncome >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatCurrency(yr.netIncome)}
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-stone-700">
                    {yr.netMarginPct}%
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-stone-300 bg-amber-950 text-amber-50 font-mono-numbers tabular-nums font-bold">
                <td className="py-3 px-3 font-sans">3-Year Cumulative</td>
                <td className="py-3 px-3 text-right">
                  {threeYearTotals.estimatedBottles.toLocaleString()}
                </td>
                <td className="py-3 px-3 text-right">
                  {formatCurrency(threeYearTotals.baselineSales)}
                </td>
                <td className="py-3 px-3 text-right text-amber-300">
                  {formatCurrency(threeYearTotals.potentialSales)}
                </td>
                <td className="py-3 px-3 text-right text-white">
                  {formatCurrency(threeYearTotals.totalRevenue)}
                </td>
                <td className="py-3 px-3 text-right text-amber-200">
                  {formatCurrency(threeYearTotals.totalRevenue / 36)}
                </td>
                <td className="py-3 px-3 text-right text-stone-300">
                  {formatCurrency(threeYearTotals.estimatedCogs)}
                </td>
                <td className="py-3 px-3 text-right text-white">
                  {formatCurrency(threeYearTotals.grossProfit)}
                </td>
                <td className="py-3 px-3 text-right text-stone-300">
                  {formatCurrency(threeYearTotals.operatingExpenses)}
                </td>
                <td
                  className={`py-3 px-3 text-right ${
                    threeYearTotals.netIncome >= 0 ? 'text-emerald-300' : 'text-red-300'
                  }`}
                >
                  {formatCurrency(threeYearTotals.netIncome)}
                </td>
                <td className="py-3 px-3 text-right text-emerald-300">
                  {threeYearTotals.netMarginPct.toFixed(1)}%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
