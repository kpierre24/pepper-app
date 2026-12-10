import React, { useState, useMemo } from 'react';
import { useApp, getOrderBottleCount } from '../context/AppContext';
import { DeliveryMethod, Order } from '../types';
import { generateShoppingList, ShoppingCategory } from '../data/ingredientRecipes';
import {
  Layers,
  ChefHat,
  PackageCheck,
  Printer,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Clock,
  Filter,
  Trash2,
  ShoppingCart,
  Copy,
  Check,
  Calendar,
  Box,
  Snowflake,
} from 'lucide-react';
import { ConfirmationModal } from './ConfirmationModal';
import { ProductLabelThumb } from './ProductLabelThumb';
import { LABEL_UNIT_COST, formatBottleSizeDisplay } from '../data/labelAssets';
import {
  applyFifoLotsToItems,
  buildOrderBatchSummary,
  suggestFifoBatchForProduct,
} from '../utils/batchTraceability';

export const OrderCollationView: React.FC = () => {
  const {
    orders,
    products,
    batches,
    supplies,
    pendingCollation,
    updateOrder,
    updateOrderStatus,
    fulfillOrder,
    setViewingInvoiceOrder,
    deleteOrder,
    openLogBatchModal,
    setActiveTab,
  } = useApp();

  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [confirmBatchFulfill, setConfirmBatchFulfill] = useState(false);

  const [deliveryFilter, setDeliveryFilter] = useState<'all' | DeliveryMethod>('all');
  const [packedItems, setPackedItems] = useState<Record<string, boolean>>({});

  // Feature 2: Shopping List state
  const [shoppingMode, setShoppingMode] = useState<'deficit' | 'all_pending'>('deficit');
  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const [copiedList, setCopiedList] = useState(false);

  const activeOrders = orders
    .filter((o) => o.status === 'pending' || o.status === 'in_production' || o.status === 'ready')
    .filter((o) => (deliveryFilter === 'all' ? true : o.deliveryMethod === deliveryFilter));

  const readyOrders = activeOrders.filter((o) => o.status === 'ready');

  const totalBottlesToPack = pendingCollation.reduce((acc, c) => acc + c.totalBottlesOrdered, 0);
  const totalStockDeficit = pendingCollation.reduce((acc, c) => acc + c.stockDeficit, 0);
  const totalPendingValue = activeOrders.reduce((acc, o) => acc + o.total, 0);
  const totalPendingProfit = activeOrders.reduce((acc, o) => acc + o.totalGrossProfit, 0);

  const shoppingList = useMemo(
    () => generateShoppingList(pendingCollation, products, shoppingMode),
    [pendingCollation, products, shoppingMode]
  );

  const totalEstimatedShoppingSpend = useMemo(
    () => shoppingList.reduce((sum, item) => sum + item.estimatedCost, 0),
    [shoppingList]
  );

  // Packaging readiness check against raw packaging supplies
  const packagingReadiness = useMemo(() => {
    const needed125 = pendingCollation
      .filter((c) => c.bottleSize.includes('125'))
      .reduce((s, c) => s + c.totalBottlesOrdered, 0);
    const needed200 = pendingCollation
      .filter((c) => c.bottleSize.includes('200') || c.bottleSize.includes('250'))
      .reduce((s, c) => s + c.totalBottlesOrdered, 0);
    const needed500 = pendingCollation
      .filter((c) => c.bottleSize.includes('500'))
      .reduce((s, c) => s + c.totalBottlesOrdered, 0);
    const neededAll = pendingCollation.reduce((s, c) => s + c.totalBottlesOrdered, 0);

    return supplies
      .filter((s) => s.category !== 'ingredients')
      .map((s) => {
        const tag = s.bottleSizeTag || '';
        const required = tag.includes('125')
          ? needed125
          : tag.includes('200') || tag.includes('250')
          ? needed200
          : tag.includes('500')
          ? needed500
          : neededAll;
        const shortfall = Math.max(0, required - s.stockCount);
        return {
          ...s,
          required,
          shortfall,
          isLow: s.stockCount <= s.minStockAlert,
        };
      });
  }, [pendingCollation, supplies]);

  const togglePacked = (key: string) => {
    setPackedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleIngredient = (id: string) => {
    setCheckedIngredients((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyShoppingList = async () => {
    const modeLabel =
      shoppingMode === 'deficit' ? 'Deficit Cooking Run' : 'All Active Pending Orders';
    const lines = [
      `Renee's Artisanal — Kitchen Shopping List (${modeLabel})`,
      `Estimated Spend: $${totalEstimatedShoppingSpend.toFixed(2)}`,
      '----------------------------------------',
      ...shoppingList.map(
        (item) =>
          `[${checkedIngredients[item.id] ? 'x' : ' '}] ${item.quantity} ${item.unit} — ${item.name} (~$${item.estimatedCost.toFixed(2)})`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedList(true);
      setTimeout(() => setCopiedList(false), 2500);
    } catch {
      // Clipboard blocked fallback ignored safely
    }
  };

  const categoryTitles: Record<ShoppingCategory, string> = {
    produce: 'Fresh Peppers & Produce',
    pantry: 'Vinegar, Coconut & Island Spices',
    packaging: 'Glass Bottles, Caps & Vinyl Labels',
  };

  return (
    <div className="space-y-6">
      {/* Collation Header & Controls */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-1.5 bg-red-100 text-red-700 rounded-lg">
              <Layers className="w-5 h-5" />
            </span>
            <h2 className="font-serif-brand text-2xl font-bold text-stone-900">
              Kitchen Batch Collation &amp; Packing Center
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-stone-500">
            Real-time collation of open orders &amp; Trio Bundles. Cook deficits, generate market shopping lists, and auto-deduct shelf stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => openLogBatchModal()}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-100 hover:bg-amber-200 text-amber-950 rounded-xl text-xs font-bold cursor-pointer border border-amber-300 transition"
          >
            <ChefHat className="w-4 h-4 text-red-700" />
            <span>Log Cooked Batch</span>
          </button>

          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold cursor-pointer border border-stone-300 transition"
          >
            <Printer className="w-4 h-4" />
            <span>Print Collation Sheet</span>
          </button>

          {readyOrders.length > 0 && (
            <button
              onClick={() => setConfirmBatchFulfill(true)}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-sm transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Fulfill All Ready ({readyOrders.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Cards for Collation */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-amber-950 text-amber-50 rounded-xl p-4 border border-amber-900 shadow-sm">
          <div className="text-[11px] uppercase font-bold tracking-wider text-amber-400">
            Total Bottles Ordered
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono-numbers mt-1 text-white">
            {totalBottlesToPack} <span className="text-xs font-normal text-amber-300">bottles</span>
          </div>
          <div className="text-xs text-amber-300/80 mt-1">
            Across {activeOrders.length} active orders
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 border border-stone-200 shadow-sm">
          <div className="text-[11px] uppercase font-bold tracking-wider text-stone-500">
            Stock Deficit to Cook
          </div>
          <div
            className={`text-2xl sm:text-3xl font-extrabold font-mono-numbers mt-1 ${
              totalStockDeficit > 0 ? 'text-red-600' : 'text-emerald-600'
            }`}
          >
            {totalStockDeficit > 0 ? `-${totalStockDeficit}` : '0'}{' '}
            <span className="text-xs font-normal text-stone-500">bottles</span>
          </div>
          <div className="text-xs text-stone-500 mt-1">
            {totalStockDeficit > 0 ? 'Need batch brew immediately' : 'Shelf inventory sufficient'}
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 border border-stone-200 shadow-sm">
          <div className="text-[11px] uppercase font-bold tracking-wider text-stone-500">
            Pending Order Revenue
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono-numbers mt-1 text-stone-900">
            ${totalPendingValue.toFixed(2)}
          </div>
          <div className="text-xs text-stone-500 mt-1">Awaiting dispatch/delivery</div>
        </div>

        <div className="bg-white rounded-xl p-4 border border-stone-200 shadow-sm">
          <div className="text-[11px] uppercase font-bold tracking-wider text-stone-500">
            Expected Gross Profit
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono-numbers mt-1 text-emerald-700">
            +${totalPendingProfit.toFixed(2)}
          </div>
          <div className="text-xs text-emerald-600 font-semibold mt-1">
            {totalPendingValue > 0 ? ((totalPendingProfit / totalPendingValue) * 100).toFixed(1) : 0}% average margin
          </div>
        </div>
      </div>

      {/* SECTION 1: Kitchen Batch Production Matrix */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-red-50 text-red-600 rounded-lg">
              <ChefHat className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif-brand text-lg font-bold text-stone-900">
                1. Kitchen Bottling &amp; Prep Matrix
              </h3>
              <p className="text-xs text-stone-500">
                Aggregated sauce bottle counts (including expanded Trio Bundles) vs. current shelf inventory.
              </p>
            </div>
          </div>
          {totalStockDeficit > 0 && (
            <span className="bg-red-100 text-red-800 text-xs font-bold px-3 py-1 rounded-full border border-red-300">
              Cook {totalStockDeficit} bottles to satisfy backlog
            </span>
          )}
        </div>

        {pendingCollation.length === 0 ? (
          <div className="py-8 text-center text-stone-500 text-sm">
            No pending items to collate. All orders are fulfilled!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-50/60 text-stone-600 uppercase text-[11px] tracking-wider">
                  <th className="py-3 px-3">Sauce Recipe</th>
                  <th className="py-3 px-3">Size &amp; Heat</th>
                  <th className="py-3 px-3 text-center">Needed</th>
                  <th className="py-3 px-3 text-center">In Stock</th>
                  <th className="py-3 px-3 text-center">Production Deficit</th>
                  <th className="py-3 px-3 text-right">Order Revenue</th>
                  <th className="py-3 px-3 text-right">Est. Profit</th>
                  <th className="py-3 px-3 text-right">Kitchen Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {pendingCollation.map((col) => {
                  const hasDeficit = col.stockDeficit > 0;
                  return (
                    <tr
                      key={col.productId}
                      className={
                        hasDeficit
                          ? 'bg-red-50/40 hover:bg-red-50/70'
                          : 'hover:bg-stone-50/80'
                      }
                    >
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <ProductLabelThumb productName={col.productName} size="xs" />
                          <div>
                            <div className="font-bold text-stone-900 text-sm">{col.productName}</div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {col.orderNumbers.map((ordNum) => (
                                <span
                                  key={ordNum}
                                  className="text-[10px] bg-stone-100 text-stone-600 px-1.5 py-0.5 rounded border border-stone-200 font-mono-numbers"
                                >
                                  {ordNum}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="text-stone-700 font-medium">{formatBottleSizeDisplay(col.bottleSize)}</div>
                        <div className="text-red-600 text-[11px] font-bold">
                          {'🌶️'.repeat(col.heatLevel)}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="font-mono-numbers text-sm font-bold text-stone-900">
                          {col.totalBottlesOrdered}
                        </span>
                        <span className="text-[10px] text-stone-400 block">bottles</span>
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="font-mono-numbers text-sm font-semibold text-stone-700">
                          {col.currentStock}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        {hasDeficit ? (
                          <div className="inline-flex items-center gap-1 bg-red-100 text-red-800 border border-red-300 font-bold px-2.5 py-1 rounded-full text-xs">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>Need +{col.stockDeficit}</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full text-xs font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Stock Ready</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-numbers font-bold text-stone-900">
                        ${col.totalExpectedRevenue.toFixed(2)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-numbers font-bold text-emerald-700">
                        +${col.totalExpectedProfit.toFixed(2)}
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <button
                          onClick={() =>
                            openLogBatchModal(
                              col.productId,
                              hasDeficit ? col.stockDeficit : 12
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1 transition ${
                            hasDeficit
                              ? 'bg-red-600 hover:bg-red-700 text-white shadow-xs'
                              : 'bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300'
                          }`}
                        >
                          <ChefHat className="w-3.5 h-3.5" />
                          <span>{hasDeficit ? `Cook +${col.stockDeficit}` : 'Log Batch'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Packaging Supplies Readiness Strip */}
        {packagingReadiness.length > 0 && (
          <div className="mt-5 pt-4 border-t border-stone-200">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Box className="w-4 h-4 text-amber-800" />
                <span className="text-xs font-bold uppercase tracking-wider text-stone-700">
                  Packaging Stock Readiness Check (Empty Bottles, Caps &amp; Labels)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('products')}
                className="text-xs font-semibold text-amber-800 hover:text-amber-950 cursor-pointer"
              >
                Manage Supplies →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {packagingReadiness.map((item) => (
                <div
                  key={item.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                    item.shortfall > 0
                      ? 'bg-red-50 border-red-200'
                      : item.isLow
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-stone-50 border-stone-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-stone-900 truncate">{item.name}</div>
                    <div className="text-[11px] text-stone-500 font-mono-numbers">
                      Need {item.required} · Have {item.stockCount} · ${item.unitCost.toFixed(2)}/ea
                    </div>
                  </div>
                  {item.shortfall > 0 ? (
                    <span className="text-[11px] font-bold text-red-700 shrink-0 font-mono-numbers">
                      Short -{item.shortfall}
                    </span>
                  ) : item.isLow ? (
                    <span className="text-[11px] font-bold text-amber-800 shrink-0">
                      Low Alert
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                      Ready
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-2.5 text-[11px] text-stone-500 font-mono-numbers">
              Active Label Requirement: <strong className="text-stone-800">{totalBottlesToPack} labels</strong> × ${LABEL_UNIT_COST.toFixed(2)}/label ={' '}
              <strong className="text-amber-900">${(totalBottlesToPack * LABEL_UNIT_COST).toFixed(2)}</strong>
            </div>
          </div>
        )}
      </div>

      {/* SECTION 2: Feature 2 — Ingredient & Packaging Shopping List Generator */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-50 text-emerald-700 rounded-lg">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif-brand text-lg font-bold text-stone-900">
                2. Raw Ingredient &amp; Packaging Shopping List
              </h3>
              <p className="text-xs text-stone-500">
                Auto-calculated Scotch Bonnets, ginger, pineapples, coconut cream, woozy bottles &amp; vinyl labels (${LABEL_UNIT_COST.toFixed(2)}/bottle) for your next cook.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-stone-100 p-1 border border-stone-200 text-xs">
              <button
                onClick={() => setShoppingMode('deficit')}
                className={`px-3 py-1 rounded-lg font-semibold cursor-pointer transition ${
                  shoppingMode === 'deficit'
                    ? 'bg-amber-950 text-white shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Deficit Only ({totalStockDeficit} btls)
              </button>
              <button
                onClick={() => setShoppingMode('all_pending')}
                className={`px-3 py-1 rounded-lg font-semibold cursor-pointer transition ${
                  shoppingMode === 'all_pending'
                    ? 'bg-amber-950 text-white shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                All Active Orders ({totalBottlesToPack} btls)
              </button>
            </div>

            {shoppingList.length > 0 && (
              <button
                onClick={handleCopyShoppingList}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-900 hover:bg-black text-amber-100 rounded-xl text-xs font-semibold cursor-pointer transition"
              >
                {copiedList ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy List</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {shoppingList.length === 0 ? (
          <div className="p-6 text-center bg-stone-50 rounded-xl border border-dashed border-stone-300 text-xs text-stone-500">
            {shoppingMode === 'deficit'
              ? 'Zero stock deficit right now — shelf inventory covers all pending orders! Switch to "All Active Orders" to preview full batch ingredients.'
              : 'No pending bottle orders to generate a shopping list from.'}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['produce', 'pantry', 'packaging'] as ShoppingCategory[]).map((cat) => {
                const catItems = shoppingList.filter((i) => i.category === cat);
                if (catItems.length === 0) return null;
                return (
                  <div
                    key={cat}
                    className="bg-stone-50/70 rounded-xl border border-stone-200 p-4 space-y-2.5"
                  >
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-amber-950 border-b border-stone-200 pb-1.5">
                      {categoryTitles[cat]}
                    </h4>
                    <div className="space-y-2">
                      {catItems.map((item) => {
                        const checked = !!checkedIngredients[item.id];
                        return (
                          <label
                            key={item.id}
                            className={`flex items-start gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition ${
                              checked
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900 line-through opacity-70'
                                : 'bg-white border-stone-200 text-stone-800 hover:border-amber-300'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleIngredient(item.id)}
                              className="mt-0.5 rounded text-amber-700 focus:ring-amber-500"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-stone-900">
                                <span className="font-mono-numbers text-amber-900">
                                  {item.quantity} {item.unit}
                                </span>{' '}
                                — {item.name}
                              </div>
                              <div className="flex items-center justify-between text-[10px] text-stone-500 mt-0.5">
                                <span className="truncate">{item.sauceSources.join(', ')}</span>
                                <span className="font-mono-numbers font-semibold text-stone-700 ml-2">
                                  ~${item.estimatedCost.toFixed(2)}
                                </span>
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-100 text-xs">
              <span className="text-stone-500">
                Checklist items checked:{' '}
                <strong className="text-stone-800">
                  {shoppingList.filter((i) => checkedIngredients[i.id]).length} / {shoppingList.length}
                </strong>
              </span>
              <span className="font-mono-numbers font-bold text-stone-900 text-sm">
                Estimated Market &amp; Packaging Spend:{' '}
                <span className="text-amber-900">${totalEstimatedShoppingSpend.toFixed(2)}</span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* SECTION 3: Order-by-Order Packing Checklist & Run Sheet */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-amber-50 text-amber-700 rounded-lg">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif-brand text-lg font-bold text-stone-900">
                3. Packing Checklist &amp; Delivery Run Sheet
              </h3>
              <p className="text-xs text-stone-500">
                Moving an order to <strong>Ready / Packed</strong> or <strong>Fulfilled</strong> automatically deducts bottles from shelf stock.
              </p>
            </div>
          </div>

          {/* Delivery Method Filter */}
          <div className="flex items-center gap-2 text-xs">
            <Filter className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-stone-500 font-medium">Filter method:</span>
            <select
              value={deliveryFilter}
              onChange={(e) => setDeliveryFilter(e.target.value as 'all' | DeliveryMethod)}
              className="bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-1.5 text-xs text-stone-800 font-medium focus:ring-1 focus:ring-amber-500"
            >
              <option value="all">All Delivery Methods</option>
              <option value="local_delivery">Local Doorstep Delivery</option>
              <option value="pickup">Customer Pickup</option>
              <option value="shipping">Mail / Postal Shipping</option>
              <option value="market_pickup">Farmers Market Pickup</option>
            </select>
          </div>
        </div>

        {activeOrders.length === 0 ? (
          <div className="py-10 text-center bg-stone-50 rounded-xl border border-dashed border-stone-300">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <h4 className="font-bold text-stone-800 text-sm">Packing Queue Clear</h4>
            <p className="text-xs text-stone-500 mt-1">No active orders matching this filter.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {activeOrders.map((ord) => {
              const allItemsChecked = ord.items.every(
                (_, idx) => packedItems[`${ord.id}-${idx}`] === true
              );
              const totalOrderBottles = getOrderBottleCount(ord);

              return (
                <div
                  key={ord.id}
                  className={`rounded-xl border transition-all ${
                    allItemsChecked
                      ? 'border-emerald-300 bg-emerald-50/20'
                      : ord.status === 'ready'
                      ? 'border-blue-300 bg-blue-50/20'
                      : 'border-stone-200 bg-white'
                  } p-4 sm:p-5`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono-numbers font-bold text-amber-950 text-base">
                        {ord.orderNumber}
                      </span>
                      <span className="text-sm font-bold text-stone-900">{ord.customerName}</span>
                      <span className="text-xs text-stone-500 hidden sm:inline">
                        ({ord.customerPhone})
                      </span>
                      <span className="text-[11px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded bg-stone-100 text-stone-700 border border-stone-200">
                        {ord.deliveryMethod.replace('_', ' ')}
                      </span>
                      {ord.inventoryDeducted && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                          Stock Deducted
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={ord.status}
                        onChange={(e) =>
                          updateOrderStatus(ord.id, e.target.value as Order['status'])
                        }
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg border cursor-pointer ${
                          ord.status === 'ready'
                            ? 'bg-blue-100 text-blue-800 border-blue-300'
                            : ord.status === 'in_production'
                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                            : 'bg-red-100 text-red-800 border-red-300'
                        }`}
                      >
                        <option value="pending">Pending</option>
                        <option value="in_production">In Production</option>
                        <option value="ready">Ready / Packed</option>
                        <option value="fulfilled">Fulfilled</option>
                      </select>

                      <button
                        onClick={() => fulfillOrder(ord.id)}
                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Fulfill</span>
                      </button>

                      {batches.length > 0 &&
                        ord.items.some((item) =>
                          item.isBundle && item.bundleComponents
                            ? item.bundleComponents.some((bc) => !bc.batchCode)
                            : !item.batchCode
                        ) && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextItems = applyFifoLotsToItems(ord.items, batches, orders, {
                                excludeOrderId: ord.id,
                                overwrite: false,
                              });
                              updateOrder(ord.id, {
                                items: nextItems,
                                batchCode: buildOrderBatchSummary(nextItems, ord.batchCode),
                              });
                            }}
                            className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-semibold rounded-lg cursor-pointer"
                            title="Auto-assign oldest unexpired batch lots (FIFO) to each item"
                          >
                            Assign FIFO Lots
                          </button>
                        )}

                      <button
                        onClick={() => setViewingInvoiceOrder(ord)}
                        className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-medium rounded-lg cursor-pointer"
                        title="View Packing Slip"
                      >
                        Slip
                      </button>

                      <button
                        onClick={() => setOrderToDelete(ord)}
                        className="p-1 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer transition"
                        title="Delete order"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Address & Notes */}
                  <div className="py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600">
                    <div className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-stone-400" />
                      <span>{ord.deliveryAddress}</span>
                    </div>
                    {ord.dueDate && (
                      <div className="flex items-center gap-1 text-amber-800 font-medium">
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        <span>Due: {ord.dueDate}</span>
                      </div>
                    )}
                    {ord.notes && (
                      <div className="w-full text-stone-500 italic bg-amber-50/60 p-2 rounded mt-1 border border-amber-100">
                        Note: "{ord.notes}"
                      </div>
                    )}
                  </div>

                  {/* Items Packing Checklist */}
                  <div className="mt-3 pt-3 border-t border-stone-100 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                      Bottle Items ({totalOrderBottles} total bottles):
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {ord.items.map((item, idx) => {
                        const checkKey = `${ord.id}-${idx}`;
                        const isChecked = !!packedItems[checkKey];
                        const needsRefrigeration =
                          item.productName.toLowerCase().includes('coconut') ||
                          Boolean(
                            item.isBundle &&
                              item.bundleComponents?.some((bc) =>
                                bc.productName.toLowerCase().includes('coconut')
                              )
                          );
                        return (
                          <label
                            key={checkKey}
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition ${
                              isChecked
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-900 line-through opacity-75'
                                : item.isBundle
                                ? 'bg-amber-50/70 border-amber-200 text-stone-800 hover:bg-amber-50'
                                : 'bg-stone-50 border-stone-200 text-stone-800 hover:bg-stone-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => togglePacked(checkKey)}
                              className="mt-1 rounded text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer shrink-0"
                            />
                            <ProductLabelThumb
                              productName={item.productName}
                              isBundle={item.isBundle}
                              size="xs"
                            />
                            <div className="flex-1 min-w-0">
                              <span className="font-bold text-stone-900 font-mono-numbers">
                                {item.quantity}x
                              </span>{' '}
                              <span className="font-semibold">{item.productName}</span>
                              {item.isBundle && item.bundleComponents && (
                                <span className="text-[10px] text-amber-900 block mt-0.5">
                                  Pack:{' '}
                                  {item.bundleComponents
                                    .map((bc) => `${bc.quantityPerBundle * item.quantity}x ${bc.productName}`)
                                    .join(', ')}
                                </span>
                              )}
                              <span className="text-[10px] text-stone-400 block">
                                {formatBottleSizeDisplay(item.bottleSize)}
                              </span>
                              {item.isBundle && item.bundleComponents ? (
                                <span className="text-[10px] font-mono-numbers text-amber-900 block mt-0.5">
                                  {item.bundleComponents
                                    .map((bc) => {
                                      const fifo = !bc.batchCode
                                        ? suggestFifoBatchForProduct(bc.productId, batches, orders, {
                                            excludeOrderId: ord.id,
                                          })
                                        : null;
                                      const tag = bc.batchCode
                                        ? bc.batchCode
                                        : fifo
                                        ? `FIFO ${fifo.batch.batchCode}`
                                        : null;
                                      return tag ? `${bc.productName.split(' ')[0]}:${tag}` : null;
                                    })
                                    .filter(Boolean)
                                    .join(' · ') || 'No lot assigned'}
                                </span>
                              ) : (
                                (() => {
                                  const fifo = !item.batchCode
                                    ? suggestFifoBatchForProduct(item.productId, batches, orders, {
                                        excludeOrderId: ord.id,
                                      })
                                    : null;
                                  if (item.batchCode) {
                                    return (
                                      <span className="text-[10px] font-mono-numbers font-semibold text-emerald-800 block mt-0.5">
                                        Lot: {item.batchCode}
                                      </span>
                                    );
                                  }
                                  if (fifo) {
                                    return (
                                      <span className="text-[10px] font-mono-numbers text-amber-800 block mt-0.5">
                                        Pull FIFO: {fifo.batch.batchCode} ({fifo.remainingBottles} left)
                                      </span>
                                    );
                                  }
                                  return null;
                                })()
                              )}
                              {needsRefrigeration && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-800 mt-0.5">
                                  <Snowflake className="w-3 h-3 text-sky-700" />
                                  <span>Keep Refrigerated</span>
                                </span>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Order Financials Bar */}
                  <div className="mt-3 pt-2 flex items-center justify-between text-xs text-stone-500 border-t border-stone-100 font-mono-numbers">
                    <div>
                      Order Subtotal: <strong className="text-stone-800">${ord.subtotal.toFixed(2)}</strong>
                      {ord.deliveryFee > 0 && <span> + ${ord.deliveryFee.toFixed(2)} delivery</span>}
                    </div>
                    <div className="space-x-3">
                      <span>
                        Cost: <strong>${ord.totalProductionCost.toFixed(2)}</strong>
                      </span>
                      <span className="text-emerald-700 font-bold">
                        Profit: +${ord.totalGrossProfit.toFixed(2)} ({ord.profitMarginPercent.toFixed(0)}%)
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 4: Recent Cooked Batches */}
      {batches.length > 0 && (
        <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm">
          <h3 className="font-serif-brand text-base font-bold text-stone-900 mb-3">
            Recent Kitchen Batch Logs
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {batches.slice(0, 6).map((b) => (
              <div
                key={b.id}
                className="p-3 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-mono-numbers font-bold text-amber-950">{b.batchCode}</div>
                  <div className="font-semibold text-stone-900">{b.productName}</div>
                  <div className="text-[10px] text-stone-500 flex items-center gap-1 mt-0.5">
                    <Calendar className="w-3 h-3" />
                    <span>
                      {b.cookedDate} • Best by {b.bestByDate}
                    </span>
                  </div>
                </div>
                <div className="text-right font-mono-numbers">
                  <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                    +{b.quantityCooked} btls
                  </span>
                  <div className="text-[10px] text-stone-500 mt-1">
                    ${b.unitCost.toFixed(2)}/btl
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Batch Fulfill Ready Confirmation Modal */}
      <ConfirmationModal
        isOpen={confirmBatchFulfill}
        title="Fulfill All Ready Orders"
        message={`Mark all ${readyOrders.length} Ready orders as Fulfilled and lock their financial totals?`}
        confirmText={`Fulfill ${readyOrders.length} Orders`}
        cancelText="Cancel"
        onConfirm={() => {
          readyOrders.forEach((o) => fulfillOrder(o.id));
          setConfirmBatchFulfill(false);
        }}
        onCancel={() => setConfirmBatchFulfill(false)}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={!!orderToDelete}
        title={`Delete Order ${orderToDelete?.orderNumber || ''}`}
        message="Are you sure you want to permanently delete this order? If it was marked Ready, deducted bottles will return to shelf stock."
        confirmText="Yes, Delete Order"
        cancelText="Cancel"
        isDestructive={true}
        itemDetails={
          orderToDelete
            ? [
                { label: 'Customer', value: orderToDelete.customerName },
                {
                  label: 'Sauces to Pack',
                  value: `${getOrderBottleCount(orderToDelete)} bottles`,
                },
                { label: 'Order Total', value: `$${orderToDelete.total.toFixed(2)}` },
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
