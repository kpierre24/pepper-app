import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Download, Printer, RotateCcw, FileText } from 'lucide-react';
import { useApp } from '../context/AppContext';

type CashFlowScenario = 'conservative' | 'realistic' | 'expansion' | 'custom';
type CashFlowRowKey =
  | 'cashSales'
  | 'receivablesCollected'
  | 'otherCashReceived'
  | 'salariesWages'
  | 'rentMortgage'
  | 'utilities'
  | 'operatingSupplies'
  | 'officeSupplies'
  | 'loanPayments'
  | 'vehicleTransport'
  | 'purchaseOfAssets'
  | 'otherCashDisbursed';

interface CashFlowConfig {
  scenario: CashFlowScenario;
  startingCashBalance: number;
  baseMonthlySalesOverride: number | null;
  potentialMonthlyUpside: number;
  creditSalesSharePct: number; // % of sales collected next month as receivables
  holidayLiftPct: number; // Nov-Dec boost
  y1MonthlyGrowthPct: number;
  y2AnnualGrowthPct: number;
  y3AnnualGrowthPct: number;
  // Base monthly disbursement defaults (auto-seeded from live costs/expenses where available)
  monthlySalaries: number;
  monthlyRent: number;
  monthlyUtilitiesOverride: number | null;
  cogsSuppliesRatioPct: number; // % of total sales spent on peppers, bottles, caps, labels & spices
  monthlyOfficeSupplies: number;
  monthlyLoanPayments: number;
  monthlyVehicleTransportOverride: number | null;
  monthlyAssetPurchaseDefault: number;
  monthlyOtherDisbursedOverride: number | null;
  // Cell-level manual overrides keyed by `${monthIndex}:${rowKey}` (monthIndex 0..35)
  cellOverrides: Record<string, number>;
  // Editable NB. Assumptions notes
  assumptionNotes: Partial<Record<CashFlowRowKey, string>>;
}

interface CashFlowMonth {
  monthIndex: number; // 0..35
  yearIndex: 1 | 2 | 3;
  monthInYear: number; // 0..11
  monthLabel: string; // e.g. "Nov 26"
  fullLabel: string; // e.g. "November 2026"
  // Cash Received (a..c -> d)
  cashSales: number; // a
  receivablesCollected: number; // b
  otherCashReceived: number; // c
  totalCashAvailable: number; // d = a + b + c
  // Cash Disbursed (e..m -> n)
  salariesWages: number; // e
  rentMortgage: number; // f
  utilities: number; // g
  operatingSupplies: number; // h
  officeSupplies: number; // i
  loanPayments: number; // j
  vehicleTransport: number; // k
  purchaseOfAssets: number; // l
  otherCashDisbursed: number; // m
  totalCashDisbursements: number; // n = sum(e..m)
  // Cash Position (o..q)
  openingBalance: number; // o
  netCashFlow: number; // p = d - n
  endOfMonthBalance: number; // q = o + p
}

interface CashFlowYearSummary {
  yearIndex: 1 | 2 | 3;
  yearEndingLabel: string;
  periodLabel: string;
  months: CashFlowMonth[];
  totals: {
    cashSales: number;
    receivablesCollected: number;
    otherCashReceived: number;
    totalCashAvailable: number;
    salariesWages: number;
    rentMortgage: number;
    utilities: number;
    operatingSupplies: number;
    officeSupplies: number;
    loanPayments: number;
    vehicleTransport: number;
    purchaseOfAssets: number;
    otherCashDisbursed: number;
    totalCashDisbursements: number;
    openingBalance: number;
    netCashFlow: number;
    endingBalance: number;
  };
}

const STORAGE_KEY = 'reneas_artisanal_projected_cashflow_v1';
const TEMPLATE_PDF_URL = '/assets/aistudio/Projected-Cash-Flow_50af75a6.pdf';

const SCENARIO_PRESETS: Record<
  Exclude<CashFlowScenario, 'custom'>,
  {
    label: string;
    potentialMonthlyUpside: number;
    holidayLiftPct: number;
    y1MonthlyGrowthPct: number;
    y2AnnualGrowthPct: number;
    y3AnnualGrowthPct: number;
  }
> = {
  conservative: {
    label: 'Conservative',
    potentialMonthlyUpside: 600,
    holidayLiftPct: 15,
    y1MonthlyGrowthPct: 2.0,
    y2AnnualGrowthPct: 20,
    y3AnnualGrowthPct: 25,
  },
  realistic: {
    label: 'Realistic Base',
    potentialMonthlyUpside: 1350,
    holidayLiftPct: 25,
    y1MonthlyGrowthPct: 4.0,
    y2AnnualGrowthPct: 35,
    y3AnnualGrowthPct: 40,
  },
  expansion: {
    label: 'Expansion',
    potentialMonthlyUpside: 2600,
    holidayLiftPct: 35,
    y1MonthlyGrowthPct: 6.0,
    y2AnnualGrowthPct: 55,
    y3AnnualGrowthPct: 60,
  },
};

const LINE_ITEMS: {
  code: string;
  key: CashFlowRowKey;
  label: string;
  section: 'received' | 'disbursed';
}[] = [
  { code: 'a', key: 'cashSales', label: 'Cash Sales', section: 'received' },
  { code: 'b', key: 'receivablesCollected', label: 'Receivables Collected', section: 'received' },
  { code: 'c', key: 'otherCashReceived', label: 'Other Cash Received', section: 'received' },
  { code: 'e', key: 'salariesWages', label: 'Salaries & Wages', section: 'disbursed' },
  { code: 'f', key: 'rentMortgage', label: 'Rent / Mortgage', section: 'disbursed' },
  { code: 'g', key: 'utilities', label: 'Utilities', section: 'disbursed' },
  {
    code: 'h',
    key: 'operatingSupplies',
    label: 'Operating Supplies & Stock Purchases',
    section: 'disbursed',
  },
  { code: 'i', key: 'officeSupplies', label: 'Office Supplies', section: 'disbursed' },
  { code: 'j', key: 'loanPayments', label: 'Loan Payments', section: 'disbursed' },
  { code: 'k', key: 'vehicleTransport', label: 'Vehicle / Transportation', section: 'disbursed' },
  { code: 'l', key: 'purchaseOfAssets', label: 'Purchase of Assets', section: 'disbursed' },
  { code: 'm', key: 'otherCashDisbursed', label: 'Other Cash Disbursed', section: 'disbursed' },
];

function fmtMoney(val: number): string {
  const abs = Math.abs(val);
  const str = abs.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  return val < 0 ? `-$${str}` : `$${str}`;
}

function fmtMoneyExact(val: number): string {
  const abs = Math.abs(val);
  const str = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return val < 0 ? `-$${str}` : `$${str}`;
}

function fmtCompact(val: number): string {
  if (Math.abs(val) >= 1000) {
    return `${val < 0 ? '-' : ''}$${(Math.abs(val) / 1000).toFixed(1)}k`;
  }
  return `${val < 0 ? '-' : ''}$${Math.round(Math.abs(val))}`;
}

function csvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const ProjectedCashFlowView: React.FC = () => {
  const {
    orders,
    products,
    expenses,
    user,
    cloudPlanningConfigs,
    savePlanningConfig,
  } = useApp();

  const anchorYear = useMemo(() => new Date().getFullYear(), []);
  const anchorMonth = 10; // November (0-indexed)

  // 1. Analyze live workspace orders, product unit costs & logged expenses
  const liveData = useMemo(() => {
    const nonCancelled = orders.filter((o) => o.status !== 'cancelled');

    let novPaidCashSales = 0;
    let novPendingSales = 0;
    let novOrderCount = 0;
    let priorOpenReceivables = 0;
    let priorPaidInNovReceivables = 0;
    let totalAllSales = 0;
    let totalAllCogs = 0;
    let totalCreditOrdersRevenue = 0;

    const monthSet = new Set<string>();

    nonCancelled.forEach((o) => {
      totalAllSales += o.total;
      totalAllCogs += o.totalProductionCost;

      if (o.paymentStatus === 'pending') {
        totalCreditOrdersRevenue += o.total;
      }

      const d = new Date(o.createdAt);
      if (Number.isNaN(d.getTime())) return;

      const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthSet.add(mKey);

      const isCurrentNov = d.getFullYear() === anchorYear && d.getMonth() === anchorMonth;
      const isBeforeCurrentNov =
        d.getFullYear() < anchorYear ||
        (d.getFullYear() === anchorYear && d.getMonth() < anchorMonth);

      if (isCurrentNov) {
        novOrderCount += 1;
        if (o.paymentStatus === 'paid' || o.paymentStatus === 'cod') {
          novPaidCashSales += o.total;
        } else {
          novPendingSales += o.total;
        }
      } else if (isBeforeCurrentNov) {
        if (o.paymentStatus === 'pending') {
          priorOpenReceivables += o.total;
        } else if (o.paymentStatus === 'paid' && o.paidAt) {
          const paidDate = new Date(o.paidAt);
          if (
            !Number.isNaN(paidDate.getTime()) &&
            paidDate.getFullYear() === anchorYear &&
            paidDate.getMonth() === anchorMonth
          ) {
            priorPaidInNovReceivables += o.total;
          }
        }
      }
    });

    const activeMonths = Math.max(1, monthSet.size);
    const avgMonthlySales = totalAllSales > 0 ? totalAllSales / activeMonths : 0;
    const novTotalSales = novPaidCashSales + novPendingSales;

    // Beginning monthly sales uses current month (November) if populated, or live active monthly average
    const baseMonthlySales = Number(Math.max(novTotalSales, avgMonthlySales, 0).toFixed(2));

    // Estimate non-labor operating supplies COGS ratio from product cost breakdown vs retail
    let catalogMaterialRatio = 26; // fallback %
    if (products.length > 0) {
      const avgRatio =
        products.reduce((sum, p) => {
          const matCost =
            p.costBreakdown.peppers +
            p.costBreakdown.bottleAndCap +
            p.costBreakdown.label +
            p.costBreakdown.vinegarAndSpices;
          return sum + (p.retailPrice > 0 ? (matCost / p.retailPrice) * 100 : 25);
        }, 0) / products.length;
      catalogMaterialRatio = avgRatio;
    }

    const realizedCogsRatio =
      totalAllSales > 0 ? Math.min(75, Math.max(10, (totalAllCogs / totalAllSales) * 100)) : catalogMaterialRatio;

    const observedCreditShare =
      totalAllSales > 0 ? Math.round((totalCreditOrdersRevenue / totalAllSales) * 100) : 25;

    // Expense category averages per month
    const expMonths = Math.max(
      1,
      new Set(expenses.map((e) => e.date?.slice(0, 7)).filter(Boolean)).size
    );
    const sumCat = (cats: string[]) =>
      expenses
        .filter((e) => cats.includes(e.category))
        .reduce((s, e) => s + e.amount, 0) / expMonths;

    const loggedUtilities = sumCat(['kitchen_utilities']);
    const loggedTransport = sumCat(['delivery_fuel']);
    const loggedOther = sumCat(['market_fees', 'marketing', 'other']);
    const loggedSupplies = sumCat(['ingredients_bulk', 'packaging_labels']);

    return {
      nonCancelledCount: nonCancelled.length,
      novOrderCount,
      novPaidCashSales: Number(novPaidCashSales.toFixed(2)),
      novPendingSales: Number(novPendingSales.toFixed(2)),
      novTotalSales: Number(novTotalSales.toFixed(2)),
      priorOpenReceivables: Number((priorOpenReceivables + priorPaidInNovReceivables).toFixed(2)),
      totalAllSales: Number(totalAllSales.toFixed(2)),
      baseMonthlySales,
      materialCogsRatioPct: Number(
        ((realizedCogsRatio * 0.8 + catalogMaterialRatio * 0.2) * 0.85).toFixed(1)
      ),
      observedCreditShare: Math.min(60, Math.max(0, observedCreditShare)),
      monthlyUtilities: Number((loggedUtilities > 0 ? loggedUtilities : 85).toFixed(2)),
      monthlyTransport: Number((loggedTransport > 0 ? loggedTransport : 75).toFixed(2)),
      monthlyOther: Number((loggedOther > 0 ? loggedOther : 95).toFixed(2)),
      loggedSuppliesMonthly: Number(loggedSupplies.toFixed(2)),
    };
  }, [orders, products, expenses, anchorYear, anchorMonth]);

  const [config, setConfig] = useState<CashFlowConfig>(() => {
    const preset = SCENARIO_PRESETS.realistic;
    const defaults: CashFlowConfig = {
      scenario: 'realistic',
      startingCashBalance: 1500,
      baseMonthlySalesOverride: null,
      potentialMonthlyUpside: preset.potentialMonthlyUpside,
      creditSalesSharePct: 25,
      holidayLiftPct: preset.holidayLiftPct,
      y1MonthlyGrowthPct: preset.y1MonthlyGrowthPct,
      y2AnnualGrowthPct: preset.y2AnnualGrowthPct,
      y3AnnualGrowthPct: preset.y3AnnualGrowthPct,
      monthlySalaries: 300,
      monthlyRent: 0,
      monthlyUtilitiesOverride: null,
      cogsSuppliesRatioPct: 28,
      monthlyOfficeSupplies: 35,
      monthlyLoanPayments: 0,
      monthlyVehicleTransportOverride: null,
      monthlyAssetPurchaseDefault: 0,
      monthlyOtherDisbursedOverride: null,
      cellOverrides: {},
      assumptionNotes: {},
    };
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return { ...defaults, ...JSON.parse(saved) };
    } catch {
      // ignore invalid stored config
    }
    return defaults;
  });

  const lastCloudSerializedRef = useRef<string>('');
  const skipNextCloudSaveRef = useRef<boolean>(false);

  useEffect(() => {
    const cloudPayload = cloudPlanningConfigs.cashflow_3yr;
    if (!cloudPayload || typeof cloudPayload !== 'object') return;
    const incomingJson = JSON.stringify(cloudPayload);
    if (incomingJson === lastCloudSerializedRef.current) return;
    lastCloudSerializedRef.current = incomingJson;
    skipNextCloudSaveRef.current = true;
    setConfig((prev) => ({
      ...prev,
      ...(cloudPayload as Partial<CashFlowConfig>),
      cellOverrides:
        (cloudPayload as Partial<CashFlowConfig>).cellOverrides &&
        typeof (cloudPayload as Partial<CashFlowConfig>).cellOverrides === 'object'
          ? (cloudPayload as Partial<CashFlowConfig>).cellOverrides!
          : {},
      assumptionNotes:
        (cloudPayload as Partial<CashFlowConfig>).assumptionNotes &&
        typeof (cloudPayload as Partial<CashFlowConfig>).assumptionNotes === 'object'
          ? (cloudPayload as Partial<CashFlowConfig>).assumptionNotes!
          : {},
    }));
  }, [cloudPlanningConfigs.cashflow_3yr]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore storage errors
    }

    if (!user) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      const payload = config as unknown as Record<string, unknown>;
      lastCloudSerializedRef.current = JSON.stringify(payload);
      savePlanningConfig('cashflow_3yr', config.scenario, payload);
    }, 500);

    return () => window.clearTimeout(timer);
  }, [config, user, savePlanningConfig]);

  const [activeYear, setActiveYear] = useState<1 | 2 | 3>(1);
  const [chartScope, setChartScope] = useState<'active_year' | 'all_36'>('active_year');
  const [hoveredMonth, setHoveredMonth] = useState<CashFlowMonth | null>(null);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartSvgRef = useRef<SVGSVGElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(820);

  const effectiveBaseMonthlySales =
    config.baseMonthlySalesOverride !== null
      ? config.baseMonthlySalesOverride
      : liveData.baseMonthlySales;

  const effectiveUtilities =
    config.monthlyUtilitiesOverride !== null
      ? config.monthlyUtilitiesOverride
      : liveData.monthlyUtilities;

  const effectiveTransport =
    config.monthlyVehicleTransportOverride !== null
      ? config.monthlyVehicleTransportOverride
      : liveData.monthlyTransport;

  const effectiveOther =
    config.monthlyOtherDisbursedOverride !== null
      ? config.monthlyOtherDisbursedOverride
      : liveData.monthlyOther;

  // 2. Compute continuous 36-month projected cashflow (Nov 2026 -> Oct 2029)
  const { allMonths, years } = useMemo(() => {
    const months: CashFlowMonth[] = [];
    const creditRatio = Math.min(0.9, Math.max(0, config.creditSalesSharePct / 100));
    const suppliesRatio = Math.min(0.85, Math.max(0.05, config.cogsSuppliesRatioPct / 100));
    const holidayMult = 1 + config.holidayLiftPct / 100;
    const y1MonthlyRate = config.y1MonthlyGrowthPct / 100;

    // Track prior month's credit sales to become next month's Receivables Collected (b)
    let pendingReceivableFromPrevMonth = liveData.priorOpenReceivables;
    let runningBalance = config.startingCashBalance;

    for (let idx = 0; idx < 36; idx++) {
      const yearIndex = (Math.floor(idx / 12) + 1) as 1 | 2 | 3;
      const monthInYear = idx % 12;
      const d = new Date(anchorYear, anchorMonth + idx, 1);
      const calMonth = d.getMonth();
      const monthLabel = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      const fullLabel = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

      const isHoliday = calMonth === 10 || calMonth === 11;
      const isSummerMarket = calMonth >= 5 && calMonth <= 7;
      const seasonFactor = isHoliday ? holidayMult : isSummerMarket ? 1.08 : 1.0;

      // Compounding growth across Year 1 (monthly), Year 2 (annual), Year 3 (annual)
      const y1Progress = Math.min(idx, 11);
      const y1Factor = Math.pow(1 + y1MonthlyRate, y1Progress);
      const y2Factor = yearIndex >= 2 ? 1 + config.y2AnnualGrowthPct / 100 : 1;
      const y3Factor = yearIndex >= 3 ? 1 + config.y3AnnualGrowthPct / 100 : 1;
      const combinedGrowth = y1Factor * y2Factor * y3Factor;

      const totalProjectedMonthSales =
        idx === 0
          ? Math.max(liveData.novTotalSales, effectiveBaseMonthlySales) +
            config.potentialMonthlyUpside * seasonFactor
          : (effectiveBaseMonthlySales + config.potentialMonthlyUpside) *
            combinedGrowth *
            seasonFactor;

      // Month 0 (Nov 2026): honor actual cash sales collected so far if higher than formula
      const formulaCashSales =
        idx === 0 && liveData.novPaidCashSales > totalProjectedMonthSales * (1 - creditRatio)
          ? liveData.novPaidCashSales
          : totalProjectedMonthSales * (1 - creditRatio);

      const formulaReceivables = pendingReceivableFromPrevMonth;

      // Next month collects this month's credit/invoice portion
      const thisMonthCreditSales =
        idx === 0 && liveData.novPendingSales > 0
          ? Math.max(liveData.novPendingSales, totalProjectedMonthSales * creditRatio)
          : totalProjectedMonthSales * creditRatio;

      const getVal = (key: CashFlowRowKey, fallback: number): number => {
        const override = config.cellOverrides[`${idx}:${key}`];
        return override !== undefined ? override : Number(fallback.toFixed(2));
      };

      const scaleExp = yearIndex === 1 ? 1 : yearIndex === 2 ? 1.15 : 1.32;

      const cashSales = getVal('cashSales', formulaCashSales);
      const receivablesCollected = getVal('receivablesCollected', formulaReceivables);
      const otherCashReceived = getVal('otherCashReceived', 0);
      const totalCashAvailable = Number(
        (cashSales + receivablesCollected + otherCashReceived).toFixed(2)
      );

      // Update receivables pipeline based on total month revenue
      pendingReceivableFromPrevMonth = thisMonthCreditSales;

      const salariesWages = getVal(
        'salariesWages',
        config.monthlySalaries * (yearIndex === 1 ? 1 : yearIndex === 2 ? 1.25 : 1.5)
      );
      const rentMortgage = getVal('rentMortgage', config.monthlyRent * scaleExp);
      const utilities = getVal('utilities', effectiveUtilities * scaleExp);
      const baseSupplies =
        (cashSales + receivablesCollected) * suppliesRatio +
        (idx === 0 ? liveData.loggedSuppliesMonthly * 0.25 : 0);
      const operatingSupplies = getVal('operatingSupplies', baseSupplies);
      const officeSupplies = getVal('officeSupplies', config.monthlyOfficeSupplies * scaleExp);
      const loanPayments = getVal('loanPayments', config.monthlyLoanPayments);
      const vehicleTransport = getVal('vehicleTransport', effectiveTransport * scaleExp);
      const purchaseOfAssets = getVal('purchaseOfAssets', config.monthlyAssetPurchaseDefault);
      const otherCashDisbursed = getVal('otherCashDisbursed', effectiveOther * scaleExp);

      const totalCashDisbursements = Number(
        (
          salariesWages +
          rentMortgage +
          utilities +
          operatingSupplies +
          officeSupplies +
          loanPayments +
          vehicleTransport +
          purchaseOfAssets +
          otherCashDisbursed
        ).toFixed(2)
      );

      const openingBalance = Number(runningBalance.toFixed(2));
      const netCashFlow = Number((totalCashAvailable - totalCashDisbursements).toFixed(2));
      const endOfMonthBalance = Number((openingBalance + netCashFlow).toFixed(2));
      runningBalance = endOfMonthBalance;

      months.push({
        monthIndex: idx,
        yearIndex,
        monthInYear,
        monthLabel,
        fullLabel,
        cashSales,
        receivablesCollected,
        otherCashReceived,
        totalCashAvailable,
        salariesWages,
        rentMortgage,
        utilities,
        operatingSupplies,
        officeSupplies,
        loanPayments,
        vehicleTransport,
        purchaseOfAssets,
        otherCashDisbursed,
        totalCashDisbursements,
        openingBalance,
        netCashFlow,
        endOfMonthBalance,
      });
    }

    const yearSummaries: CashFlowYearSummary[] = ([1, 2, 3] as const).map((yr) => {
      const slice = months.filter((m) => m.yearIndex === yr);
      const startYr = anchorYear + (yr - 1);
      const sum = (k: keyof CashFlowMonth) =>
        Number(slice.reduce((acc, m) => acc + Number(m[k]), 0).toFixed(2));

      return {
        yearIndex: yr,
        yearEndingLabel: `October 31, ${startYr + 1}`,
        periodLabel: `Nov ${startYr} – Oct ${startYr + 1}`,
        months: slice,
        totals: {
          cashSales: sum('cashSales'),
          receivablesCollected: sum('receivablesCollected'),
          otherCashReceived: sum('otherCashReceived'),
          totalCashAvailable: sum('totalCashAvailable'),
          salariesWages: sum('salariesWages'),
          rentMortgage: sum('rentMortgage'),
          utilities: sum('utilities'),
          operatingSupplies: sum('operatingSupplies'),
          officeSupplies: sum('officeSupplies'),
          loanPayments: sum('loanPayments'),
          vehicleTransport: sum('vehicleTransport'),
          purchaseOfAssets: sum('purchaseOfAssets'),
          otherCashDisbursed: sum('otherCashDisbursed'),
          totalCashDisbursements: sum('totalCashDisbursements'),
          openingBalance: slice[0]?.openingBalance ?? 0,
          netCashFlow: sum('netCashFlow'),
          endingBalance: slice[slice.length - 1]?.endOfMonthBalance ?? 0,
        },
      };
    });

    return { allMonths: months, years: yearSummaries };
  }, [
    anchorYear,
    anchorMonth,
    config,
    liveData,
    effectiveBaseMonthlySales,
    effectiveUtilities,
    effectiveTransport,
    effectiveOther,
  ]);

  const activeYearData = years[activeYear - 1];

  // Default NB. Assumptions explanations (user can customize any row)
  const defaultAssumptions: Record<CashFlowRowKey, string> = useMemo(
    () => ({
      cashSales: `Begins with Nov ${anchorYear} sales baseline (${fmtMoneyExact(
        effectiveBaseMonthlySales
      )}/mo from live orders) + ${fmtMoneyExact(
        config.potentialMonthlyUpside
      )}/mo potential expansion, collecting ${
        100 - config.creditSalesSharePct
      }% immediately on retail/COD sales with +${config.holidayLiftPct}% Nov–Dec holiday lift and ${
        config.y1MonthlyGrowthPct
      }%/mo Year 1 growth.`,
      receivablesCollected: `Collects ${fmtMoneyExact(
        liveData.priorOpenReceivables
      )} in open pre-November invoices during Month 1, plus 30-day collection of ${
        config.creditSalesSharePct
      }% wholesale/invoiced orders from the prior month.`,
      otherCashReceived:
        'Capital injections, grants, or pop-up event stipends (currently $0 baseline; editable directly per month).',
      salariesWages: `Artisan kitchen prep, bottling, and fulfillment labor starting at ${fmtMoneyExact(
        config.monthlySalaries
      )}/mo in Year 1 and scaling with Year 2–3 batch volume.`,
      rentMortgage:
        config.monthlyRent > 0
          ? `Shared commercial kitchen / storage space lease at ${fmtMoneyExact(
              config.monthlyRent
            )}/mo.`
          : 'Home/cottage kitchen setup in Year 1 ($0); editable if moving to a commercial kitchen lease.',
      utilities: `Kitchen cooking gas, electricity, and cold storage seeded from logged expenses (${fmtMoneyExact(
        effectiveUtilities
      )}/mo).`,
      operatingSupplies: `Fresh Scotch Bonnets, ginger, pineapple, coconut cream, vinegar, spices, 125 ml, 250 ml & 500 ml glass bottles, caps, and labels estimated at ${config.cogsSuppliesRatioPct}% of monthly sales receipts.`,
      officeSupplies: `Shipping boxes, thermal packing slips, ink, and POS/receipt supplies at ${fmtMoneyExact(
        config.monthlyOfficeSupplies
      )}/mo.`,
      loanPayments:
        config.monthlyLoanPayments > 0
          ? `Fixed monthly small-business equipment/working-capital loan repayment of ${fmtMoneyExact(
              config.monthlyLoanPayments
            )}/mo.`
          : 'No active debt service ($0/mo); editable per month if financing equipment.',
      vehicleTransport: `Local delivery fuel, courier shipping, and market transport seeded from logged expenses (${fmtMoneyExact(
        effectiveTransport
      )}/mo).`,
      purchaseOfAssets:
        'One-time equipment upgrades (commercial kettles, pH meters, bottle labelers) — click any month cell in row (l) to schedule capex.',
      otherCashDisbursed: `Farmers market booth fees, promo tasting samples, and miscellaneous overhead seeded from logged expenses (${fmtMoneyExact(
        effectiveOther
      )}/mo).`,
    }),
    [
      anchorYear,
      effectiveBaseMonthlySales,
      config,
      liveData.priorOpenReceivables,
      effectiveUtilities,
      effectiveTransport,
      effectiveOther,
    ]
  );

  // Observe chart width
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

  // Render D3 Cash Flow Chart
  useEffect(() => {
    const svgEl = chartSvgRef.current;
    if (!svgEl) return;

    const data = chartScope === 'active_year' ? activeYearData.months : allMonths;
    const height = 270;
    const isCompact = containerWidth < 560;
    const margin = {
      top: 18,
      right: isCompact ? 16 : 24,
      bottom: 42,
      left: isCompact ? 48 : 62,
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

    const x = d3
      .scaleBand<string>()
      .domain(data.map((d) => d.monthLabel))
      .range([0, innerWidth])
      .padding(chartScope === 'all_36' ? 0.2 : 0.28);

    const maxVal =
      d3.max(data, (d) =>
        Math.max(d.totalCashAvailable, d.totalCashDisbursements, d.endOfMonthBalance)
      ) || 2000;
    const minVal = Math.min(0, d3.min(data, (d) => d.endOfMonthBalance) || 0);

    const y = d3
      .scaleLinear()
      .domain([minVal * 1.1, maxVal * 1.14])
      .nice()
      .range([innerHeight, 0]);

    // Gridlines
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

    // Y Axis
    g.append('g')
      .call(
        d3
          .axisLeft(y)
          .ticks(5)
          .tickFormat((d) => fmtCompact(Number(d)))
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

    // X Axis (thin ticks when showing 36 months)
    const tickValues =
      chartScope === 'all_36'
        ? data.filter((_, i) => i % 3 === 0).map((d) => d.monthLabel)
        : data.map((d) => d.monthLabel);

    g.append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(d3.axisBottom(x).tickValues(tickValues))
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
    const barW = Math.max(2, x.bandwidth() * 0.44);

    // Cash Inflows (d) bars
    g.selectAll('.bar-inflow')
      .data(data)
      .enter()
      .append('rect')
      .attr('x', (d) => x(d.monthLabel) ?? 0)
      .attr('y', (d) => y(d.totalCashAvailable))
      .attr('width', barW)
      .attr('height', (d) => Math.max(0, yZero - y(d.totalCashAvailable)))
      .attr('fill', '#d97706')
      .attr('rx', 2);

    // Cash Outflows (n) bars
    g.selectAll('.bar-outflow')
      .data(data)
      .enter()
      .append('rect')
      .attr('x', (d) => (x(d.monthLabel) ?? 0) + barW + 1)
      .attr('y', (d) => y(d.totalCashDisbursements))
      .attr('width', barW)
      .attr('height', (d) => Math.max(0, yZero - y(d.totalCashDisbursements)))
      .attr('fill', '#78716c')
      .attr('rx', 2);

    // Ending Cash Balance (q) line
    const balanceLine = d3
      .line<CashFlowMonth>()
      .x((d) => (x(d.monthLabel) ?? 0) + x.bandwidth() / 2)
      .y((d) => y(d.endOfMonthBalance))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', '#047857')
      .attr('stroke-width', 2.5)
      .attr('d', balanceLine);

    if (chartScope === 'active_year') {
      g.selectAll('.dot-balance')
        .data(data)
        .enter()
        .append('circle')
        .attr('cx', (d) => (x(d.monthLabel) ?? 0) + x.bandwidth() / 2)
        .attr('cy', (d) => y(d.endOfMonthBalance))
        .attr('r', 3.5)
        .attr('fill', '#ffffff')
        .attr('stroke', '#047857')
        .attr('stroke-width', 2);
    }

    // Hover zones
    g.selectAll('.hover-band')
      .data(data)
      .enter()
      .append('rect')
      .attr('x', (d) => x(d.monthLabel) ?? 0)
      .attr('y', 0)
      .attr('width', x.bandwidth())
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .style('cursor', 'pointer')
      .on('mouseenter', (_ev, d) => setHoveredMonth(d))
      .on('mouseleave', () => setHoveredMonth(null));
  }, [chartScope, activeYearData, allMonths, containerWidth]);

  // Handlers
  const applyScenario = (key: Exclude<CashFlowScenario, 'custom'>) => {
    const preset = SCENARIO_PRESETS[key];
    setConfig((prev) => ({
      ...prev,
      scenario: key,
      potentialMonthlyUpside: preset.potentialMonthlyUpside,
      holidayLiftPct: preset.holidayLiftPct,
      y1MonthlyGrowthPct: preset.y1MonthlyGrowthPct,
      y2AnnualGrowthPct: preset.y2AnnualGrowthPct,
      y3AnnualGrowthPct: preset.y3AnnualGrowthPct,
      cellOverrides: {},
    }));
  };

  const updateField = <K extends keyof CashFlowConfig>(field: K, value: CashFlowConfig[K]) => {
    setConfig((prev) => ({
      ...prev,
      scenario: 'custom',
      [field]: value,
    }));
  };

  const handleCellOverride = (monthIndex: number, key: CashFlowRowKey, rawVal: string) => {
    const val = Math.max(0, parseFloat(rawVal) || 0);
    setConfig((prev) => ({
      ...prev,
      scenario: 'custom',
      cellOverrides: {
        ...prev.cellOverrides,
        [`${monthIndex}:${key}`]: val,
      },
    }));
  };

  const handleResetToLive = () => {
    const preset = SCENARIO_PRESETS.realistic;
    setConfig({
      scenario: 'realistic',
      startingCashBalance: 1500,
      baseMonthlySalesOverride: null,
      potentialMonthlyUpside: preset.potentialMonthlyUpside,
      creditSalesSharePct: liveData.observedCreditShare || 25,
      holidayLiftPct: preset.holidayLiftPct,
      y1MonthlyGrowthPct: preset.y1MonthlyGrowthPct,
      y2AnnualGrowthPct: preset.y2AnnualGrowthPct,
      y3AnnualGrowthPct: preset.y3AnnualGrowthPct,
      monthlySalaries: 300,
      monthlyRent: 0,
      monthlyUtilitiesOverride: null,
      cogsSuppliesRatioPct: liveData.materialCogsRatioPct || 28,
      monthlyOfficeSupplies: 35,
      monthlyLoanPayments: 0,
      monthlyVehicleTransportOverride: null,
      monthlyAssetPurchaseDefault: 0,
      monthlyOtherDisbursedOverride: null,
      cellOverrides: {},
      assumptionNotes: {},
    });
  };

  const handleExportCSV = () => {
    const lines: string[] = [];
    lines.push("PROJECTED CASH FLOW STATEMENT - RENEE'S ARTISANAL (3-YEAR PROJECTION)");
    lines.push(`Generated,${csvCell(new Date().toISOString().split('T')[0])}`);
    lines.push(`Beginning Month,November ${anchorYear}`);
    lines.push('');

    years.forEach((yr) => {
      lines.push(`PROJECTED CASH FLOW STATEMENT - YEAR ${yr.yearIndex}`);
      lines.push(`For the Projected Year Ending,${csvCell(yr.yearEndingLabel)}`);
      lines.push(
        ['Line', 'Category', ...yr.months.map((m) => csvCell(m.monthLabel)), 'Year Total'].join(',')
      );

      lines.push(',CASH RECEIVED:');
      LINE_ITEMS.filter((l) => l.section === 'received').forEach((item) => {
        lines.push(
          [
            item.code,
            csvCell(item.label),
            ...yr.months.map((m) => m[item.key].toFixed(2)),
            yr.totals[item.key].toFixed(2),
          ].join(',')
        );
      });
      lines.push(
        [
          'd',
          'Total Cash Available [Sum (a) to (c)]',
          ...yr.months.map((m) => m.totalCashAvailable.toFixed(2)),
          yr.totals.totalCashAvailable.toFixed(2),
        ].join(',')
      );

      lines.push(',CASH DISBURSED:');
      LINE_ITEMS.filter((l) => l.section === 'disbursed').forEach((item) => {
        lines.push(
          [
            item.code,
            csvCell(item.label),
            ...yr.months.map((m) => m[item.key].toFixed(2)),
            yr.totals[item.key].toFixed(2),
          ].join(',')
        );
      });
      lines.push(
        [
          'n',
          'Total Cash Disbursements [Sum (e) to (m)]',
          ...yr.months.map((m) => m.totalCashDisbursements.toFixed(2)),
          yr.totals.totalCashDisbursements.toFixed(2),
        ].join(',')
      );

      lines.push(',CASH POSITION:');
      lines.push(
        [
          'o',
          'Opening balance',
          ...yr.months.map((m) => m.openingBalance.toFixed(2)),
          yr.totals.openingBalance.toFixed(2),
        ].join(',')
      );
      lines.push(
        [
          'p',
          'Net cash flow [(d) minus (n)]',
          ...yr.months.map((m) => m.netCashFlow.toFixed(2)),
          yr.totals.netCashFlow.toFixed(2),
        ].join(',')
      );
      lines.push(
        [
          'q',
          'End of Month Balance [(o) plus (p)]',
          ...yr.months.map((m) => m.endOfMonthBalance.toFixed(2)),
          yr.totals.endingBalance.toFixed(2),
        ].join(',')
      );
      lines.push('');
    });

    lines.push('NB. ASSUMPTIONS FOR EACH LINE ITEM');
    lines.push('Line Item,Assumption');
    LINE_ITEMS.forEach((item) => {
      const note = config.assumptionNotes[item.key] ?? defaultAssumptions[item.key];
      lines.push(`${csvCell(item.label)},${csvCell(note)}`);
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `renees-artisanal-projected-cashflow-3yr-${anchorYear}-${anchorYear + 3}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const cellOverrideCount = Object.keys(config.cellOverrides).length;

  return (
    <div id="printable-cashflow" className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
            <span>Projected Cashflow Statement</span>
            <span aria-hidden="true">·</span>
            <span>Beginning November {anchorYear}</span>
            <span aria-hidden="true">·</span>
            <span>36-Month Continuous Cash Position</span>
            <span aria-hidden="true">·</span>
            <span className={user ? 'text-emerald-700 font-semibold' : 'text-stone-500'}>
              {user ? 'Cloud Synced' : 'Local Saved'}
            </span>
          </div>
          <h2 className="font-serif-brand text-2xl sm:text-3xl font-bold text-stone-900">
            3-Year Projected Cash Flow Statement
          </h2>
          <p className="text-sm text-stone-600 max-w-3xl">
            Formatted directly from your uploaded Projected Cashflow template (lines a–q and assumptions), starting with your November sales and open receivables.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <a
            href={TEMPLATE_PDF_URL}
            download="Projected-Cash-Flow-Template.pdf"
            className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Template PDF</span>
          </a>
          <button
            type="button"
            onClick={handleResetToLive}
            className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Sync Live Sales</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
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
            <span>Export 3-Yr CSV</span>
          </button>
        </div>
      </div>

      {/* 3-Year Cash Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
          <div className="text-xs font-semibold text-stone-500">
            Month 1 (Nov {anchorYear}) Opening &amp; Sales
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono-numbers text-stone-900 tabular-nums">
            {fmtMoneyExact(years[0].months[0].totalCashAvailable)}
          </div>
          <div className="mt-1.5 text-xs text-stone-500">
            Nov actual: {fmtMoneyExact(liveData.novTotalSales)} · Open receivables:{' '}
            {fmtMoneyExact(liveData.priorOpenReceivables)}
          </div>
        </div>

        {years.map((yr) => (
          <div
            key={yr.yearIndex}
            onClick={() => setActiveYear(yr.yearIndex)}
            className={`rounded-2xl border p-5 shadow-sm cursor-pointer transition ${
              activeYear === yr.yearIndex
                ? 'bg-amber-950 text-amber-50 border-amber-900'
                : 'bg-white text-stone-900 border-stone-200 hover:border-amber-400'
            }`}
          >
            <div
              className={`text-xs font-semibold ${
                activeYear === yr.yearIndex ? 'text-amber-300' : 'text-stone-500'
              }`}
            >
              Year {yr.yearIndex} Ending Cash ({yr.periodLabel})
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono-numbers tabular-nums">
              {fmtMoneyExact(yr.totals.endingBalance)}
            </div>
            <div
              className={`mt-1.5 text-xs ${
                activeYear === yr.yearIndex ? 'text-amber-200' : 'text-stone-500'
              }`}
            >
              In: {fmtMoney(yr.totals.totalCashAvailable)} · Out:{' '}
              {fmtMoney(yr.totals.totalCashDisbursements)}
            </div>
          </div>
        ))}
      </div>

      {/* Interactive Drivers Panel */}
      <div className="no-print bg-white rounded-2xl border border-stone-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-stone-200">
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              Cash Flow Drivers &amp; Live Business Inputs
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Adjust starting cash, sales expansion, wholesale payment terms, and operating expenses—or edit individual month cells directly in the statement below.
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-stone-100 rounded-xl border border-stone-200 text-xs self-start md:self-auto">
            {(['conservative', 'realistic', 'expansion'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => applyScenario(key)}
                className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition ${
                  config.scenario === key
                    ? 'bg-amber-950 text-amber-50 shadow-xs font-semibold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {SCENARIO_PRESETS[key].label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div>
            <label className="block text-stone-600 font-medium mb-1">Opening Cash Nov ($)</label>
            <input
              type="number"
              step={100}
              value={config.startingCashBalance}
              onChange={(e) =>
                updateField('startingCashBalance', parseFloat(e.target.value) || 0)
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-bold"
            />
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Current Sales Base ($/mo)</label>
            <input
              type="number"
              min={0}
              step={25}
              value={effectiveBaseMonthlySales}
              onChange={(e) =>
                updateField(
                  'baseMonthlySalesOverride',
                  Math.max(0, parseFloat(e.target.value) || 0)
                )
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-bold"
            />
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Potential Upside ($/mo)</label>
            <input
              type="number"
              min={0}
              step={50}
              value={config.potentialMonthlyUpside}
              onChange={(e) =>
                updateField(
                  'potentialMonthlyUpside',
                  Math.max(0, parseFloat(e.target.value) || 0)
                )
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-bold text-amber-900"
            />
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Receivables Share (%)</label>
            <input
              type="number"
              min={0}
              max={90}
              step={5}
              value={config.creditSalesSharePct}
              onChange={(e) =>
                updateField(
                  'creditSalesSharePct',
                  Math.min(90, Math.max(0, parseFloat(e.target.value) || 0))
                )
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold"
            />
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Supplies / COGS (%)</label>
            <input
              type="number"
              min={5}
              max={85}
              step={1}
              value={config.cogsSuppliesRatioPct}
              onChange={(e) =>
                updateField(
                  'cogsSuppliesRatioPct',
                  Math.min(85, Math.max(5, parseFloat(e.target.value) || 0))
                )
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold"
            />
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Salaries / Labor ($/mo)</label>
            <input
              type="number"
              min={0}
              step={25}
              value={config.monthlySalaries}
              onChange={(e) =>
                updateField('monthlySalaries', Math.max(0, parseFloat(e.target.value) || 0))
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold"
            />
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Rent / Kitchen ($/mo)</label>
            <input
              type="number"
              min={0}
              step={25}
              value={config.monthlyRent}
              onChange={(e) =>
                updateField('monthlyRent', Math.max(0, parseFloat(e.target.value) || 0))
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold"
            />
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Utilities ($/mo)</label>
            <input
              type="number"
              min={0}
              step={10}
              value={effectiveUtilities}
              onChange={(e) =>
                updateField(
                  'monthlyUtilitiesOverride',
                  Math.max(0, parseFloat(e.target.value) || 0)
                )
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold"
            />
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Vehicle / Fuel ($/mo)</label>
            <input
              type="number"
              min={0}
              step={10}
              value={effectiveTransport}
              onChange={(e) =>
                updateField(
                  'monthlyVehicleTransportOverride',
                  Math.max(0, parseFloat(e.target.value) || 0)
                )
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold"
            />
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Loan Payments ($/mo)</label>
            <input
              type="number"
              min={0}
              step={25}
              value={config.monthlyLoanPayments}
              onChange={(e) =>
                updateField(
                  'monthlyLoanPayments',
                  Math.max(0, parseFloat(e.target.value) || 0)
                )
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold"
            />
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Y2 / Y3 Growth (%)</label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                aria-label="Year 2 annual growth percent"
                value={config.y2AnnualGrowthPct}
                onChange={(e) =>
                  updateField('y2AnnualGrowthPct', parseFloat(e.target.value) || 0)
                }
                className="w-full px-2 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold"
                title="Year 2 Annual Growth %"
              />
              <input
                type="number"
                aria-label="Year 3 annual growth percent"
                value={config.y3AnnualGrowthPct}
                onChange={(e) =>
                  updateField('y3AnnualGrowthPct', parseFloat(e.target.value) || 0)
                }
                className="w-full px-2 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold"
                title="Year 3 Annual Growth %"
              />
            </div>
          </div>

          <div>
            <label className="block text-stone-600 font-medium mb-1">Nov–Dec Lift (%)</label>
            <input
              type="number"
              min={0}
              max={200}
              step={5}
              value={config.holidayLiftPct}
              onChange={(e) =>
                updateField(
                  'holidayLiftPct',
                  Math.max(0, parseFloat(e.target.value) || 0)
                )
              }
              className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers font-semibold"
            />
          </div>
        </div>
      </div>

      {/* D3 Cash Flow Chart */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              Cash Inflows, Disbursements &amp; Ending Cash Balance
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              {chartScope === 'active_year'
                ? `Year ${activeYear} (${activeYearData.periodLabel}) cash movement and cumulative end-of-month balance.`
                : `Continuous 36-month cash trajectory from Nov ${anchorYear} through Oct ${anchorYear + 3}.`}
            </p>
          </div>

          <div className="no-print inline-flex items-center p-1 bg-stone-100 rounded-xl border border-stone-200 text-xs self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setChartScope('active_year')}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition ${
                chartScope === 'active_year'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Year {activeYear} (12 Mos)
            </button>
            <button
              type="button"
              onClick={() => setChartScope('all_36')}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition ${
                chartScope === 'all_36'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Full 36 Months
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs border-y border-stone-100 py-2">
          <div className="flex flex-wrap items-center gap-4 text-stone-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-amber-600 inline-block" />
              Total Cash Available (d)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-stone-500 inline-block" />
              Total Cash Disbursements (n)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-emerald-700 inline-block" />
              End of Month Balance (q)
            </span>
          </div>

          <div className="font-mono-numbers tabular-nums text-stone-700">
            {hoveredMonth ? (
              <span>
                <strong>{hoveredMonth.fullLabel}:</strong> In{' '}
                {fmtMoneyExact(hoveredMonth.totalCashAvailable)} · Out{' '}
                {fmtMoneyExact(hoveredMonth.totalCashDisbursements)} · End Bal{' '}
                <strong className="text-emerald-700">
                  {fmtMoneyExact(hoveredMonth.endOfMonthBalance)}
                </strong>
              </span>
            ) : (
              <span className="text-stone-400">Hover bars to inspect monthly cash position</span>
            )}
          </div>
        </div>

        <div ref={chartContainerRef} className="w-full overflow-hidden">
          <svg ref={chartSvgRef} className="w-full block" />
        </div>
      </div>

      {/* Main Template Table: PROJECTED CASH FLOW STATEMENT */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900 uppercase tracking-tight">
              Projected Cash Flow Statement
            </h3>
            <p className="text-xs text-stone-600 font-medium">
              For the Projected Year Ending <strong>{activeYearData.yearEndingLabel}</strong> (Year{' '}
              {activeYearData.yearIndex}: {activeYearData.periodLabel})
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {cellOverrideCount > 0 && (
              <button
                type="button"
                onClick={() => updateField('cellOverrides', {})}
                className="text-xs font-semibold text-amber-800 hover:text-amber-950 mr-2 cursor-pointer"
              >
                Clear {cellOverrideCount} Cell Edit{cellOverrideCount === 1 ? '' : 's'}
              </button>
            )}
            <div className="inline-flex items-center p-1 bg-stone-100 rounded-xl border border-stone-200 text-xs">
              {([1, 2, 3] as const).map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setActiveYear(yr)}
                  className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition ${
                    activeYear === yr
                      ? 'bg-amber-950 text-amber-50 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Year {yr} ({anchorYear + yr - 1}–{String(anchorYear + yr).slice(2)})
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-stone-300 rounded-xl">
          <table className="w-full text-[11px] border-collapse min-w-[1080px]">
            <thead>
              <tr className="bg-stone-100 border-b border-stone-300 text-stone-800 font-bold">
                <th className="py-2 px-2 border-r border-stone-300 w-7 text-center">#</th>
                <th className="py-2 px-2.5 border-r border-stone-300 text-left min-w-[215px]">
                  Line Item
                </th>
                {activeYearData.months.map((m) => (
                  <th
                    key={m.monthIndex}
                    className={`py-2 px-1.5 border-r border-stone-200 text-right font-mono-numbers ${
                      m.monthIndex === 0 ? 'bg-amber-100/70 text-amber-950' : ''
                    }`}
                  >
                    {m.monthLabel}
                  </th>
                ))}
                <th className="py-2 px-2.5 text-right bg-stone-200/70 font-mono-numbers">
                  Year {activeYear} Total
                </th>
              </tr>
            </thead>
            <tbody className="font-mono-numbers tabular-nums">
              {/* CASH RECEIVED HEADER */}
              <tr className="bg-stone-50 border-b border-stone-300 font-sans">
                <td className="py-1.5 px-2 border-r border-stone-300" />
                <td
                  colSpan={14}
                  className="py-1.5 px-2.5 font-extrabold text-stone-900 uppercase tracking-wide"
                >
                  CASH RECEIVED:
                </td>
              </tr>

              {LINE_ITEMS.filter((l) => l.section === 'received').map((item) => (
                <tr key={item.key} className="border-b border-stone-200 hover:bg-stone-50/60">
                  <td className="py-1.5 px-2 border-r border-stone-300 text-center font-sans font-semibold text-stone-500">
                    {item.code}
                  </td>
                  <td className="py-1.5 px-2.5 border-r border-stone-300 font-sans font-medium text-stone-800">
                    {item.label}
                  </td>
                  {activeYearData.months.map((m) => {
                    const isOverridden =
                      config.cellOverrides[`${m.monthIndex}:${item.key}`] !== undefined;
                    return (
                      <td
                        key={m.monthIndex}
                        className={`p-1 border-r border-stone-200 text-right ${
                          m.monthIndex === 0 ? 'bg-amber-50/40' : ''
                        }`}
                      >
                        <input
                          type="number"
                          min={0}
                          step={10}
                          aria-label={`${item.label} for ${m.fullLabel}`}
                          value={Math.round(m[item.key])}
                          onChange={(e) =>
                            handleCellOverride(m.monthIndex, item.key, e.target.value)
                          }
                          className={`w-full min-w-[58px] text-right px-1 py-0.5 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-1 focus:outline-amber-600 ${
                            isOverridden ? 'font-bold text-amber-800 bg-amber-50' : 'text-stone-800'
                          }`}
                        />
                      </td>
                    );
                  })}
                  <td className="py-1.5 px-2.5 text-right font-bold bg-stone-50 text-stone-900">
                    {fmtMoney(activeYearData.totals[item.key])}
                  </td>
                </tr>
              ))}

              {/* d. Total Cash Available */}
              <tr className="bg-amber-50/70 border-b-2 border-stone-300 font-bold text-stone-900">
                <td className="py-2 px-2 border-r border-stone-300 text-center font-sans">d</td>
                <td className="py-2 px-2.5 border-r border-stone-300 font-sans">
                  Total Cash Available{' '}
                  <span className="font-normal text-stone-500">[Sum (a) to (c)]</span>
                </td>
                {activeYearData.months.map((m) => (
                  <td key={m.monthIndex} className="py-2 px-1.5 border-r border-stone-200 text-right">
                    {fmtMoney(m.totalCashAvailable)}
                  </td>
                ))}
                <td className="py-2 px-2.5 text-right bg-amber-100/70">
                  {fmtMoney(activeYearData.totals.totalCashAvailable)}
                </td>
              </tr>

              {/* CASH DISBURSED HEADER */}
              <tr className="bg-stone-50 border-b border-stone-300 font-sans">
                <td className="py-1.5 px-2 border-r border-stone-300" />
                <td
                  colSpan={14}
                  className="py-1.5 px-2.5 font-extrabold text-stone-900 uppercase tracking-wide"
                >
                  CASH DISBURSED:
                </td>
              </tr>

              {LINE_ITEMS.filter((l) => l.section === 'disbursed').map((item) => (
                <tr key={item.key} className="border-b border-stone-200 hover:bg-stone-50/60">
                  <td className="py-1.5 px-2 border-r border-stone-300 text-center font-sans font-semibold text-stone-500">
                    {item.code}
                  </td>
                  <td className="py-1.5 px-2.5 border-r border-stone-300 font-sans font-medium text-stone-800">
                    {item.label}
                  </td>
                  {activeYearData.months.map((m) => {
                    const isOverridden =
                      config.cellOverrides[`${m.monthIndex}:${item.key}`] !== undefined;
                    return (
                      <td
                        key={m.monthIndex}
                        className={`p-1 border-r border-stone-200 text-right ${
                          m.monthIndex === 0 ? 'bg-amber-50/40' : ''
                        }`}
                      >
                        <input
                          type="number"
                          min={0}
                          step={10}
                          aria-label={`${item.label} for ${m.fullLabel}`}
                          value={Math.round(m[item.key])}
                          onChange={(e) =>
                            handleCellOverride(m.monthIndex, item.key, e.target.value)
                          }
                          className={`w-full min-w-[58px] text-right px-1 py-0.5 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-1 focus:outline-amber-600 ${
                            isOverridden ? 'font-bold text-amber-800 bg-amber-50' : 'text-stone-800'
                          }`}
                        />
                      </td>
                    );
                  })}
                  <td className="py-1.5 px-2.5 text-right font-bold bg-stone-50 text-stone-900">
                    {fmtMoney(activeYearData.totals[item.key])}
                  </td>
                </tr>
              ))}

              {/* n. Total Cash Disbursements */}
              <tr className="bg-stone-100 border-b-2 border-stone-300 font-bold text-stone-900">
                <td className="py-2 px-2 border-r border-stone-300 text-center font-sans">n</td>
                <td className="py-2 px-2.5 border-r border-stone-300 font-sans">
                  Total Cash Disbursements{' '}
                  <span className="font-normal text-stone-500">[Sum (e) to (m)]</span>
                </td>
                {activeYearData.months.map((m) => (
                  <td key={m.monthIndex} className="py-2 px-1.5 border-r border-stone-200 text-right">
                    {fmtMoney(m.totalCashDisbursements)}
                  </td>
                ))}
                <td className="py-2 px-2.5 text-right bg-stone-200/80">
                  {fmtMoney(activeYearData.totals.totalCashDisbursements)}
                </td>
              </tr>

              {/* CASH POSITION HEADER */}
              <tr className="bg-stone-50 border-b border-stone-300 font-sans">
                <td className="py-1.5 px-2 border-r border-stone-300" />
                <td
                  colSpan={14}
                  className="py-1.5 px-2.5 font-extrabold text-stone-900 uppercase tracking-wide"
                >
                  CASH POSITION:
                </td>
              </tr>

              {/* o. Opening balance */}
              <tr className="border-b border-stone-200">
                <td className="py-1.5 px-2 border-r border-stone-300 text-center font-sans font-semibold text-stone-500">
                  o
                </td>
                <td className="py-1.5 px-2.5 border-r border-stone-300 font-sans font-medium text-stone-800">
                  Opening balance
                </td>
                {activeYearData.months.map((m) => (
                  <td
                    key={m.monthIndex}
                    className="py-1.5 px-1.5 border-r border-stone-200 text-right text-stone-700"
                  >
                    {fmtMoney(m.openingBalance)}
                  </td>
                ))}
                <td className="py-1.5 px-2.5 text-right bg-stone-50 font-semibold text-stone-700">
                  {fmtMoney(activeYearData.totals.openingBalance)}
                </td>
              </tr>

              {/* p. Net cash flow */}
              <tr className="border-b border-stone-200">
                <td className="py-1.5 px-2 border-r border-stone-300 text-center font-sans font-semibold text-stone-500">
                  p
                </td>
                <td className="py-1.5 px-2.5 border-r border-stone-300 font-sans font-medium text-stone-800">
                  Net cash flow <span className="text-stone-500">[(d) minus (n)]</span>
                </td>
                {activeYearData.months.map((m) => (
                  <td
                    key={m.monthIndex}
                    className={`py-1.5 px-1.5 border-r border-stone-200 text-right font-semibold ${
                      m.netCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {fmtMoney(m.netCashFlow)}
                  </td>
                ))}
                <td
                  className={`py-1.5 px-2.5 text-right bg-stone-50 font-bold ${
                    activeYearData.totals.netCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {fmtMoney(activeYearData.totals.netCashFlow)}
                </td>
              </tr>

              {/* q. End of Month Balance */}
              <tr className="bg-amber-950 text-amber-50 font-bold">
                <td className="py-2 px-2 border-r border-amber-900 text-center font-sans">q</td>
                <td className="py-2 px-2.5 border-r border-amber-900 font-sans">
                  End of Month Balance{' '}
                  <span className="font-normal text-amber-300">[(o) plus (p)]</span>
                </td>
                {activeYearData.months.map((m) => (
                  <td
                    key={m.monthIndex}
                    className={`py-2 px-1.5 border-r border-amber-900 text-right ${
                      m.endOfMonthBalance >= 0 ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {fmtMoney(m.endOfMonthBalance)}
                  </td>
                ))}
                <td className="py-2 px-2.5 text-right text-white bg-stone-900">
                  {fmtMoney(activeYearData.totals.endingBalance)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* NB. Assumptions Table matching template */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm space-y-3">
        <div>
          <h3 className="font-serif-brand text-base font-bold text-stone-900">
            NB. Assumptions for each line item
          </h3>
          <p className="text-xs text-stone-500 mt-0.5">
            Pre-filled from your live Renee&apos;s Artisanal sales and expense records. Click any assumption row to customize notes before printing or exporting.
          </p>
        </div>

        <div className="overflow-x-auto border border-stone-300 rounded-xl">
          <table className="w-full text-xs border-collapse">
            <tbody>
              {LINE_ITEMS.map((item) => {
                const value = config.assumptionNotes[item.key] ?? defaultAssumptions[item.key];
                return (
                  <tr key={item.key} className="border-b border-stone-200 last:border-b-0">
                    <td className="py-2 px-3 border-r border-stone-300 font-semibold text-stone-800 bg-stone-50 w-64 align-top">
                      ({item.code}) {item.label}
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        aria-label={`Assumption for ${item.label}`}
                        value={value}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            assumptionNotes: {
                              ...prev.assumptionNotes,
                              [item.key]: e.target.value,
                            },
                          }))
                        }
                        className="w-full px-2 py-1 text-stone-700 bg-transparent hover:bg-stone-50 focus:bg-white rounded focus:outline-1 focus:outline-amber-600"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
