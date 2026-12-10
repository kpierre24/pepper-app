import React, { useState, useMemo } from 'react';
import { useApp, getOrderBottleCount } from '../context/AppContext';
import { Order, OrderStatus, PaymentStatus } from '../types';
import {
  ShoppingBag,
  Plus,
  Search,
  CheckCircle2,
  Printer,
  Edit2,
  Trash2,
  Lock,
  Download,
  Copy,
  Check,
  DollarSign,
  AlertCircle,
  Snowflake,
} from 'lucide-react';
import { ConfirmationModal } from './ConfirmationModal';
import { ProductLabelThumb } from './ProductLabelThumb';
import { LABEL_UNIT_COST, formatBottleSizeDisplay } from '../data/labelAssets';
import { downloadCSV, buildWhatsAppOrderMessage } from '../utils/exportAndShare';
import { getOrderDistinctLots } from '../utils/batchTraceability';
import { MonthlyPeriodBar } from './MonthlyPeriodBar';
import { formatMonthShort } from '../utils/accountingPeriod';

export const OrdersList: React.FC = () => {
  const {
    periodOrders,
    setIsNewOrderModalOpen,
    updateOrderStatus,
    fulfillOrder,
    markOrderPaid,
    deleteOrder,
    setViewingInvoiceOrder,
    setEditingOrder,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentStatus>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    periodOrders.forEach((o) => (o.tags || []).forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [periodOrders]);

  // Accounts Receivable & Payment Aging (for active/unpaid non-cancelled orders in period)
  const arAging = useMemo(() => {
    const now = Date.now();
    let totalUnpaid = 0;
    let unpaidCount = 0;
    let bucket0_14 = 0;
    let bucket15_30 = 0;
    let bucket30Plus = 0;

    periodOrders.forEach((o) => {
      if (o.status === 'cancelled' || o.paymentStatus === 'paid') return;
      const createdTime = new Date(o.createdAt).getTime();
      const ageDays = Number.isNaN(createdTime)
        ? 0
        : Math.max(0, Math.floor((now - createdTime) / (1000 * 60 * 60 * 24)));

      totalUnpaid += o.total;
      unpaidCount += 1;
      if (ageDays <= 14) {
        bucket0_14 += o.total;
      } else if (ageDays <= 30) {
        bucket15_30 += o.total;
      } else {
        bucket30Plus += o.total;
      }
    });

    return {
      totalUnpaid,
      unpaidCount,
      bucket0_14,
      bucket15_30,
      bucket30Plus,
    };
  }, [periodOrders]);

  // Filtered orders
  const filteredOrders = useMemo(() => {
    return periodOrders.filter((ord) => {
      if (statusFilter !== 'all' && ord.status !== statusFilter) {
        return false;
      }
      if (paymentFilter !== 'all' && ord.paymentStatus !== paymentFilter) {
        return false;
      }
      if (tagFilter !== 'all' && !(ord.tags || []).includes(tagFilter)) {
        return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesNumber = ord.orderNumber.toLowerCase().includes(query);
        const matchesCustomer = ord.customerName.toLowerCase().includes(query);
        const matchesItems = ord.items.some((i) => i.productName.toLowerCase().includes(query));
        const matchesCity = ord.deliveryAddress.toLowerCase().includes(query);
        const matchesLot =
          (ord.batchCode || '').toLowerCase().includes(query) ||
          ord.items.some(
            (i) =>
              (i.batchCode || '').toLowerCase().includes(query) ||
              Boolean(i.bundleComponents?.some((bc) => (bc.batchCode || '').toLowerCase().includes(query)))
          );
        const matchesTags = (ord.tags || []).some((t) => t.toLowerCase().includes(query));
        return matchesNumber || matchesCustomer || matchesItems || matchesCity || matchesLot || matchesTags;
      }
      return true;
    });
  }, [periodOrders, statusFilter, paymentFilter, tagFilter, searchQuery]);

  // Aggregate stats for filtered view
  const filteredStats = useMemo(() => {
    const totalRev = filteredOrders.reduce((sum, o) => sum + o.total, 0);
    const totalCost = filteredOrders.reduce((sum, o) => sum + o.totalProductionCost, 0);
    const totalProfit = filteredOrders.reduce((sum, o) => sum + o.totalGrossProfit, 0);
    const totalBottles = filteredOrders.reduce(
      (sum, o) => sum + getOrderBottleCount(o),
      0
    );
    const margin = totalRev > 0 ? (totalProfit / totalRev) * 100 : 0;
    return { totalRev, totalCost, totalProfit, totalBottles, margin };
  }, [filteredOrders]);

  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [deleteToast, setDeleteToast] = useState<string | null>(null);

  const handleDelete = (order: Order) => {
    setOrderToDelete(order);
  };

  const confirmDeleteOrder = () => {
    if (!orderToDelete) return;
    const deletedNum = orderToDelete.orderNumber;
    deleteOrder(orderToDelete.id);
    setOrderToDelete(null);
    setDeleteToast(`Order ${deletedNum} deleted successfully.`);
    setTimeout(() => {
      setDeleteToast(null);
    }, 3500);
  };

  const handleCopyWhatsApp = async (ord: Order) => {
    const message = buildWhatsAppOrderMessage(ord);
    try {
      await navigator.clipboard.writeText(message);
      setCopiedOrderId(ord.id);
      setTimeout(() => {
        setCopiedOrderId((curr) => (curr === ord.id ? null : curr));
      }, 2200);
    } catch {
      // ignore clipboard errors safely
    }
  };

  const handleExportCSV = () => {
    const headers = [
      'Order Number',
      'Date',
      'Customer',
      'Phone',
      'Email',
      'Delivery Method',
      'Status',
      'Payment Status',
      'Paid At',
      'Batch Lot',
      'Bottles',
      'Items Summary',
      'Subtotal ($)',
      'Discount ($)',
      'Delivery Fee ($)',
      'Total ($)',
      'Production Cost ($)',
      'Gross Profit ($)',
      'Margin (%)',
      'Delivery Address',
    ];
    const rows = filteredOrders.map((o) => [
      o.orderNumber,
      o.createdAt.slice(0, 10),
      o.customerName,
      o.customerPhone,
      o.customerEmail,
      o.deliveryMethod,
      o.status,
      o.paymentStatus,
      o.paidAt ? o.paidAt.slice(0, 10) : '',
      getOrderDistinctLots(o).join(' | '),
      getOrderBottleCount(o),
      o.items.map((i) => `${i.quantity}x ${i.productName} (${i.bottleSize})`).join('; '),
      o.subtotal.toFixed(2),
      o.discount.toFixed(2),
      o.deliveryFee.toFixed(2),
      o.total.toFixed(2),
      o.totalProductionCost.toFixed(2),
      o.totalGrossProfit.toFixed(2),
      o.profitMarginPercent.toFixed(1),
      o.deliveryAddress,
    ]);
    downloadCSV(
      `renees-artisanal-orders-${new Date().toISOString().split('T')[0]}.csv`,
      headers,
      rows
    );
  };

  const statusCounts = useMemo(() => {
    return {
      all: periodOrders.length,
      pending: periodOrders.filter((o) => o.status === 'pending').length,
      in_production: periodOrders.filter((o) => o.status === 'in_production').length,
      ready: periodOrders.filter((o) => o.status === 'ready').length,
      fulfilled: periodOrders.filter((o) => o.status === 'fulfilled').length,
      cancelled: periodOrders.filter((o) => o.status === 'cancelled').length,
    };
  }, [periodOrders]);

  return (
    <div className="space-y-6">
      <MonthlyPeriodBar contextLabel="Orders & Receivables" />

      {/* Header & New Order Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-amber-100 text-amber-800 rounded-lg">
              <ShoppingBag className="w-5 h-5" />
            </span>
            <h2 className="font-serif-brand text-2xl font-bold text-stone-900">
              Orders Management &amp; Receivables
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-stone-500 mt-1">
            Track orders, collect unpaid wholesale invoices, copy WhatsApp order summaries, and trace batch lots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 font-semibold text-xs px-3.5 py-2.5 rounded-xl border border-stone-300 cursor-pointer whitespace-nowrap transition"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => setIsNewOrderModalOpen(true)}
            className="flex items-center gap-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-semibold text-sm px-4 py-2.5 rounded-xl shadow-md border border-red-400/40 cursor-pointer whitespace-nowrap transition transform active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>New Order</span>
          </button>
        </div>
      </div>

      {/* Accounts Receivable & Payment Aging Summary */}
      {arAging.unpaidCount > 0 && (
        <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 sm:p-5 shadow-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-amber-100 text-amber-800 rounded-lg shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-amber-900">
                  Accounts Receivable &amp; Payment Aging ({arAging.unpaidCount} Open)
                </div>
                <div className="text-sm font-semibold text-stone-800 mt-0.5">
                  <span className="font-mono-numbers font-extrabold text-amber-950">
                    ${arAging.totalUnpaid.toFixed(2)}
                  </span>{' '}
                  awaiting collection across unpaid &amp; COD shipments
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-3 text-xs font-mono-numbers tabular-nums">
              <button
                type="button"
                onClick={() => setPaymentFilter(paymentFilter === 'pending' ? 'all' : 'pending')}
                className="bg-white px-3 py-2 rounded-xl border border-amber-200 text-left hover:border-amber-400 cursor-pointer transition"
              >
                <span className="text-[10px] font-sans uppercase font-bold text-stone-500 block">
                  0–14 Days
                </span>
                <span className="font-bold text-stone-900">${arAging.bucket0_14.toFixed(2)}</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentFilter(paymentFilter === 'pending' ? 'all' : 'pending')}
                className="bg-white px-3 py-2 rounded-xl border border-amber-200 text-left hover:border-amber-400 cursor-pointer transition"
              >
                <span className="text-[10px] font-sans uppercase font-bold text-amber-700 block">
                  15–30 Days
                </span>
                <span className="font-bold text-amber-900">${arAging.bucket15_30.toFixed(2)}</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentFilter(paymentFilter === 'pending' ? 'all' : 'pending')}
                className="bg-white px-3 py-2 rounded-xl border border-red-200 text-left hover:border-red-400 cursor-pointer transition"
              >
                <span className="text-[10px] font-sans uppercase font-bold text-red-700 block">
                  30+ Days
                </span>
                <span className="font-bold text-red-700">${arAging.bucket30Plus.toFixed(2)}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filter Tabs & Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status Tabs */}
          <div className="flex flex-wrap gap-1.5 text-xs font-medium">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                statusFilter === 'all'
                  ? 'bg-stone-900 text-white font-bold'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              All ({statusCounts.all})
            </button>
            <button
              onClick={() => setStatusFilter('pending')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                statusFilter === 'pending'
                  ? 'bg-red-600 text-white font-bold'
                  : 'bg-red-50 text-red-700 hover:bg-red-100'
              }`}
            >
              Pending ({statusCounts.pending})
            </button>
            <button
              onClick={() => setStatusFilter('in_production')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                statusFilter === 'in_production'
                  ? 'bg-amber-600 text-white font-bold'
                  : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
              }`}
            >
              In Production ({statusCounts.in_production})
            </button>
            <button
              onClick={() => setStatusFilter('ready')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                statusFilter === 'ready'
                  ? 'bg-blue-600 text-white font-bold'
                  : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
              }`}
            >
              Ready ({statusCounts.ready})
            </button>
            <button
              onClick={() => setStatusFilter('fulfilled')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                statusFilter === 'fulfilled'
                  ? 'bg-emerald-600 text-white font-bold'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              Fulfilled ({statusCounts.fulfilled})
            </button>
            <button
              onClick={() => setStatusFilter('cancelled')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                statusFilter === 'cancelled'
                  ? 'bg-stone-500 text-white font-bold'
                  : 'bg-stone-100 text-stone-500 hover:bg-stone-200'
              }`}
            >
              Cancelled ({statusCounts.cancelled})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Payment Filter */}
            <select
              aria-label="Filter by payment status"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as 'all' | PaymentStatus)}
              className="px-2.5 py-1.5 text-xs font-semibold bg-stone-50 border border-stone-300 rounded-lg text-stone-800 cursor-pointer"
            >
              <option value="all">All Payments</option>
              <option value="pending">Unpaid Invoices</option>
              <option value="cod">Cash on Delivery</option>
              <option value="paid">Paid</option>
            </select>

            {/* Tag Filter */}
            <select
              aria-label="Filter by tag"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold bg-stone-50 border border-stone-300 rounded-lg text-stone-800 cursor-pointer"
            >
              <option value="all">All Tags ({periodOrders.reduce((s, o) => s + (o.tags?.length || 0), 0)})</option>
              {availableTags.map((t) => (
                <option key={t} value={t}>
                  Tag: {t}
                </option>
              ))}
            </select>

            {/* Search Box */}
            <div className="relative min-w-[200px] flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2" />
              <input
                type="text"
                placeholder="Order #, customer, sauce, lot, tag..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-300 rounded-lg text-stone-800 placeholder-stone-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
          </div>
        </div>

        {/* Live Filter Bar Stats */}
        <div className="pt-3 border-t border-stone-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-stone-600 tabular-nums">
          <div>
            Showing: <strong className="text-stone-900">{filteredOrders.length} orders</strong> ({filteredStats.totalBottles} bottles)
          </div>
          <div>
            Revenue: <strong className="text-stone-900 font-mono-numbers">${filteredStats.totalRev.toFixed(2)}</strong>
          </div>
          <div>
            Cost: <strong className="text-stone-700 font-mono-numbers">${filteredStats.totalCost.toFixed(2)}</strong>
          </div>
          <div>
            Gross Profit: <strong className="text-emerald-700 font-mono-numbers">+${filteredStats.totalProfit.toFixed(2)}</strong> ({filteredStats.margin.toFixed(0)}%)
          </div>
        </div>
      </div>

      {/* Orders List Cards */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white p-12 text-center rounded-2xl border border-stone-200">
          <ShoppingBag className="w-12 h-12 text-stone-300 mx-auto mb-3" />
          <h3 className="text-stone-700 font-bold text-base">No orders found</h3>
          <p className="text-xs text-stone-500 mt-1">Try adjusting your filters or search query.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((ord) => {
            const totalBottles = getOrderBottleCount(ord);
            const isCancelled = ord.status === 'cancelled';
            const isFulfilledOrCancelled = ord.status === 'fulfilled' || isCancelled;
            const isPaid = ord.paymentStatus === 'paid';
            const isCopied = copiedOrderId === ord.id;
            const hasCoconutBlaze = ord.items.some(
              (item) =>
                item.productName.toLowerCase().includes('coconut') ||
                Boolean(
                  item.isBundle &&
                    item.bundleComponents?.some((bc) =>
                      bc.productName.toLowerCase().includes('coconut')
                    )
                )
            );
            const orderLabelCost = totalBottles * LABEL_UNIT_COST;

            return (
              <div
                key={ord.id}
                className="bg-white rounded-2xl p-5 border border-stone-200 shadow-sm hover:shadow-md transition"
              >
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono-numbers text-base font-bold bg-amber-50 border border-amber-200 text-amber-950 px-2.5 py-0.5 rounded-lg">
                      {ord.orderNumber}
                    </span>
                    <h3 className="font-bold text-stone-900 text-sm">{ord.customerName}</h3>
                    <span className="text-stone-500">{ord.customerPhone}</span>
                    <span className="text-stone-400" aria-hidden="true">·</span>
                    <span className="text-stone-600 capitalize font-medium">
                      {ord.deliveryMethod.replace('_', ' ')}
                    </span>
                    {ord.tags && ord.tags.map((t) => (
                      <span
                        key={t}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                          t.toLowerCase().includes('urgent')
                            ? 'bg-red-100 text-red-800 border-red-300'
                            : t.toLowerCase().includes('gift')
                            ? 'bg-pink-100 text-pink-800 border-pink-300'
                            : t.toLowerCase().includes('vip')
                            ? 'bg-purple-100 text-purple-800 border-purple-300'
                            : 'bg-amber-100 text-amber-900 border-amber-200'
                        }`}
                      >
                        🏷️ {t}
                      </span>
                    ))}
                    <span
                      className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-md ${
                        isPaid
                          ? 'bg-emerald-100 text-emerald-800'
                          : ord.paymentStatus === 'cod'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {isPaid ? 'Paid' : ord.paymentStatus === 'cod' ? 'Cash on Delivery' : 'Unpaid'}
                    </span>
                    {(() => {
                      const lots = getOrderDistinctLots(ord);
                      if (lots.length === 0) return null;
                      return lots.map((lot) => (
                        <span
                          key={lot}
                          className="font-mono-numbers text-[11px] font-semibold text-amber-900 bg-stone-100 border border-stone-200 px-2 py-0.5 rounded-md"
                        >
                          Lot {lot}
                        </span>
                      ));
                    })()}
                    {ord.inventoryDeducted && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                        Stock Deducted
                      </span>
                    )}
                  </div>

                  {/* Actions & Status Control */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      disabled={isCancelled}
                      value={ord.status}
                      onChange={(e) => updateOrderStatus(ord.id, e.target.value as OrderStatus)}
                      title={isCancelled ? 'Order status is locked once cancelled' : 'Change order status'}
                      className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border ${
                        isCancelled ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer'
                      } ${
                        ord.status === 'fulfilled'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : ord.status === 'ready'
                          ? 'bg-blue-50 text-blue-800 border-blue-300'
                          : ord.status === 'in_production'
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : ord.status === 'cancelled'
                          ? 'bg-stone-100 text-stone-600 border-stone-300'
                          : 'bg-red-50 text-red-800 border-red-300'
                      }`}
                    >
                      <option value="pending">Pending</option>
                      <option value="in_production">In Production</option>
                      <option value="ready">Ready / Packed</option>
                      <option value="fulfilled">Fulfilled</option>
                      <option value="cancelled">Cancelled</option>
                    </select>

                    {!isPaid && !isCancelled && (
                      <button
                        type="button"
                        onClick={() => markOrderPaid(ord.id)}
                        className="px-2.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition"
                        title="Record payment received"
                      >
                        <DollarSign className="w-3.5 h-3.5" />
                        <span>Mark Paid</span>
                      </button>
                    )}

                    {!isFulfilledOrCancelled && (
                      <button
                        onClick={() => fulfillOrder(ord.id)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Fulfill</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyWhatsApp(ord)}
                      className="px-2.5 py-1.5 text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition"
                      title="Copy WhatsApp / SMS order & payment message"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span className="hidden xl:inline">Share</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => setViewingInvoiceOrder(ord)}
                      className="p-1.5 text-stone-600 hover:bg-stone-100 rounded-lg cursor-pointer"
                      title="Invoice / Slip & Bottle Labels"
                    >
                      <Printer className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => setEditingOrder(ord)}
                      className="p-1.5 text-stone-600 hover:bg-stone-100 rounded-lg cursor-pointer"
                      title={isCancelled ? 'View locked cancelled order' : 'Edit order'}
                    >
                      {isCancelled ? <Lock className="w-4 h-4 text-stone-400" /> : <Edit2 className="w-4 h-4" />}
                    </button>

                    <button
                      onClick={() => handleDelete(ord)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                      title="Delete order"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Items & Financial Details */}
                <div className="py-3 grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Items list */}
                  <div className="md:col-span-2 space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Ordered Sauces ({totalBottles} bottles)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ord.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2.5 text-xs bg-stone-50 p-2 rounded-lg border border-stone-100"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ProductLabelThumb
                              productName={item.productName}
                              isBundle={item.isBundle}
                              size="xs"
                            />
                            <div className="truncate pr-1">
                              <span className="font-bold text-amber-950 font-mono-numbers">
                                {item.quantity}x
                              </span>{' '}
                              <span className="font-medium text-stone-800">{item.productName}</span>
                              <span className="text-[10px] text-stone-500 block">
                                {formatBottleSizeDisplay(item.bottleSize)}
                              </span>
                              {item.isBundle && item.bundleComponents ? (
                                item.bundleComponents.some((bc) => bc.batchCode) && (
                                  <span className="text-[10px] font-mono-numbers text-amber-900 block truncate">
                                    Lots:{' '}
                                    {item.bundleComponents
                                      .filter((bc) => bc.batchCode)
                                      .map((bc) => `${bc.productName.split(' ')[0]}:${bc.batchCode}`)
                                      .join(' · ')}
                                  </span>
                                )
                              ) : (
                                item.batchCode && (
                                  <span className="text-[10px] font-mono-numbers text-amber-900 block">
                                    Lot: {item.batchCode}
                                  </span>
                                )
                              )}
                            </div>
                          </div>
                          <div className="text-right flex-shrink-0 font-mono-numbers">
                            <span className="font-bold text-stone-900">${item.subtotal.toFixed(2)}</span>
                            <span className="text-[10px] text-emerald-700 block">
                              +${item.subtotalProfit.toFixed(2)} profit
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {hasCoconutBlaze && (
                      <div className="text-xs text-sky-900 bg-sky-50/80 px-2.5 py-1.5 rounded-lg border border-sky-200 flex items-center gap-1.5 mt-2">
                        <Snowflake className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                        <span>
                          <strong>Cold-Pack Advisory:</strong> Includes Coconut Blaze — keep refrigerated.
                        </span>
                      </div>
                    )}

                    {ord.notes && (
                      <div className="text-xs text-stone-500 italic bg-amber-50/60 p-2 rounded border border-amber-100 mt-2">
                        Note: {ord.notes}
                      </div>
                    )}
                  </div>

                  {/* Financial breakdown card */}
                  <div className="bg-stone-50 rounded-xl p-3.5 border border-stone-200/80 flex flex-col justify-between text-xs space-y-2 tabular-nums">
                    <div className="space-y-1">
                      <div className="flex justify-between text-stone-600">
                        <span>Items Subtotal:</span>
                        <span className="font-mono-numbers font-medium">${ord.subtotal.toFixed(2)}</span>
                      </div>
                      {ord.discount > 0 && (
                        <div className="flex justify-between text-red-600">
                          <span>Discount:</span>
                          <span className="font-mono-numbers">-${ord.discount.toFixed(2)}</span>
                        </div>
                      )}
                      {ord.deliveryFee > 0 && (
                        <div className="flex justify-between text-stone-600">
                          <span>Delivery Fee:</span>
                          <span className="font-mono-numbers">+${ord.deliveryFee.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-stone-900 font-bold border-t border-stone-200 pt-1 text-sm">
                        <span>Order Total:</span>
                        <span className="font-mono-numbers">${ord.total.toFixed(2)}</span>
                      </div>
                    </div>

                    <div className="bg-white p-2.5 rounded-lg border border-stone-200 space-y-1">
                      <div className="flex justify-between text-stone-500 text-[11px]">
                        <span>Labels ({totalBottles} × ${LABEL_UNIT_COST.toFixed(2)}):</span>
                        <span className="font-mono-numbers">${orderLabelCost.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-stone-500 text-[11px]">
                        <span>Total Prod. Cost:</span>
                        <span className="font-mono-numbers">${ord.totalProductionCost.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-emerald-800 font-bold text-xs">
                        <span>Gross Profit:</span>
                        <span className="font-mono-numbers">+${ord.totalGrossProfit.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-stone-500 text-[11px]">
                        <span>Profit Margin:</span>
                        <span className="font-bold text-emerald-700 font-mono-numbers">
                          {ord.profitMarginPercent.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer timestamp & address */}
                <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between text-[11px] text-stone-400 gap-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>Placed: {new Date(ord.createdAt).toLocaleDateString()}</span>
                    {ord.dueDate && <span>Due by: <strong className="text-amber-800">{ord.dueDate}</strong></span>}
                    {ord.fulfilledAt && <span>Fulfilled: {new Date(ord.fulfilledAt).toLocaleDateString()}</span>}
                    {ord.paidAt && <span className="text-emerald-700 font-medium">Paid: {new Date(ord.paidAt).toLocaleDateString()}</span>}
                    {ord.carriedOverFrom && (
                      <span className="text-amber-800 font-medium">
                        · Carried over from {formatMonthShort(ord.carriedOverFrom)}
                      </span>
                    )}
                    {ord.closedInMonthId && (
                      <span className="text-stone-500 font-medium">
                        · Closed in {formatMonthShort(ord.accountingMonth || ord.closedInMonthId)}
                      </span>
                    )}
                  </div>
                  <div>Delivery: {ord.deliveryAddress}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={!!orderToDelete}
        title={`Delete Order ${orderToDelete?.orderNumber || ''}`}
        message="Are you sure you want to permanently delete this order? All collated items, metrics, and billing records for this order will be removed."
        confirmText="Yes, Delete Order"
        cancelText="Keep Order"
        isDestructive={true}
        itemDetails={
          orderToDelete
            ? [
                { label: 'Customer', value: orderToDelete.customerName },
                {
                  label: 'Sauce Bottles',
                  value: `${getOrderBottleCount(orderToDelete)} bottles`,
                },
                { label: 'Order Total', value: `$${orderToDelete.total.toFixed(2)}` },
                { label: 'Status', value: orderToDelete.status.toUpperCase() },
              ]
            : undefined
        }
        onConfirm={confirmDeleteOrder}
        onCancel={() => setOrderToDelete(null)}
      />

      {/* Delete Toast Feedback */}
      {deleteToast && (
        <div className="fixed bottom-5 right-5 z-50 bg-stone-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-stone-700 text-xs font-semibold flex items-center gap-2">
          <Trash2 className="w-4 h-4 text-red-400" />
          <span>{deleteToast}</span>
        </div>
      )}
    </div>
  );
};

