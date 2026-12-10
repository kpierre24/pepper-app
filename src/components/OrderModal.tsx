import React, { useState, useEffect } from 'react';
import { useApp, getOrderBottleCount } from '../context/AppContext';
import { OrderItem, DeliveryMethod, OrderStatus, PaymentStatus, BundleComponent } from '../types';
import {
  X,
  Plus,
  Trash2,
  ShoppingBag,
  Sparkles,
  Lock,
  AlertCircle,
  Snowflake,
} from 'lucide-react';
import { ConfirmationModal } from './ConfirmationModal';
import { ProductLabelThumb } from './ProductLabelThumb';
import { LABEL_UNIT_COST, formatBottleSizeDisplay } from '../data/labelAssets';
import {
  getProductBatchesFifo,
  suggestFifoBatchForProduct,
  applyFifoLotsToItems,
  buildOrderBatchSummary,
} from '../utils/batchTraceability';

export const OrderModal: React.FC = () => {
  const {
    products,
    customers,
    orders,
    batches,
    isNewOrderModalOpen,
    setIsNewOrderModalOpen,
    preselectedCustomerId,
    setPreselectedCustomerId,
    preselectedProductId,
    setPreselectedProductId,
    editingOrder,
    setEditingOrder,
    addOrder,
    updateOrder,
    deleteOrder,
  } = useApp();

  const [isDeleting, setIsDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form State
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('local_delivery');
  const [status, setStatus] = useState<OrderStatus>('pending');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('pending');
  const [dueDate, setDueDate] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [notes, setNotes] = useState('');
  const [discount, setDiscount] = useState<number>(0);
  const [deliveryFee, setDeliveryFee] = useState<number>(0);
  const [tags, setTags] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState('');

  // Line items
  const [items, setItems] = useState<OrderItem[]>([]);

  const selectedCustomer = customers.find((c) => c.id === customerId);
  const isWholesaleCustomer = selectedCustomer?.type === 'wholesale';

  const isLockedTerminal =
    Boolean(editingOrder) && editingOrder?.status === 'cancelled';
  const isEditingFulfilled =
    Boolean(editingOrder) && editingOrder?.status === 'fulfilled';

  const toggleTag = (t: string) => {
    if (tags.includes(t)) {
      setTags(tags.filter((x) => x !== t));
    } else {
      setTags([...tags, t]);
    }
  };

  const addCustomTag = () => {
    const trimmed = customTagInput.trim();
    if (trimmed && !tags.includes(trimmed)) {
      setTags([...tags, trimmed]);
      setCustomTagInput('');
    }
  };

  // When opening modal for edit or new
  useEffect(() => {
    setFormError(null);
    if (editingOrder) {
      setCustomerId(editingOrder.customerId);
      setCustomerName(editingOrder.customerName);
      setCustomerPhone(editingOrder.customerPhone);
      setCustomerEmail(editingOrder.customerEmail);
      setDeliveryAddress(editingOrder.deliveryAddress);
      setDeliveryMethod(editingOrder.deliveryMethod);
      setStatus(editingOrder.status);
      setPaymentStatus(editingOrder.paymentStatus);
      setDueDate(editingOrder.dueDate || '');
      setBatchCode(editingOrder.batchCode || '');
      setNotes(editingOrder.notes || '');
      setDiscount(editingOrder.discount);
      setDeliveryFee(editingOrder.deliveryFee);
      setItems(editingOrder.items);
      setTags(editingOrder.tags || []);
    } else if (isNewOrderModalOpen) {
      const initialCust =
        (preselectedCustomerId && customers.find((c) => c.id === preselectedCustomerId)) ||
        customers[0] ||
        null;

      if (initialCust) {
        setCustomerId(initialCust.id);
        setCustomerName(initialCust.name);
        setCustomerPhone(initialCust.phone);
        setCustomerEmail(initialCust.email);
        setDeliveryAddress([initialCust.address, initialCust.city].filter(Boolean).join(', '));
      } else {
        setCustomerId('');
        setCustomerName('');
        setCustomerPhone('');
        setCustomerEmail('');
        setDeliveryAddress('');
      }

      const initialWholesale = initialCust?.type === 'wholesale';

      setDeliveryMethod('local_delivery');
      setStatus('pending');
      setPaymentStatus('pending');
      setDueDate('');
      setNotes('');
      setDiscount(0);
      setDeliveryFee(0);
      setTags(initialWholesale ? ['Wholesale'] : ['Retail']);

      if (products.length > 0) {
        const p =
          (preselectedProductId && products.find((prod) => prod.id === preselectedProductId)) ||
          products[0];
        const unitPrice = initialWholesale ? p.wholesalePrice : p.retailPrice;
        const fifo = suggestFifoBatchForProduct(p.id, batches, orders);
        const fifoCode = fifo?.batch.batchCode;
        setBatchCode(fifoCode || '');
        setItems([
          {
            productId: p.id,
            productName: p.name,
            bottleSize: p.bottleSize,
            heatLevel: p.heatLevel,
            quantity: 3,
            unitPrice,
            unitProductionCost: p.productionCost,
            subtotal: Number((unitPrice * 3).toFixed(2)),
            subtotalCost: Number((p.productionCost * 3).toFixed(2)),
            subtotalProfit: Number(((unitPrice - p.productionCost) * 3).toFixed(2)),
            batchCode: fifoCode,
          },
        ]);
      } else {
        setBatchCode('');
        setItems([]);
      }
    }
  }, [editingOrder, isNewOrderModalOpen, preselectedCustomerId, preselectedProductId]);

  const handleCustomerChange = (cId: string) => {
    setCustomerId(cId);
    const selected = customers.find((c) => c.id === cId);
    const nextWholesale = selected?.type === 'wholesale';

    if (selected) {
      setCustomerName(selected.name);
      setCustomerPhone(selected.phone);
      setCustomerEmail(selected.email);
      setDeliveryAddress([selected.address, selected.city].filter(Boolean).join(', '));
    }

    // Automatically re-price existing items to match customer's retail vs wholesale tier
    setItems((prev) =>
      prev.map((item) => {
        let nextUnitPrice = item.unitPrice;
        if (item.isBundle) {
          const is500 = item.bottleSize.includes('500');
          const is200 = item.bottleSize.includes('200') || item.bottleSize.includes('250');
          nextUnitPrice = is500
            ? nextWholesale
              ? 90
              : 120
            : is200
            ? nextWholesale
              ? 50
              : 68
            : nextWholesale
            ? 32
            : 40;
        } else {
          const matchedProd = products.find((p) => p.id === item.productId);
          if (matchedProd) {
            nextUnitPrice = nextWholesale ? matchedProd.wholesalePrice : matchedProd.retailPrice;
          }
        }
        const subtotal = Number((item.quantity * nextUnitPrice).toFixed(2));
        const subtotalCost = Number((item.quantity * item.unitProductionCost).toFixed(2));
        return {
          ...item,
          unitPrice: nextUnitPrice,
          subtotal,
          subtotalCost,
          subtotalProfit: Number((subtotal - subtotalCost).toFixed(2)),
        };
      })
    );
  };

  const addItemRow = () => {
    if (products.length === 0) return;
    const p = products[0];
    const price = isWholesaleCustomer ? p.wholesalePrice : p.retailPrice;
    const fifo = suggestFifoBatchForProduct(p.id, batches, orders, {
      excludeOrderId: editingOrder?.id,
    });

    setItems((prev) => [
      ...prev,
      {
        productId: p.id,
        productName: p.name,
        bottleSize: p.bottleSize,
        heatLevel: p.heatLevel,
        quantity: 1,
        unitPrice: price,
        unitProductionCost: p.productionCost,
        subtotal: price,
        subtotalCost: p.productionCost,
        subtotalProfit: Number((price - p.productionCost).toFixed(2)),
        batchCode: fifo?.batch.batchCode,
      },
    ]);
  };

  // Add Tropical Trio Bundle (3-Sauce Set in 125 ml, 200 ml or 500 ml)
  const addTrioBundleRow = (
    targetSize: '125 ml (4.2 fl oz)' | '200 ml (6.8 fl oz)' | '500 ml (16.9 fl oz)'
  ) => {
    const sizedProducts = products.filter((p) => p.bottleSize === targetSize);
    const trioProducts = (sizedProducts.length >= 3 ? sizedProducts : products).slice(0, 3);
    if (trioProducts.length === 0) return;

    const bundleComponents: BundleComponent[] = trioProducts.map((p) => {
      const fifo = suggestFifoBatchForProduct(p.id, batches, orders, {
        excludeOrderId: editingOrder?.id,
      });
      return {
        productId: p.id,
        productName: p.name,
        quantityPerBundle: 1,
        ...(fifo ? { batchCode: fifo.batch.batchCode } : {}),
      };
    });

    const is500 = targetSize.includes('500');
    const is200 = targetSize.includes('200');
    const unitPrice = is500
      ? isWholesaleCustomer
        ? 90.0
        : 120.0
      : is200
      ? isWholesaleCustomer
        ? 50.0
        : 68.0
      : isWholesaleCustomer
      ? 32.0
      : 40.0;
    const unitProductionCost = Number(
      trioProducts.reduce((sum, p) => sum + p.productionCost, 0).toFixed(2)
    );
    const subtotalProfit = Number((unitPrice - unitProductionCost).toFixed(2));

    setItems((prev) => [
      ...prev,
      {
        productId: is500
          ? 'bundle-tropical-trio-500'
          : is200
          ? 'bundle-tropical-trio-200'
          : 'bundle-tropical-trio',
        productName: is500
          ? 'Tropical Trio Bundle — 500 ml (3-Sauce Set)'
          : is200
          ? 'Tropical Trio Bundle — 200 ml (3-Sauce Set)'
          : 'Tropical Trio Bundle — 125 ml (3-Sauce Set)',
        bottleSize: targetSize,
        heatLevel: 4,
        quantity: 1,
        unitPrice,
        unitProductionCost,
        subtotal: unitPrice,
        subtotalCost: unitProductionCost,
        subtotalProfit,
        isBundle: true,
        bundleComponents,
      },
    ]);
  };

  const removeItemRow = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const updateItem = (index: number, updates: Partial<OrderItem>) => {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;

        const updated = { ...item, ...updates };

        if (updates.productId && !item.isBundle) {
          const p = products.find((prod) => prod.id === updates.productId);
          if (p) {
            updated.productName = p.name;
            updated.bottleSize = p.bottleSize;
            updated.heatLevel = p.heatLevel;
            updated.unitProductionCost = p.productionCost;
            const isWholesale = customers.find((c) => c.id === customerId)?.type === 'wholesale';
            updated.unitPrice = isWholesale ? p.wholesalePrice : p.retailPrice;
            const fifo = suggestFifoBatchForProduct(p.id, batches, orders, {
              excludeOrderId: editingOrder?.id,
            });
            updated.batchCode = fifo?.batch.batchCode;
          }
        }

        updated.subtotal = Number((updated.quantity * updated.unitPrice).toFixed(2));
        updated.subtotalCost = Number((updated.quantity * updated.unitProductionCost).toFixed(2));
        updated.subtotalProfit = Number((updated.subtotal - updated.subtotalCost).toFixed(2));
        return updated;
      })
    );
  };

  const updateBundleComponentBatch = (
    itemIndex: number,
    compIndex: number,
    nextBatchCode: string
  ) => {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== itemIndex || !item.bundleComponents) return item;
        const nextComponents = item.bundleComponents.map((bc, bi) =>
          bi === compIndex ? { ...bc, batchCode: nextBatchCode || undefined } : bc
        );
        return {
          ...item,
          bundleComponents: nextComponents,
        };
      })
    );
  };

  const handleAutoFillFifoLots = () => {
    const updated = applyFifoLotsToItems(items, batches, orders, {
      excludeOrderId: editingOrder?.id,
      overwrite: true,
    });
    setItems(updated);
    const summary = buildOrderBatchSummary(updated, batchCode);
    if (summary) setBatchCode(summary);
  };

  // Live Calculations
  const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  const totalProductionCost = items.reduce((sum, item) => sum + item.subtotalCost, 0);
  const total = Math.max(0, subtotal - discount + deliveryFee);
  const totalGrossProfit = total - totalProductionCost;
  const profitMarginPercent = total > 0 ? (totalGrossProfit / total) * 100 : 0;
  const totalBottles = getOrderBottleCount({ items });
  const totalLabelCost = totalBottles * LABEL_UNIT_COST;
  const hasCoconutBlaze = items.some(
    (item) =>
      item.productName.toLowerCase().includes('coconut') ||
      Boolean(
        item.isBundle &&
          item.bundleComponents?.some((bc) =>
            bc.productName.toLowerCase().includes('coconut')
          )
      )
  );

  const handleClose = () => {
    setIsNewOrderModalOpen(false);
    setPreselectedCustomerId(null);
    setPreselectedProductId(null);
    setEditingOrder(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLockedTerminal) return;

    if (!customerName.trim()) {
      setFormError('Please enter or select a customer name.');
      return;
    }

    if (items.length === 0) {
      setFormError('Please add at least one pepper sauce item or bundle to the order.');
      return;
    }

    const paidAt =
      paymentStatus === 'paid'
        ? editingOrder?.paidAt || new Date().toISOString()
        : undefined;

    const orderData = {
      customerId: customerId || 'cust-walkin',
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim(),
      deliveryAddress: deliveryAddress.trim() || 'Local Pickup / Hand Delivery',
      deliveryMethod,
      items,
      subtotal: Number(subtotal.toFixed(2)),
      discount: Number(discount.toFixed(2)),
      deliveryFee: Number(deliveryFee.toFixed(2)),
      tax: 0,
      total: Number(total.toFixed(2)),
      totalProductionCost: Number(totalProductionCost.toFixed(2)),
      totalGrossProfit: Number(totalGrossProfit.toFixed(2)),
      profitMarginPercent: Number(profitMarginPercent.toFixed(2)),
      status,
      paymentStatus,
      paidAt,
      batchCode: buildOrderBatchSummary(items, batchCode),
      notes: notes.trim(),
      dueDate: dueDate || undefined,
      tags,
    };

    if (editingOrder) {
      updateOrder(editingOrder.id, orderData);
    } else {
      addOrder(orderData);
    }

    handleClose();
  };

  if (!isNewOrderModalOpen && !editingOrder) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl border border-stone-200 overflow-hidden my-8">
        {/* Modal Header */}
        <div className="bg-amber-950 text-white px-6 py-4 flex items-center justify-between border-b border-amber-900">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-red-600 rounded-lg text-white">
              <ShoppingBag className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-serif-brand text-lg font-bold">
                {editingOrder ? `Order ${editingOrder.orderNumber}` : 'Create New Customer Order'}
              </h3>
              <p className="text-xs text-amber-300">
                Live cost calculation, Tropical Trio combos &amp; auto inventory tracking
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 text-amber-200 hover:text-white rounded-lg hover:bg-amber-900 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {isLockedTerminal && (
            <div className="p-3 bg-stone-100 border border-stone-300 rounded-xl text-xs text-stone-700 flex items-center gap-2">
              <Lock className="w-4 h-4 text-stone-500 flex-shrink-0" />
              <span>
                This order is marked <strong className="uppercase">{editingOrder?.status}</strong> and is locked from edits to preserve financial &amp; inventory integrity. You may still print its slip or delete it.
              </span>
            </div>
          )}

          {isEditingFulfilled && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 flex-shrink-0" />
              <span>
                Editing a <strong>FULFILLED</strong> order: any changes to bottle quantities, prices, or status will automatically reconcile shelf inventory and update revenue &amp; profit totals.
              </span>
            </div>
          )}

          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Customer Selection & Contact */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                1. Customer &amp; Delivery Info
              </h4>
              {customers.length > 0 && (
                <div className="text-xs text-stone-500">
                  Select existing:
                  <select
                    disabled={isLockedTerminal}
                    value={customerId}
                    onChange={(e) => handleCustomerChange(e.target.value)}
                    className="ml-2 bg-stone-100 border border-stone-300 rounded px-2 py-0.5 text-xs text-stone-800 font-medium disabled:opacity-60"
                  >
                    <option value="">-- Choose Customer --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-stone-700 font-medium mb-1">Customer Name *</label>
                <input
                  type="text"
                  required
                  disabled={isLockedTerminal}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Island Grill or John Doe"
                  className="w-full px-3 py-1.5 bg-stone-50 border border-stone-300 rounded-lg disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-stone-700 font-medium mb-1">Phone Number</label>
                <input
                  type="text"
                  disabled={isLockedTerminal}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="(555) 000-0000"
                  className="w-full px-3 py-1.5 bg-stone-50 border border-stone-300 rounded-lg disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-stone-700 font-medium mb-1">Email</label>
                <input
                  type="email"
                  disabled={isLockedTerminal}
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="name@domain.com"
                  className="w-full px-3 py-1.5 bg-stone-50 border border-stone-300 rounded-lg disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-stone-700 font-medium mb-1">Delivery / Shipping Address</label>
                <input
                  type="text"
                  disabled={isLockedTerminal}
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Street address, Suite, City, State"
                  className="w-full px-3 py-1.5 bg-stone-50 border border-stone-300 rounded-lg disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-stone-700 font-medium mb-1">Delivery Method</label>
                <select
                  disabled={isLockedTerminal}
                  value={deliveryMethod}
                  onChange={(e) => setDeliveryMethod(e.target.value as DeliveryMethod)}
                  className="w-full px-3 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-medium disabled:opacity-60"
                >
                  <option value="local_delivery">Local Doorstep Delivery</option>
                  <option value="pickup">Customer Pickup</option>
                  <option value="shipping">USPS / Courier Shipping</option>
                  <option value="market_pickup">Farmers Market Pickup</option>
                </select>
              </div>
            </div>
          </div>

          {/* Items & Bottles Picker */}
          <div className="space-y-3 pt-4 border-t border-stone-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  2. Pepper Sauce Items ({totalBottles} total bottles)
                </h4>
                <span className="text-[11px] font-semibold text-stone-600">
                  · {isWholesaleCustomer ? 'Wholesale Pricing Active' : 'Retail Pricing Active'}
                </span>
              </div>
              {!isLockedTerminal && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => addTrioBundleRow('125 ml (4.2 fl oz)')}
                    className="text-xs font-bold text-amber-950 bg-gradient-to-r from-amber-300 to-yellow-300 hover:from-amber-200 hover:to-yellow-200 border border-amber-400 px-3 py-1 rounded-lg flex items-center gap-1 cursor-pointer shadow-xs transition"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-red-700" />
                    <span>+ 125 ml Trio ({isWholesaleCustomer ? '$32' : '$40'})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addTrioBundleRow('200 ml (6.8 fl oz)')}
                    className="text-xs font-bold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-400 px-3 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                    <span>+ 200 ml Trio ({isWholesaleCustomer ? '$50' : '$68'})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addTrioBundleRow('500 ml (16.9 fl oz)')}
                    className="text-xs font-bold text-amber-950 bg-orange-100 hover:bg-orange-200 border border-orange-300 px-3 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-red-700" />
                    <span>+ 500 ml Trio ({isWholesaleCustomer ? '$90' : '$120'})</span>
                  </button>
                  <button
                    type="button"
                    onClick={addItemRow}
                    className="text-xs font-semibold text-amber-800 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-3 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Single Sauce</span>
                  </button>
                  {batches.length > 0 && items.length > 0 && (
                    <button
                      type="button"
                      onClick={handleAutoFillFifoLots}
                      className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-3 py-1 rounded-lg cursor-pointer transition"
                      title="Auto-assign oldest unexpired batch lots with available yield (FIFO)"
                    >
                      Auto-fill FIFO Lots
                    </button>
                  )}
                </div>
              )}
            </div>

            {items.length === 0 ? (
              <div className="p-4 text-center text-xs text-stone-500 bg-stone-50 rounded-xl border border-dashed border-stone-300">
                No items added yet. Click "+ Tropical Trio Bundle" or "+ Add Single Sauce" above.
              </div>
            ) : (
              <div className="space-y-2">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border grid grid-cols-12 gap-2.5 items-center text-xs ${
                      item.isBundle
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-stone-50 border-stone-200'
                    }`}
                  >
                    {/* Sauce / Bundle selection */}
                    <div className="col-span-12 sm:col-span-5 flex items-center gap-2.5">
                      <ProductLabelThumb
                        productName={item.productName}
                        isBundle={item.isBundle}
                        size="xs"
                      />
                      <div className="flex-1 min-w-0">
                        <label className="block text-[10px] text-stone-500 mb-0.5">
                          {item.isBundle ? 'Combo Gift Set (3 Bottles / Set)' : 'Sauce Flavor'}
                        </label>
                        {item.isBundle ? (
                          <div className="bg-white border border-amber-300 rounded-lg px-2.5 py-1.5">
                            <div className="font-bold text-amber-950">{item.productName}</div>
                            <div className="text-[10px] text-amber-800 mt-0.5">
                              Includes:{' '}
                              {item.bundleComponents
                                ?.map((bc) => `${bc.quantityPerBundle}x ${bc.productName}`)
                                .join(' + ')}
                            </div>
                          </div>
                        ) : (
                          <select
                            disabled={isLockedTerminal}
                            value={item.productId}
                            onChange={(e) => updateItem(idx, { productId: e.target.value })}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 font-bold text-stone-900 disabled:opacity-60"
                          >
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({formatBottleSizeDisplay(p.bottleSize)}) - ${p.retailPrice.toFixed(2)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>

                    {/* Quantity */}
                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[10px] text-stone-500 mb-0.5">
                        {item.isBundle ? 'Qty (Sets)' : 'Qty (Bottles)'}
                      </label>
                      <input
                        type="number"
                        min="1"
                        disabled={isLockedTerminal}
                        value={item.quantity}
                        onChange={(e) =>
                          updateItem(idx, { quantity: Math.max(1, parseInt(e.target.value, 10) || 1) })
                        }
                        className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 font-bold font-mono-numbers disabled:opacity-60"
                      />
                    </div>

                    {/* Unit Price */}
                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[10px] text-stone-500 mb-0.5">
                        {item.isBundle ? 'Set Price ($)' : 'Unit Price ($)'}
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        disabled={isLockedTerminal}
                        value={item.unitPrice}
                        onChange={(e) => updateItem(idx, { unitPrice: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 font-mono-numbers disabled:opacity-60"
                      />
                    </div>

                    {/* Subtotal & Profit info */}
                    <div className="col-span-3 sm:col-span-2 text-right">
                      <label className="block text-[10px] text-stone-500 mb-0.5">Line Total</label>
                      <div className="font-bold text-stone-900 font-mono-numbers">
                        ${item.subtotal.toFixed(2)}
                      </div>
                      <div className="text-[10px] text-emerald-700 font-mono-numbers">
                        +${item.subtotalProfit.toFixed(2)}
                      </div>
                    </div>

                    {/* Remove */}
                    <div className="col-span-1 text-right">
                      {!isLockedTerminal && (
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          className="p-1 text-stone-400 hover:text-red-600 rounded cursor-pointer"
                          title="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* Per-Item / Per-Component Batch Lot Traceability (FIFO) */}
                    {item.isBundle && item.bundleComponents && item.bundleComponents.length > 0 ? (
                      <div className="col-span-12 pt-2 mt-1 border-t border-amber-200/80 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {item.bundleComponents.map((bc, bcIdx) => {
                          const avail = getProductBatchesFifo(bc.productId, batches, orders, {
                            excludeOrderId: editingOrder?.id,
                          });
                          const fifo = suggestFifoBatchForProduct(bc.productId, batches, orders, {
                            excludeOrderId: editingOrder?.id,
                          });
                          const listId = `bundle-lot-${idx}-${bcIdx}`;
                          return (
                            <div key={`${bc.productId}-${bcIdx}`} className="bg-white/90 rounded-lg border border-amber-200 p-2">
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <span className="text-[10px] font-bold text-amber-950 truncate">
                                  {bc.productName} Lot
                                </span>
                                {fifo && bc.batchCode !== fifo.batch.batchCode && !isLockedTerminal && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateBundleComponentBatch(idx, bcIdx, fifo.batch.batchCode)
                                    }
                                    className="text-[10px] font-semibold text-emerald-700 hover:text-emerald-900 underline cursor-pointer shrink-0"
                                    title={`Use oldest unexpired batch (${fifo.remainingBottles} est. left)`}
                                  >
                                    FIFO: {fifo.batch.batchCode}
                                  </button>
                                )}
                                {fifo && bc.batchCode === fifo.batch.batchCode && (
                                  <span className="text-[10px] font-bold text-emerald-700 shrink-0">
                                    FIFO ({fifo.remainingBottles} left)
                                  </span>
                                )}
                              </div>
                              <input
                                type="text"
                                list={listId}
                                disabled={isLockedTerminal}
                                maxLength={60}
                                value={bc.batchCode || ''}
                                onChange={(e) =>
                                  updateBundleComponentBatch(idx, bcIdx, e.target.value)
                                }
                                placeholder={fifo ? `FIFO: ${fifo.batch.batchCode}` : 'Batch lot code'}
                                className="w-full px-2 py-1 bg-stone-50 border border-stone-300 rounded font-mono-numbers text-[11px] disabled:opacity-60"
                              />
                              <datalist id={listId}>
                                {avail.map((a) => (
                                  <option key={a.batch.id} value={a.batch.batchCode}>
                                    {a.batch.batchCode} · Cooked {a.batch.cookedDate} · {a.remainingBottles} left{a.isExpired ? ' (EXPIRED)' : ''}
                                  </option>
                                ))}
                              </datalist>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      (() => {
                        const avail = getProductBatchesFifo(item.productId, batches, orders, {
                          excludeOrderId: editingOrder?.id,
                        });
                        const fifo = suggestFifoBatchForProduct(item.productId, batches, orders, {
                          excludeOrderId: editingOrder?.id,
                        });
                        const listId = `item-lot-${idx}`;
                        return (
                          <div className="col-span-12 pt-2 mt-1 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 shrink-0">
                                Item Lot:
                              </span>
                              <input
                                type="text"
                                list={listId}
                                disabled={isLockedTerminal}
                                maxLength={60}
                                value={item.batchCode || ''}
                                onChange={(e) =>
                                  updateItem(idx, { batchCode: e.target.value || undefined })
                                }
                                placeholder={fifo ? `FIFO: ${fifo.batch.batchCode}` : 'Assign batch lot code...'}
                                className="flex-1 max-w-xs px-2 py-1 bg-white border border-stone-300 rounded-md font-mono-numbers text-[11px] disabled:opacity-60"
                              />
                              <datalist id={listId}>
                                {avail.map((a) => (
                                  <option key={a.batch.id} value={a.batch.batchCode}>
                                    {a.batch.batchCode} · Cooked {a.batch.cookedDate} · Best By {a.batch.bestByDate} · {a.remainingBottles} left{a.isExpired ? ' (EXPIRED)' : ''}
                                  </option>
                                ))}
                              </datalist>
                            </div>
                            {fifo ? (
                              item.batchCode === fifo.batch.batchCode ? (
                                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md font-mono-numbers">
                                  ✓ FIFO: {fifo.batch.batchCode} ({fifo.remainingBottles} est. left · BB {fifo.batch.bestByDate})
                                </span>
                              ) : !isLockedTerminal ? (
                                <button
                                  type="button"
                                  onClick={() => updateItem(idx, { batchCode: fifo.batch.batchCode })}
                                  className="text-[10px] font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2 py-0.5 rounded-md cursor-pointer font-mono-numbers transition"
                                >
                                  Use FIFO: {fifo.batch.batchCode} ({fifo.remainingBottles} left)
                                </button>
                              ) : null
                            ) : (
                              <span className="text-[10px] text-stone-400 italic">
                                No batches logged yet for this SKU
                              </span>
                            )}
                          </div>
                        );
                      })()
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pricing, Discount, Delivery & Live Profit Preview */}
          <div className="pt-4 border-t border-stone-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-3 text-xs">
              <h4 className="font-bold uppercase tracking-wider text-stone-500 text-[11px]">
                3. Adjustments &amp; Schedule
              </h4>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-stone-600 font-medium mb-1">Discount ($)</label>
                  <input
                    type="number"
                    step="0.5"
                    disabled={isLockedTerminal}
                    value={discount}
                    onChange={(e) => setDiscount(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-stone-600 font-medium mb-1">Delivery Fee ($)</label>
                  <input
                    type="number"
                    step="0.5"
                    disabled={isLockedTerminal}
                    value={deliveryFee}
                    onChange={(e) => setDeliveryFee(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-stone-600 font-medium mb-1">Status</label>
                  <select
                    disabled={isLockedTerminal}
                    value={status}
                    onChange={(e) => setStatus(e.target.value as OrderStatus)}
                    className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-bold disabled:opacity-60"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_production">In Production</option>
                    <option value="ready">Ready / Packed</option>
                    <option value="fulfilled">Fulfilled</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block text-stone-600 font-medium mb-1">Payment</label>
                  <select
                    disabled={isLockedTerminal}
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                    className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg disabled:opacity-60"
                  >
                    <option value="pending">Pending Payment</option>
                    <option value="paid">Paid in Full</option>
                    <option value="cod">Cash on Delivery</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-stone-600 font-medium mb-1">Due / Delivery Date</label>
                  <input
                    type="date"
                    disabled={isLockedTerminal}
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-stone-600 font-medium mb-1">Batch Lot Code</label>
                  <input
                    type="text"
                    list="cooked-batch-codes"
                    disabled={isLockedTerminal}
                    value={batchCode}
                    onChange={(e) => setBatchCode(e.target.value)}
                    placeholder="e.g. GF-261115-01"
                    className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg font-mono-numbers disabled:opacity-60"
                  />
                  <datalist id="cooked-batch-codes">
                    {batches.map((b) => (
                      <option key={b.id} value={b.batchCode}>
                        {b.productName} (Best By {b.bestByDate})
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block text-stone-600 font-medium mb-1">Kitchen / Delivery Notes</label>
                <input
                  type="text"
                  disabled={isLockedTerminal}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Extra heat batch, gift wrap, leave on porch"
                  className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-stone-600 font-medium mb-1">Order Tags (Gift, Urgent, VIP, etc.)</label>
                <div className="flex flex-wrap items-center gap-1.5 mb-2">
                  {['Urgent', 'Gift', 'Repeat Customer', 'VIP', 'Wholesale', 'Event'].map((preset) => {
                    const isSelected = tags.includes(preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={isLockedTerminal}
                        onClick={() => toggleTag(preset)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition ${
                          isSelected
                            ? 'bg-amber-900 text-amber-50 border border-amber-900'
                            : 'bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300'
                        }`}
                      >
                        {isSelected ? '✓ ' : '+ '}{preset}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    disabled={isLockedTerminal}
                    value={customTagInput}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomTag();
                      }
                    }}
                    placeholder="Type custom tag and press Add..."
                    className="flex-1 px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    disabled={isLockedTerminal}
                    onClick={addCustomTag}
                    className="px-3 py-1.5 bg-stone-800 hover:bg-stone-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Add Tag
                  </button>
                </div>
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {tags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 bg-amber-50 border border-amber-300 text-amber-950 px-2 py-0.5 rounded-md text-[11px] font-bold"
                      >
                        <span>{t}</span>
                        {!isLockedTerminal && (
                          <button
                            type="button"
                            onClick={() => setTags(tags.filter((x) => x !== t))}
                            className="text-amber-800 hover:text-red-700 font-bold ml-0.5 cursor-pointer"
                          >
                            ×
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Live Profit Preview Box */}
            <div className="bg-amber-950/5 border border-amber-900/20 rounded-2xl p-4 flex flex-col justify-between text-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-stone-700">
                  <span className="font-bold text-[11px] uppercase tracking-wider text-amber-950">
                    Live Profit &amp; Cost Preview
                  </span>
                  <span className="font-mono-numbers text-[11px] font-bold text-stone-500">
                    {totalBottles} bottles
                  </span>
                </div>

                <div className="bg-white p-3 rounded-xl border border-stone-200/80 space-y-1.5 font-mono-numbers">
                  <div className="flex justify-between text-stone-600">
                    <span>Sauce Items Subtotal:</span>
                    <span className="font-bold text-stone-900">${subtotal.toFixed(2)}</span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between text-red-600">
                      <span>Discount:</span>
                      <span>-${discount.toFixed(2)}</span>
                    </div>
                  )}
                  {deliveryFee > 0 && (
                    <div className="flex justify-between text-stone-600">
                      <span>Delivery / Shipping:</span>
                      <span>+${deliveryFee.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-extrabold text-stone-900 border-t border-stone-200 pt-1.5">
                    <span>Order Total:</span>
                    <span>${total.toFixed(2)}</span>
                  </div>
                </div>

                <div className="bg-emerald-50/80 p-3 rounded-xl border border-emerald-200 space-y-1 font-mono-numbers">
                  <div className="flex justify-between text-stone-600 text-[11px]">
                    <span>Bottle Labels ({totalBottles} × ${LABEL_UNIT_COST.toFixed(2)}):</span>
                    <span>${totalLabelCost.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-stone-600 text-[11px]">
                    <span>Total Production Cost:</span>
                    <span>${totalProductionCost.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-900 font-extrabold text-sm">
                    <span>Net Gross Profit:</span>
                    <span>+${totalGrossProfit.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold text-xs">
                    <span>Profit Margin:</span>
                    <span>{profitMarginPercent.toFixed(1)}%</span>
                  </div>
                </div>

                {hasCoconutBlaze && (
                  <div className="bg-sky-50 border border-sky-200 rounded-xl px-3 py-2 text-[11px] text-sky-900 flex items-center gap-1.5">
                    <Snowflake className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                    <span>
                      <strong>Cold-Pack Note:</strong> Coconut Blaze label requires refrigeration.
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 pt-3 border-t border-stone-200">
                {editingOrder ? (
                  <button
                    type="button"
                    onClick={() => setIsDeleting(true)}
                    className="px-3.5 py-2 text-red-600 hover:text-red-700 hover:bg-red-50 border border-red-200 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Order</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold cursor-pointer"
                  >
                    {isLockedTerminal ? 'Close' : 'Cancel'}
                  </button>
                  {!isLockedTerminal && (
                    <button
                      type="submit"
                      className="px-5 py-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-bold rounded-xl shadow-md cursor-pointer transition transform active:scale-95"
                    >
                      {editingOrder ? 'Update Order' : 'Save & Collate Order'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </form>

        {/* Delete Confirmation inside OrderModal */}
        {editingOrder && (
          <ConfirmationModal
            isOpen={isDeleting}
            title={`Delete Order ${editingOrder.orderNumber}`}
            message="Are you sure you want to permanently delete this order? All items, customer billing, and collation entries will be removed."
            confirmText="Yes, Delete Order"
            cancelText="Cancel"
            isDestructive={true}
            itemDetails={[
              { label: 'Customer', value: editingOrder.customerName },
              { label: 'Bottles', value: `${getOrderBottleCount(editingOrder)} bottles` },
              { label: 'Total', value: `$${editingOrder.total.toFixed(2)}` },
            ]}
            onConfirm={() => {
              deleteOrder(editingOrder.id);
              setIsDeleting(false);
              handleClose();
            }}
            onCancel={() => setIsDeleting(false)}
          />
        )}
      </div>
    </div>
  );
};
