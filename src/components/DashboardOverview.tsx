import React, { useState, useMemo } from 'react';
import { useApp, getOrderBottleCount, expandOrderItemBottles } from '../context/AppContext';
import {
  DollarSign,
  TrendingUp,
  Package,
  Layers,
  AlertTriangle,
  ArrowRight,
  PieChart,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  Receipt,
  Snowflake,
  Tag,
} from 'lucide-react';
import { ARTISANAL_TRIO_IMAGE } from '../data/seedData';
import {
  SIGNATURE_LABELS,
  LABEL_UNIT_COST,
  formatBottleSizeDisplay,
} from '../data/labelAssets';
import { ProductLabelThumb } from './ProductLabelThumb';
import { ConfirmationModal } from './ConfirmationModal';
import { RevenueOrderTrendChart } from './RevenueOrderTrendChart';
import { MonthlyPeriodBar } from './MonthlyPeriodBar';
import { MonthlyCloseLedger } from './MonthlyCloseLedger';
import { Order } from '../types';

export const DashboardOverview: React.FC = () => {
  const {
    products,
    periodOrders,
    customers,
    supplies,
    totalStats,
    pendingCollation,
    setActiveTab,
    setIsNewOrderModalOpen,
    setIsNewProductModalOpen,
    fulfillOrder,
    setViewingInvoiceOrder,
    deleteOrder,
  } = useApp();

  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);

  const lowStockSupplies = supplies.filter((s) => s.stockCount <= s.minStockAlert);
  const unpaidOrders = periodOrders.filter((o) => o.status !== 'cancelled' && o.paymentStatus !== 'paid');
  const unpaidAmount = unpaidOrders.reduce((sum, o) => sum + o.total, 0);
  const totalDeficitBottles = pendingCollation.reduce((acc, c) => acc + c.stockDeficit, 0);
  const recentOrders = [...periodOrders].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 5);

  const channelAndSizeAnalytics = useMemo(() => {
    const customerTypeMap = new Map(customers.map((c) => [c.id, c.type]));
    const channelStats: Record<
      'retail' | 'wholesale' | 'subscriber' | 'market_stall',
      { label: string; orders: number; bottles: number; revenue: number; profit: number }
    > = {
      wholesale: { label: 'Wholesale / Stockists', orders: 0, bottles: 0, revenue: 0, profit: 0 },
      retail: { label: 'Retail Direct', orders: 0, bottles: 0, revenue: 0, profit: 0 },
      market_stall: { label: 'Farmers Markets', orders: 0, bottles: 0, revenue: 0, profit: 0 },
      subscriber: { label: 'Subscribers & Repeat', orders: 0, bottles: 0, revenue: 0, profit: 0 },
    };

    const sizeStats: Record<
      '125ml' | '200ml',
      { label: string; bottles: number; revenue: number; profit: number }
    > = {
      '125ml': { label: '125 ml (4.2 fl oz)', bottles: 0, revenue: 0, profit: 0 },
      '200ml': { label: '200 ml (6.8 fl oz)', bottles: 0, revenue: 0, profit: 0 },
    };

    periodOrders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) => {
        const cType = customerTypeMap.get(o.customerId) || 'retail';
        const bucket = channelStats[cType];
        bucket.orders += 1;
        bucket.bottles += getOrderBottleCount(o);
        bucket.revenue += o.total;
        bucket.profit += o.totalGrossProfit;

        o.items.forEach((item) => {
          const is200 = item.bottleSize.includes('200') || item.bottleSize.includes('250');
          const sKey = is200 ? '200ml' : '125ml';
          const bCount =
            item.isBundle && item.bundleComponents
              ? item.bundleComponents.reduce(
                  (s, bc) => s + bc.quantityPerBundle * item.quantity,
                  0
                )
              : item.quantity;
          sizeStats[sKey].bottles += bCount;
          sizeStats[sKey].revenue += item.subtotal;
          sizeStats[sKey].profit += item.subtotalProfit;
        });
      });

    return {
      channels: Object.entries(channelStats)
        .map(([key, val]) => ({
          key,
          ...val,
          margin: val.revenue > 0 ? (val.profit / val.revenue) * 100 : 0,
        }))
        .sort((a, b) => b.revenue - a.revenue),
      sizes: Object.entries(sizeStats).map(([key, val]) => ({
        key,
        ...val,
        margin: val.revenue > 0 ? (val.profit / val.revenue) * 100 : 0,
      })),
    };
  }, [periodOrders, customers]);

  const productUsageAnalytics = useMemo(() => {
    const bucketMap = new Map<
      'pineapple' | 'ginger' | 'coconut',
      {
        soldBottles: number;
        activeBottles: number;
        revenue: number;
        grossProfit: number;
      }
    >([
      ['pineapple', { soldBottles: 0, activeBottles: 0, revenue: 0, grossProfit: 0 }],
      ['ginger', { soldBottles: 0, activeBottles: 0, revenue: 0, grossProfit: 0 }],
      ['coconut', { soldBottles: 0, activeBottles: 0, revenue: 0, grossProfit: 0 }],
    ]);

    const resolveFlavorKey = (name: string): 'pineapple' | 'ginger' | 'coconut' | null => {
      const lower = name.toLowerCase();
      if (lower.includes('pineapple')) return 'pineapple';
      if (lower.includes('ginger')) return 'ginger';
      if (lower.includes('coconut')) return 'coconut';
      return null;
    };

    periodOrders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) => {
        const isFulfilled = o.status === 'fulfilled';
        o.items.forEach((item) => {
          const expanded = expandOrderItemBottles(item);
          const totalLineBottles = expanded.reduce((s, e) => s + e.quantity, 0) || 1;

          expanded.forEach((sub) => {
            const key = resolveFlavorKey(sub.productName);
            if (!key) return;
            const bucket = bucketMap.get(key)!;
            const share = sub.quantity / totalLineBottles;
            if (isFulfilled) {
              bucket.soldBottles += sub.quantity;
            } else {
              bucket.activeBottles += sub.quantity;
            }
            bucket.revenue += item.subtotal * share;
            bucket.grossProfit += item.subtotalProfit * share;
          });
        });
      });

    const totalLabelStock = supplies
      .filter((s) => s.category === 'labels')
      .reduce((sum, s) => sum + s.stockCount, 0);

    const rows = SIGNATURE_LABELS.map((meta) => {
      const stats = bucketMap.get(meta.flavorKey as 'pineapple' | 'ginger' | 'coconut') || {
        soldBottles: 0,
        activeBottles: 0,
        revenue: 0,
        grossProfit: 0,
      };
      const totalBottles = stats.soldBottles + stats.activeBottles;
      return {
        meta,
        ...stats,
        totalBottles,
        labelSpend: totalBottles * LABEL_UNIT_COST,
      };
    });

    const totalLabelsUsed = rows.reduce((s, r) => s + r.totalBottles, 0);

    return {
      rows,
      totalLabelsUsed,
      totalLabelSpend: totalLabelsUsed * LABEL_UNIT_COST,
      totalLabelStock,
    };
  }, [periodOrders, supplies]);

  // Calculate average cost breakdown across active products
  const avgCostBreakdown = products.length > 0 ? {
    peppers: products.reduce((acc, p) => acc + p.costBreakdown.peppers, 0) / products.length,
    bottleAndCap: products.reduce((acc, p) => acc + p.costBreakdown.bottleAndCap, 0) / products.length,
    label: products.reduce((acc, p) => acc + p.costBreakdown.label, 0) / products.length,
    vinegarAndSpices: products.reduce((acc, p) => acc + p.costBreakdown.vinegarAndSpices, 0) / products.length,
    laborAndOverhead: products.reduce((acc, p) => acc + p.costBreakdown.laborAndOverhead, 0) / products.length,
  } : null;

  const avgTotalCost = avgCostBreakdown
    ? avgCostBreakdown.peppers +
      avgCostBreakdown.bottleAndCap +
      avgCostBreakdown.label +
      avgCostBreakdown.vinegarAndSpices +
      avgCostBreakdown.laborAndOverhead
    : 1;

  return (
    <div className="space-y-6">
      <MonthlyPeriodBar contextLabel="Monthly P&L Evaluation" />

      {/* Welcome & Quick Action Hero with Trio Image */}
      <div className="bg-gradient-to-r from-stone-900 via-amber-950 to-stone-900 text-stone-100 rounded-2xl shadow-lg border border-amber-900/60 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
          <div className="lg:col-span-8 p-6 sm:p-7 space-y-4">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-amber-400 bg-amber-950/80 px-2.5 py-0.5 rounded-full border border-amber-700/50">
                  Trinidad & Tobago • Est. 2025
                </span>
                <span className="text-xs text-amber-200/80 font-medium">125 ml &amp; 200 ml Bottles</span>
              </div>
              <h2 className="font-serif-brand text-2xl sm:text-3xl font-bold text-amber-50">
                Welcome back, Renee
              </h2>
              <p className="font-serif-brand italic text-amber-300 text-sm mt-0.5">
                "Bold Flavours. Real Ingredients. Island Soul."
              </p>
              <p className="text-sm text-stone-300 mt-2 max-w-xl">
                Managing orders for <strong className="text-amber-200">Ginger Fire</strong>, <strong className="text-amber-200">Pineapple Blaze</strong>, and <strong className="text-amber-200">Coconut Blaze</strong>. You have{' '}
                <strong className="text-amber-300 font-semibold">{totalStats.pendingOrdersCount} active orders</strong>{' '}
                ({totalStats.pendingBottlesCount} bottles) in your collation pipeline.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={() => setActiveTab('collate')}
                className="flex items-center gap-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-semibold text-sm px-4 py-2.5 rounded-xl shadow-md border border-red-400/40 cursor-pointer transition transform active:scale-95"
              >
                <Layers className="w-4 h-4" />
                <span>Collate Kitchen Batch ({totalStats.pendingBottlesCount} bottles)</span>
              </button>
              <button
                onClick={() => setIsNewOrderModalOpen(true)}
                className="flex items-center gap-2 bg-stone-800/90 hover:bg-stone-700 text-amber-200 border border-stone-600 text-sm font-medium px-4 py-2.5 rounded-xl cursor-pointer transition"
              >
                <Plus className="w-4 h-4" />
                <span>Create Order</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 h-44 sm:h-52 lg:h-full relative overflow-hidden bg-stone-950 flex items-center justify-center border-t lg:border-t-0 lg:border-l border-amber-900/40">
            <img
              src={ARTISANAL_TRIO_IMAGE}
              alt="Renee's Artisanal Trio"
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute top-3 right-3 bg-amber-400 text-stone-950 px-2.5 py-1 rounded-full text-xs font-black shadow-lg font-mono-numbers">
              125ml • 200ml
            </div>
          </div>
        </div>
      </div>

      {/* Operational Alerts Strip (Batch Deficit, Packaging Supplies, or Open Receivables) */}
      {(totalDeficitBottles > 0 || lowStockSupplies.length > 0 || unpaidOrders.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {totalDeficitBottles > 0 && (
            <div className="bg-amber-50 border-l-4 border-amber-500 p-4 rounded-xl shadow-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-100 rounded-lg text-amber-700 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-amber-900">
                    Production Needed: {totalDeficitBottles} bottles
                  </h4>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Pending orders exceed shelf stock. Review Collate Orders to brew next batch.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveTab('collate')}
                className="text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Collate →
              </button>
            </div>
          )}

          {(lowStockSupplies.length > 0 || unpaidOrders.length > 0) && (
            <div className="bg-stone-50 border-l-4 border-stone-700 p-4 rounded-xl shadow-sm flex items-center justify-between gap-3">
              <div className="text-xs space-y-1">
                {lowStockSupplies.length > 0 && (
                  <div className="font-semibold text-stone-800">
                    Low Packaging Supplies: <span className="text-red-700">{lowStockSupplies.length} items</span>{' '}
                    ({lowStockSupplies.slice(0, 2).map((s) => s.name).join(', ')})
                  </div>
                )}
                {unpaidOrders.length > 0 && (
                  <div className="font-semibold text-stone-800">
                    Open Receivables: <span className="font-mono-numbers text-amber-900">${unpaidAmount.toFixed(2)}</span>{' '}
                    across {unpaidOrders.length} orders
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {lowStockSupplies.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('products')}
                    className="text-xs font-semibold bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 px-2.5 py-1.5 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Supplies
                  </button>
                )}
                {unpaidOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('orders')}
                    className="text-xs font-semibold bg-stone-900 hover:bg-black text-amber-100 px-2.5 py-1.5 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Collect →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Fulfilled Sales & Revenue */}
        <div className="bg-white rounded-xl p-5 border border-stone-200 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-600">Fulfilled Revenue</span>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-stone-900 font-mono-numbers">
            ${totalStats.totalRevenueFulfilled.toFixed(2)}
          </div>
          <div className="mt-2 text-xs text-stone-500 flex items-center justify-between">
            <span>Orders delivered</span>
            <span className="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
              {totalStats.fulfilledOrdersCount} completed
            </span>
          </div>
        </div>

        {/* Metric 2: Gross Profit & Margin % */}
        <div className="bg-white rounded-xl p-5 border border-stone-200 shadow-sm">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-600">Gross Profit (Realized)</span>
            <div className="p-2 bg-amber-50 text-amber-600 rounded-lg">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-stone-900 font-mono-numbers flex items-baseline gap-2">
            <span>${totalStats.totalProfitFulfilled.toFixed(2)}</span>
            <span className="text-sm font-bold text-emerald-600">
              {totalStats.profitMarginFulfilled.toFixed(1)}% margin
            </span>
          </div>
          <div className="mt-2 text-xs text-stone-500 flex items-center justify-between">
            <span>Production Cost:</span>
            <span className="font-medium text-stone-700 font-mono-numbers">
              ${totalStats.totalCostFulfilled.toFixed(2)}
            </span>
          </div>
        </div>

        {/* Metric 3: Pending Order Pipeline */}
        <div className="bg-white rounded-xl p-5 border border-stone-200 shadow-sm">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-600">Pending Pipeline</span>
            <div className="p-2 bg-amber-50 text-amber-700 rounded-lg">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-amber-900 font-mono-numbers">
            ${totalStats.pendingRevenue.toFixed(2)}
          </div>
          <div className="mt-2 text-xs text-stone-500 flex items-center justify-between">
            <span>Expected Profit:</span>
            <span className="font-bold text-amber-700 font-mono-numbers">
              +${totalStats.pendingExpectedProfit.toFixed(2)}
            </span>
          </div>
        </div>

        {/* Metric 4: Inventory Valuation & Stock */}
        <div className="bg-white rounded-xl p-5 border border-stone-200 shadow-sm">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-600">Bottles In Stock</span>
            <div className="p-2 bg-stone-100 text-stone-700 rounded-lg">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-stone-900 font-mono-numbers flex items-baseline gap-2">
            <span>{totalStats.inventoryTotalBottles}</span>
            <span className="text-xs font-normal text-stone-500">bottles</span>
          </div>
          <div className="mt-2 text-xs text-stone-500 flex items-center justify-between">
            <span>Retail value:</span>
            <span className="font-medium text-stone-800 font-mono-numbers">
              ${totalStats.inventoryTotalValue.toFixed(2)}
            </span>
          </div>
        </div>
      </div>

      {/* True Net Profit vs Business Overhead Strip */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-stone-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-amber-100 text-amber-800 rounded-xl">
            <Receipt className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Gross Profit vs. True Net Profit
            </div>
            <div className="text-xs sm:text-sm text-stone-700 mt-0.5">
              Realized Gross{' '}
              <strong className="font-mono-numbers text-stone-900">
                ${totalStats.totalProfitFulfilled.toFixed(2)}
              </strong>{' '}
              − Business Overhead{' '}
              <strong className="font-mono-numbers text-red-700">
                ${totalStats.totalExpenses.toFixed(2)}
              </strong>{' '}
              ={' '}
              <strong
                className={`font-mono-numbers ${
                  totalStats.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {totalStats.netProfit >= 0 ? '+' : '-'}${Math.abs(totalStats.netProfit).toFixed(2)} Net
              </strong>{' '}
              <span className="text-[11px] text-stone-500 font-mono-numbers">
                ({totalStats.netMarginPercent.toFixed(1)}% net margin)
              </span>
            </div>
          </div>
        </div>
        <button
          onClick={() => setActiveTab('expenses')}
          className="text-xs font-bold bg-stone-900 hover:bg-black text-amber-100 px-3.5 py-2 rounded-xl whitespace-nowrap self-start sm:self-auto cursor-pointer transition"
        >
          Manage Expenses →
        </button>
      </div>

      {/* Monthly Close-Offs & P&L Evaluation Ledger */}
      <MonthlyCloseLedger />

      {/* 7-Day Revenue & Order Volume D3 Trend Chart */}
      <RevenueOrderTrendChart
        orders={periodOrders}
        onCreateOrder={() => setIsNewOrderModalOpen(true)}
      />

      {/* Middle Section: Order Collation Summary & Sauce Profitability Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Collate Queue Preview */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-stone-200 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-serif-brand text-lg font-bold text-stone-900">
                  Collation Queue (Bottles to Pack & Deliver)
                </h3>
                <span className="bg-red-100 text-red-800 text-xs font-bold px-2 py-0.5 rounded-full">
                  {totalStats.pendingOrdersCount} Active Orders
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                Total bottles grouped by sauce flavor across all pending and preparing orders.
              </p>
            </div>
            <button
              onClick={() => setActiveTab('collate')}
              className="text-xs font-semibold text-amber-800 hover:text-amber-900 flex items-center gap-1 cursor-pointer"
            >
              <span>Full Collation Sheet</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {pendingCollation.length === 0 ? (
            <div className="p-8 text-center bg-stone-50 rounded-xl border border-dashed border-stone-300">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-semibold text-stone-700">All caught up!</p>
              <p className="text-xs text-stone-500 mt-1">No pending orders awaiting collation or bottling.</p>
              <button
                onClick={() => setIsNewOrderModalOpen(true)}
                className="mt-3 text-xs bg-amber-800 hover:bg-amber-900 text-white font-medium px-3.5 py-1.5 rounded-lg cursor-pointer"
              >
                + Add New Order
              </button>
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {pendingCollation.slice(0, 5).map((item) => {
                const isShort = item.stockDeficit > 0;
                return (
                  <div key={item.productId} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <ProductLabelThumb productName={item.productName} size="xs" />
                      <div>
                        <div className="text-sm font-bold text-stone-900 flex items-center gap-2">
                          {item.productName}
                          <span className="text-[11px] font-normal text-stone-500">
                            ({formatBottleSizeDisplay(item.bottleSize)})
                          </span>
                        </div>
                        <div className="text-xs text-stone-500 flex items-center gap-2 mt-0.5">
                          <span>Across {item.ordersCount} orders: {item.orderNumbers.join(', ')}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-right">
                      <div>
                        <div className="text-sm font-bold text-stone-900 font-mono-numbers">
                          {item.totalBottlesOrdered} <span className="text-xs font-normal text-stone-500">bottles</span>
                        </div>
                        <div className="text-xs text-stone-500">
                          Stock: <span className="font-semibold text-stone-700">{item.currentStock}</span>
                        </div>
                      </div>

                      <div className="min-w-20">
                        {isShort ? (
                          <span className="inline-block text-xs font-bold text-red-700 bg-red-100/90 border border-red-200 px-2 py-0.5 rounded-full">
                            Need +{item.stockDeficit}
                          </span>
                        ) : (
                          <span className="inline-block text-xs font-semibold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
                            In Stock ✓
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right 1 Col: Production Cost Breakdown Anatomy */}
        <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-serif-brand text-lg font-bold text-stone-900">
                Unit Cost Anatomy
              </h3>
              <PieChart className="w-4 h-4 text-stone-400" />
            </div>
            <p className="text-xs text-stone-500 mb-4">
              Average production cost breakdown per bottle across 125 ml &amp; 200 ml (~${avgTotalCost.toFixed(2)} unit cost).
            </p>

            {avgCostBreakdown && (
              <div className="space-y-3">
                {/* Peppers */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-stone-700">Fresh Peppers (Bonnet, Habanero)</span>
                    <span className="font-mono-numbers font-bold text-stone-900">
                      ${avgCostBreakdown.peppers.toFixed(2)} ({((avgCostBreakdown.peppers / avgTotalCost) * 100).toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-red-600 rounded-full"
                      style={{ width: `${(avgCostBreakdown.peppers / avgTotalCost) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Glass Bottle & Cap */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-stone-700">Glass Woozy Bottle & Cap</span>
                    <span className="font-mono-numbers font-bold text-stone-900">
                      ${avgCostBreakdown.bottleAndCap.toFixed(2)} ({((avgCostBreakdown.bottleAndCap / avgTotalCost) * 100).toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-600 rounded-full"
                      style={{ width: `${(avgCostBreakdown.bottleAndCap / avgTotalCost) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Vinyl Label */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-stone-700">Waterproof Vinyl Label ($2.00/btl)</span>
                    <span className="font-mono-numbers font-bold text-stone-900">
                      ${avgCostBreakdown.label.toFixed(2)} ({((avgCostBreakdown.label / avgTotalCost) * 100).toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 rounded-full"
                      style={{ width: `${(avgCostBreakdown.label / avgTotalCost) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Vinegar & Spices */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-stone-700">Vinegar, Garlic & Shadow Beni</span>
                    <span className="font-mono-numbers font-bold text-stone-900">
                      ${avgCostBreakdown.vinegarAndSpices.toFixed(2)} ({((avgCostBreakdown.vinegarAndSpices / avgTotalCost) * 100).toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{ width: `${(avgCostBreakdown.vinegarAndSpices / avgTotalCost) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Labor & Overhead */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-stone-700">Kitchen Labor & Gas/Utilities</span>
                    <span className="font-mono-numbers font-bold text-stone-900">
                      ${avgCostBreakdown.laborAndOverhead.toFixed(2)} ({((avgCostBreakdown.laborAndOverhead / avgTotalCost) * 100).toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-purple-500 rounded-full"
                      style={{ width: `${(avgCostBreakdown.laborAndOverhead / avgTotalCost) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => setActiveTab('pricing_calc')}
            className="mt-5 w-full py-2 px-3 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-semibold transition cursor-pointer text-center"
          >
            Open Recipe & Batch Pricing Calculator →
          </button>
        </div>
      </div>

      {/* Product Usage & Bottle Label Demand (Sales & Orders) */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-amber-800" />
              <h3 className="font-serif-brand text-lg font-bold text-stone-900">
                Product Usage &amp; Bottle Label Demand
              </h3>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Sales throughput, active order queue, and ${LABEL_UNIT_COST.toFixed(2)}/bottle label cost across your three signature sauces.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono-numbers tabular-nums bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2">
            <div>
              <span className="text-stone-500 font-sans">Labels Used:</span>{' '}
              <strong className="text-stone-900">{productUsageAnalytics.totalLabelsUsed}</strong>
            </div>
            <span className="text-stone-300">|</span>
            <div>
              <span className="text-stone-500 font-sans">Label Spend:</span>{' '}
              <strong className="text-amber-900">${productUsageAnalytics.totalLabelSpend.toFixed(2)}</strong>
            </div>
            <span className="text-stone-300">|</span>
            <div>
              <span className="text-stone-500 font-sans">In Stock:</span>{' '}
              <strong className="text-emerald-700">{productUsageAnalytics.totalLabelStock} labels</strong>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {productUsageAnalytics.rows.map((row) => (
            <div
              key={row.meta.flavorKey}
              className={`rounded-xl border p-4 flex items-start gap-3.5 ${row.meta.borderClass} ${row.meta.surfaceTintClass}`}
            >
              <ProductLabelThumb
                productName={row.meta.displayName}
                explicitImage={row.meta.labelImage}
                size="md"
              />
              <div className="flex-1 min-w-0 space-y-2">
                <div>
                  <div className="font-serif-brand font-bold text-base text-stone-900 leading-tight">
                    {row.meta.displayName}
                  </div>
                  <div className={`text-[10px] font-bold tracking-wider uppercase mt-0.5 ${row.meta.textAccentClass}`}>
                    {row.meta.flavorProfile}
                  </div>
                  {row.meta.keepRefrigerated && (
                    <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-900 mt-1">
                      <Snowflake className="w-3 h-3 text-sky-700" />
                      <span>Keep Refrigerated</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2 border-t border-stone-200/80 text-xs font-mono-numbers tabular-nums">
                  <div>
                    <span className="text-[10px] font-sans text-stone-500 block">Sold (Fulfilled)</span>
                    <strong className="text-stone-900">{row.soldBottles} btls</strong>
                  </div>
                  <div>
                    <span className="text-[10px] font-sans text-stone-500 block">Active Orders</span>
                    <strong className="text-amber-900">{row.activeBottles} btls</strong>
                  </div>
                  <div>
                    <span className="text-[10px] font-sans text-stone-500 block">Sales Revenue</span>
                    <strong className="text-emerald-800">${row.revenue.toFixed(2)}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] font-sans text-stone-500 block">Labels ($2/btl)</span>
                    <strong className="text-stone-900">
                      ${row.labelSpend.toFixed(2)}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Channel & Bottle Size Margin Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm space-y-4">
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              Sales Channel Profitability
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Revenue, bottle volume, and realized margin across your customer segments.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[11px]">
                  <th className="py-2 pr-2">Channel</th>
                  <th className="py-2 px-2 text-right">Bottles</th>
                  <th className="py-2 px-2 text-right">Revenue</th>
                  <th className="py-2 px-2 text-right">Profit</th>
                  <th className="py-2 pl-2 text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 font-mono-numbers tabular-nums">
                {channelAndSizeAnalytics.channels.map((ch) => (
                  <tr key={ch.key} className="hover:bg-stone-50/70">
                    <td className="py-2.5 pr-2 font-sans font-semibold text-stone-800">
                      {ch.label}
                      <span className="text-[11px] font-normal text-stone-400 ml-1">
                        ({ch.orders})
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right text-stone-700">{ch.bottles}</td>
                    <td className="py-2.5 px-2 text-right font-bold text-stone-900">
                      ${ch.revenue.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-semibold text-emerald-700">
                      +${ch.profit.toFixed(2)}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-bold text-stone-800">
                      {ch.margin.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm space-y-4">
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              Bottle Size Performance (125 ml vs 200 ml)
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Compare unit throughput and profit contribution across your two bottle sizes.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {channelAndSizeAnalytics.sizes.map((sz) => (
              <div
                key={sz.key}
                className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-2 tabular-nums"
              >
                <div className="text-xs font-bold text-amber-950">{sz.label}</div>
                <div className="text-2xl font-extrabold font-mono-numbers text-stone-900">
                  ${sz.revenue.toFixed(2)}
                </div>
                <div className="flex items-center justify-between text-xs text-stone-600 pt-1 border-t border-stone-200 font-mono-numbers">
                  <span>{sz.bottles} bottles</span>
                  <span className="font-bold text-emerald-700">
                    +${sz.profit.toFixed(2)} ({sz.margin.toFixed(1)}%)
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Sauce Profitability & Margins Ranking Table */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              Pepper Sauce Profit Margins & Pricing
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Comparison of unit cost, retail price, wholesale price, and unit profit margin per sauce.
            </p>
          </div>
          <button
            onClick={() => setIsNewProductModalOpen(true)}
            className="text-xs font-semibold bg-stone-900 hover:bg-black text-amber-100 px-3.5 py-2 rounded-xl flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add New Sauce</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[11px]">
                <th className="py-2.5 px-3">Sauce Product</th>
                <th className="py-2.5 px-3">Size & Heat</th>
                <th className="py-2.5 px-3 text-right">Production Cost</th>
                <th className="py-2.5 px-3 text-right">Retail Price</th>
                <th className="py-2.5 px-3 text-right">Unit Profit</th>
                <th className="py-2.5 px-3 text-right">Retail Margin</th>
                <th className="py-2.5 px-3 text-right">Wholesale Margin</th>
                <th className="py-2.5 px-3 text-center">Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {products.map((prod) => {
                const unitProfitRetail = prod.retailPrice - prod.productionCost;
                const retailMarginPct = (unitProfitRetail / prod.retailPrice) * 100;
                const unitProfitWholesale = prod.wholesalePrice - prod.productionCost;
                const wholesaleMarginPct = (unitProfitWholesale / prod.wholesalePrice) * 100;
                const isLow = prod.inventoryCount <= prod.minStockAlert;

                return (
                  <tr key={prod.id} className="hover:bg-stone-50/80 transition">
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        <ProductLabelThumb
                          productName={prod.name}
                          explicitImage={prod.image}
                          size="xs"
                        />
                        <div>
                          <div className="font-bold text-stone-900">{prod.name}</div>
                          <div className="text-[10px] text-stone-400 font-mono-numbers">{prod.sku}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-stone-700">{formatBottleSizeDisplay(prod.bottleSize)}</div>
                      <div className="text-red-600 font-bold tracking-tight text-[11px]">
                        {'🌶️'.repeat(prod.heatLevel)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-numbers font-medium text-stone-700">
                      ${prod.productionCost.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-numbers font-bold text-stone-900">
                      ${prod.retailPrice.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-numbers font-bold text-emerald-700">
                      +${unitProfitRetail.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span className="inline-block px-2 py-0.5 rounded-full font-bold font-mono-numbers text-[11px] bg-emerald-50 text-emerald-800 border border-emerald-200">
                        {retailMarginPct.toFixed(1)}%
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span className="inline-block px-2 py-0.5 rounded-full font-medium font-mono-numbers text-[11px] bg-amber-50 text-amber-800 border border-amber-200">
                        {wholesaleMarginPct.toFixed(1)}% (${prod.wholesalePrice.toFixed(2)})
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-bold font-mono-numbers ${
                          isLow
                            ? 'bg-red-100 text-red-800 border border-red-300'
                            : 'bg-stone-100 text-stone-800'
                        }`}
                      >
                        {prod.inventoryCount}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Orders Stream */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              Recent Orders
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Manage fulfillment status, view invoices, or create new client shipments.
            </p>
          </div>
          <button
            onClick={() => setActiveTab('orders')}
            className="text-xs font-semibold text-amber-800 hover:text-amber-900 flex items-center gap-1 cursor-pointer"
          >
            <span>View All ({periodOrders.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[11px]">
                <th className="py-2 px-3">Order #</th>
                <th className="py-2 px-3">Customer</th>
                <th className="py-2 px-3">Bottles</th>
                <th className="py-2 px-3 text-right">Total</th>
                <th className="py-2 px-3 text-right">Prod. Cost</th>
                <th className="py-2 px-3 text-right">Gross Profit</th>
                <th className="py-2 px-3 text-center">Status</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {recentOrders.map((ord) => {
                const totalBottles = getOrderBottleCount(ord);
                return (
                  <tr key={ord.id} className="hover:bg-stone-50/70 transition">
                    <td className="py-3 px-3 font-mono-numbers font-bold text-amber-900">
                      {ord.orderNumber}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-stone-900">{ord.customerName}</div>
                      <div className="text-[10px] text-stone-400 capitalize">{ord.deliveryMethod.replace('_', ' ')}</div>
                    </td>
                    <td className="py-3 px-3 font-mono-numbers text-stone-700">
                      {totalBottles} bottles
                    </td>
                    <td className="py-3 px-3 text-right font-mono-numbers font-bold text-stone-900">
                      ${ord.total.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-numbers text-stone-500">
                      ${ord.totalProductionCost.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-numbers font-bold text-emerald-700">
                      +${ord.totalGrossProfit.toFixed(2)}{' '}
                      <span className="text-[10px] text-emerald-600 font-normal">
                        ({ord.profitMarginPercent.toFixed(0)}%)
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full font-bold text-[11px] uppercase tracking-wider ${
                          ord.status === 'fulfilled'
                            ? 'bg-emerald-100 text-emerald-800'
                            : ord.status === 'ready'
                            ? 'bg-blue-100 text-blue-800'
                            : ord.status === 'in_production'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {ord.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right space-x-1 whitespace-nowrap">
                      {ord.status !== 'fulfilled' && (
                        <button
                          onClick={() => fulfillOrder(ord.id)}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold cursor-pointer"
                          title="Mark fulfilled"
                        >
                          Fulfill ✓
                        </button>
                      )}
                      <button
                        onClick={() => setViewingInvoiceOrder(ord)}
                        className="px-2 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded text-xs cursor-pointer"
                        title="Print slip"
                      >
                        Slip
                      </button>
                      <button
                        onClick={() => setOrderToDelete(ord)}
                        className="p-1 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded text-xs cursor-pointer transition"
                        title="Delete order"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Order Confirmation Modal */}
      <ConfirmationModal
        isOpen={!!orderToDelete}
        title={`Delete Order ${orderToDelete?.orderNumber || ''}`}
        message="Are you sure you want to delete this order? All revenue, margin calculations, and records for this order will be permanently removed."
        confirmText="Yes, Delete Order"
        cancelText="Cancel"
        isDestructive={true}
        itemDetails={
          orderToDelete
            ? [
                { label: 'Customer', value: orderToDelete.customerName },
                {
                  label: 'Sauce Bottles',
                  value: `${getOrderBottleCount(orderToDelete)} bottles`,
                },
                { label: 'Total', value: `$${orderToDelete.total.toFixed(2)}` },
              ]
            : undefined
        }
        onConfirm={() => {
          if (orderToDelete) {
            deleteOrder(orderToDelete.id);
            setOrderToDelete(null);
          }
        }}
        onCancel={() => setOrderToDelete(null)}
      />
    </div>
  );
};
