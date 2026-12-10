import React, { useState, useMemo } from 'react';
import { useApp, getOrderBottleCount, expandOrderItemBottles } from '../context/AppContext';
import { X, Printer, MapPin, Phone, Mail, Trash2, Copy, Check, Tag, FileText, QrCode, Barcode } from 'lucide-react';
import { ConfirmationModal } from './ConfirmationModal';
import { ProductLabelThumb } from './ProductLabelThumb';
import { PrintableBottleLabel, LabelCodeDisplay } from './PrintableBottleLabel';
import { getProductLabelMeta, formatBottleSizeDisplay } from '../data/labelAssets';
import { addOneYearIso } from '../utils/labelCodes';
import { buildWhatsAppOrderMessage } from '../utils/exportAndShare';
import { suggestFifoBatchForProduct, getOrderDistinctLots } from '../utils/batchTraceability';

export const InvoiceModal: React.FC = () => {
  const { viewingInvoiceOrder, setViewingInvoiceOrder, deleteOrder, batches, products, orders } = useApp();
  const [isDeleting, setIsDeleting] = useState(false);
  const [printMode, setPrintMode] = useState<'slip' | 'labels'>('slip');
  const [labelCodeMode, setLabelCodeMode] = useState<LabelCodeDisplay>('both');
  const [overrideMfgDate, setOverrideMfgDate] = useState<string>('');
  const [overrideBestByDate, setOverrideBestByDate] = useState<string>('');
  const [copiedMsg, setCopiedMsg] = useState(false);

  const matchedBatch = useMemo(() => {
    if (!viewingInvoiceOrder?.batchCode) return null;
    return batches.find((b) => b.batchCode === viewingInvoiceOrder.batchCode) || null;
  }, [batches, viewingInvoiceOrder]);

  // Expand order items into printable bottle/case labels
  const labelCards = useMemo(() => {
    if (!viewingInvoiceOrder) return [];
    const cards: {
      key: string;
      productId: string;
      sku: string;
      productName: string;
      bottleSize: string;
      heatLevel: number;
      quantity: number;
      retailPrice: number;
      batchCode: string;
      mfgDate: string;
      bestBy: string;
    }[] = [];

    const fallbackMfg = (viewingInvoiceOrder.createdAt || '').slice(0, 10) || new Date().toISOString().split('T')[0];

    viewingInvoiceOrder.items.forEach((item, idx) => {
      if (item.isBundle && item.bundleComponents && item.bundleComponents.length > 0) {
        item.bundleComponents.forEach((bc, subIdx) => {
          const prod = products.find((p) => p.id === bc.productId);
          const itemLot =
            bc.batchCode?.trim() ||
            item.batchCode?.trim() ||
            viewingInvoiceOrder.batchCode?.trim();
          const fifo = !itemLot
            ? suggestFifoBatchForProduct(bc.productId, batches, orders, {
                excludeOrderId: viewingInvoiceOrder.id,
              })
            : null;
          const resolvedLot = itemLot || fifo?.batch.batchCode || 'SMALL-BATCH';
          const prodBatch =
            batches.find((b) => b.batchCode === resolvedLot && b.productId === bc.productId) ||
            batches.find((b) => b.batchCode === resolvedLot) ||
            fifo?.batch ||
            batches.find((b) => b.productId === bc.productId);

          const resolvedMfg = overrideMfgDate || prodBatch?.cookedDate || fallbackMfg;
          const resolvedBestBy =
            overrideBestByDate || prodBatch?.bestByDate || addOneYearIso(resolvedMfg);

          cards.push({
            key: `${idx}-${subIdx}-${bc.productId}`,
            productId: prod?.id || bc.productId,
            sku: prod?.sku || bc.productId.toUpperCase(),
            productName: bc.productName,
            bottleSize: prod?.bottleSize || item.bottleSize,
            heatLevel: prod?.heatLevel || item.heatLevel,
            quantity: item.quantity * bc.quantityPerBundle,
            retailPrice: prod?.retailPrice || item.unitPrice,
            batchCode: resolvedLot,
            mfgDate: resolvedMfg,
            bestBy: resolvedBestBy,
          });
        });
      } else {
        const expanded = expandOrderItemBottles(item);
        expanded.forEach((sub, subIdx) => {
          const prod = products.find((p) => p.id === sub.productId);
          const itemLot = item.batchCode?.trim() || viewingInvoiceOrder.batchCode?.trim();
          const fifo = !itemLot
            ? suggestFifoBatchForProduct(sub.productId, batches, orders, {
                excludeOrderId: viewingInvoiceOrder.id,
              })
            : null;
          const resolvedLot = itemLot || fifo?.batch.batchCode || 'SMALL-BATCH';
          const prodBatch =
            batches.find((b) => b.batchCode === resolvedLot && b.productId === sub.productId) ||
            batches.find((b) => b.batchCode === resolvedLot) ||
            fifo?.batch ||
            batches.find((b) => b.productId === sub.productId);

          const resolvedMfg = overrideMfgDate || prodBatch?.cookedDate || fallbackMfg;
          const resolvedBestBy =
            overrideBestByDate || prodBatch?.bestByDate || addOneYearIso(resolvedMfg);

          cards.push({
            key: `${idx}-${subIdx}-${sub.productId}`,
            productId: prod?.id || sub.productId,
            sku: prod?.sku || sub.productId.toUpperCase(),
            productName: sub.productName,
            bottleSize: prod?.bottleSize || item.bottleSize,
            heatLevel: prod?.heatLevel || item.heatLevel,
            quantity: sub.quantity,
            retailPrice: prod?.retailPrice || item.unitPrice,
            batchCode: resolvedLot,
            mfgDate: resolvedMfg,
            bestBy: resolvedBestBy,
          });
        });
      }
    });
    return cards;
  }, [viewingInvoiceOrder, products, batches, orders, overrideMfgDate, overrideBestByDate]);

  if (!viewingInvoiceOrder) return null;

  const order = viewingInvoiceOrder;
  const totalBottles = getOrderBottleCount(order);
  const hasCoconutBlaze = labelCards.some(
    (c) => getProductLabelMeta(c.productName).keepRefrigerated
  );

  const handlePrint = () => {
    window.print();
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppOrderMessage(order));
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-stone-200 overflow-hidden my-6">
        {/* Top Modal Bar (hidden on print) */}
        <div className="no-print bg-stone-900 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-semibold">
              {order.orderNumber}
            </span>
            <div className="inline-flex items-center p-0.5 bg-stone-800 rounded-lg border border-stone-700 text-xs ml-2">
              <button
                type="button"
                onClick={() => setPrintMode('slip')}
                className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 cursor-pointer ${
                  printMode === 'slip'
                    ? 'bg-amber-600 text-white'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                <FileText className="w-3 h-3" />
                <span>Packing Slip</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintMode('labels')}
                className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 cursor-pointer ${
                  printMode === 'labels'
                    ? 'bg-amber-600 text-white'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                <Tag className="w-3 h-3" />
                <span>Bottle Labels ({totalBottles})</span>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyMessage}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-amber-200 rounded-lg text-xs font-semibold cursor-pointer border border-stone-700 transition"
              title="Copy WhatsApp / SMS summary"
            >
              {copiedMsg ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </>
              )}
            </button>
            <button
              onClick={() => setIsDeleting(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 hover:bg-red-900/60 text-red-300 hover:text-red-200 rounded-lg text-xs font-semibold cursor-pointer border border-stone-700 transition"
              title="Delete this order"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white rounded-lg text-xs font-bold cursor-pointer transition shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{printMode === 'slip' ? 'Print Slip' : 'Print Labels'}</span>
            </button>
            <button
              onClick={() => setViewingInvoiceOrder(null)}
              className="p-1.5 text-stone-400 hover:text-white rounded-lg hover:bg-stone-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Invoice & Slip OR Bottle Labels Content */}
        <div id="printable-invoice" className="p-8 space-y-6 text-stone-800 bg-white">
          {printMode === 'slip' ? (
            <>
              {/* Header Brand */}
              <div className="flex justify-between items-start border-b-2 border-amber-950/20 pb-5">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-9 h-9 rounded-lg bg-red-700 flex items-center justify-center text-white font-bold text-lg">
                      🌶️
                    </div>
                    <div>
                      <h1 className="font-serif-brand text-2xl font-bold tracking-tight text-stone-950">
                        Renee&apos;s Artisanal
                      </h1>
                      <span className="text-[10px] uppercase font-bold tracking-widest text-amber-900 block">
                        Small Batch Pepper Sauce Co.
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-stone-500 mt-1">
                    Handcrafted in South Florida • Authentic Caribbean Recipes
                  </p>
                </div>

                <div className="text-right">
                  <span className="text-xs uppercase tracking-widest font-bold text-stone-400 block">
                    Order &amp; Packing Slip
                  </span>
                  <span className="font-mono-numbers text-xl font-bold text-stone-900 block mt-0.5">
                    {order.orderNumber}
                  </span>
                  <span className="text-xs text-stone-500 block">
                    Date: {new Date(order.createdAt).toLocaleDateString()}
                  </span>
                  {order.dueDate && (
                    <span className="text-xs font-semibold text-red-700 block mt-0.5">
                      Target Due: {order.dueDate}
                    </span>
                  )}
                  {order.batchCode && (
                    <span className="text-xs font-mono-numbers font-bold text-amber-900 block mt-0.5">
                      Batch Lot: {order.batchCode}
                      {matchedBatch?.bestByDate ? ` · Best By ${matchedBatch.bestByDate}` : ''}
                    </span>
                  )}
                </div>
              </div>

              {/* Delivery & Customer Info */}
              <div className="grid grid-cols-2 gap-6 text-xs border-b border-stone-100 pb-5">
                <div>
                  <span className="font-bold text-[10px] uppercase tracking-wider text-stone-400 block mb-1">
                    Customer Recipient
                  </span>
                  <div className="font-bold text-sm text-stone-900">{order.customerName}</div>
                  <div className="text-stone-600 mt-0.5 flex items-center gap-1.5">
                    <Phone className="w-3 h-3 text-stone-400" />
                    <span>{order.customerPhone || 'N/A'}</span>
                  </div>
                  {order.customerEmail && (
                    <div className="text-stone-600 flex items-center gap-1.5">
                      <Mail className="w-3 h-3 text-stone-400" />
                      <span>{order.customerEmail}</span>
                    </div>
                  )}
                </div>

                <div>
                  <span className="font-bold text-[10px] uppercase tracking-wider text-stone-400 block mb-1">
                    Delivery Details
                  </span>
                  <div className="font-semibold text-stone-900 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                    <span>{order.deliveryAddress}</span>
                  </div>
                  <div className="text-stone-600 mt-1 capitalize font-medium">
                    Method: <strong className="text-stone-800">{order.deliveryMethod.replace('_', ' ')}</strong>
                  </div>
                  <div className="text-stone-600">
                    Payment Status:{' '}
                    <span className="font-bold uppercase text-[10px] bg-stone-100 text-stone-800 px-1.5 py-0.5 rounded">
                      {order.paymentStatus}
                    </span>
                  </div>
                </div>
              </div>

              {/* Notes if present */}
              {order.notes && (
                <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl text-xs text-stone-700">
                  <strong className="text-amber-950 font-bold block mb-0.5">Kitchen &amp; Packing Note:</strong>
                  {order.notes}
                </div>
              )}

              {/* Itemized Table */}
              <div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-stone-300 text-stone-500 uppercase tracking-wider text-[11px]">
                      <th className="py-2 text-center w-8">✓</th>
                      <th className="py-2">Item / Pepper Sauce Flavor</th>
                      <th className="py-2">Size &amp; Heat</th>
                      <th className="py-2 text-center">Qty</th>
                      <th className="py-2 text-right">Price</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {order.items.map((item, idx) => (
                      <tr key={idx} className="py-2.5">
                        <td className="py-2 text-center align-top">
                          <div className="w-4 h-4 border border-stone-400 rounded mx-auto mt-1" />
                        </td>
                        <td className="py-2 font-bold text-stone-900">
                          <div className="flex items-center gap-2.5">
                            <ProductLabelThumb
                              productName={item.productName}
                              isBundle={item.isBundle}
                              size="xs"
                            />
                            <div>
                              <div>{item.productName}</div>
                              {item.isBundle && item.bundleComponents && item.bundleComponents.length > 0 ? (
                                <div className="text-[10px] font-normal text-amber-900 mt-0.5 space-y-0.5">
                                  <div>
                                    Pack per set:{' '}
                                    {item.bundleComponents
                                      .map(
                                        (bc) =>
                                          `${bc.quantityPerBundle * item.quantity}x ${bc.productName}${
                                            bc.batchCode ? ` [Lot ${bc.batchCode}]` : ''
                                          }`
                                      )
                                      .join(' • ')}
                                  </div>
                                </div>
                              ) : (
                                item.batchCode && (
                                  <div className="text-[10px] font-mono-numbers font-normal text-amber-900 mt-0.5">
                                    Batch Lot: {item.batchCode}
                                  </div>
                                )
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-2 text-stone-600">
                          {formatBottleSizeDisplay(item.bottleSize)}{' '}
                          <span className="text-red-600 font-bold ml-1">
                            {'🌶️'.repeat(item.heatLevel)}
                          </span>
                        </td>
                        <td className="py-2 text-center font-bold font-mono-numbers">
                          {item.quantity} {item.isBundle ? 'set' : ''}
                        </td>
                        <td className="py-2 text-right font-mono-numbers">
                          ${item.unitPrice.toFixed(2)}
                        </td>
                        <td className="py-2 text-right font-mono-numbers font-bold text-stone-900">
                          ${item.subtotal.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Financial Summary */}
              <div className="border-t border-stone-200 pt-4 flex justify-between items-start text-xs font-mono-numbers">
                <div className="text-stone-500 space-y-1">
                  <div>Total Bottles: <strong className="text-stone-900">{totalBottles} bottles</strong></div>
                  <div>Status: <strong className="capitalize text-stone-900">{order.status.replace('_', ' ')}</strong></div>
                </div>

                <div className="w-56 space-y-1.5 text-right">
                  <div className="flex justify-between text-stone-600">
                    <span>Subtotal:</span>
                    <span>${order.subtotal.toFixed(2)}</span>
                  </div>
                  {order.discount > 0 && (
                    <div className="flex justify-between text-red-600">
                      <span>Discount:</span>
                      <span>-${order.discount.toFixed(2)}</span>
                    </div>
                  )}
                  {order.deliveryFee > 0 && (
                    <div className="flex justify-between text-stone-600">
                      <span>Delivery / Shipping:</span>
                      <span>+${order.deliveryFee.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-extrabold text-base text-stone-950 border-t border-stone-300 pt-1.5">
                    <span>Total Due:</span>
                    <span>${order.total.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* Packing Sign-off Footer */}
              <div className="pt-6 border-t border-dashed border-stone-200 flex justify-between items-end text-[11px] text-stone-400">
                <div>
                  <div>Packed By: ______________________</div>
                  <div className="mt-1">Batch QA &amp; Seal Verified: [ &nbsp; ] Yes</div>
                </div>
                <div className="text-right">
                  <p className="italic text-stone-500">Thank you for supporting Renee&apos;s Artisanal!</p>
                  <p className="text-[10px] text-stone-500 mt-0.5 font-medium">
                    {hasCoconutBlaze
                      ? 'Keep Coconut Blaze refrigerated • Refrigerate other sauces after opening.'
                      : 'Keep refrigerated after opening.'}
                  </p>
                </div>
              </div>
            </>
          ) : (
            /* Bottle & Case Lot Traceability Labels Grid */
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                <div>
                  <h2 className="font-serif-brand text-xl font-bold text-stone-900">
                    Bottle &amp; Case Traceability Labels — {order.orderNumber}
                  </h2>
                  <p className="text-xs text-stone-500">
                    Customer: {order.customerName} · {totalBottles} bottles total
                  </p>
                </div>
                <span className="font-mono-numbers text-xs font-bold text-amber-900">
                  {getOrderDistinctLots(order).join(', ') || 'Small Batch'}
                </span>
              </div>

              {/* Label Date & Code Controls (hidden on print) */}
              <div className="no-print bg-stone-50 border border-stone-200 rounded-xl p-3 flex flex-wrap items-end justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">
                      Mfg Date Override
                    </label>
                    <input
                      type="date"
                      value={overrideMfgDate}
                      onChange={(e) => {
                        setOverrideMfgDate(e.target.value);
                        if (e.target.value && !overrideBestByDate) {
                          setOverrideBestByDate(addOneYearIso(e.target.value));
                        }
                      }}
                      className="px-2.5 py-1 bg-white border border-stone-300 rounded-lg font-mono-numbers text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">
                      Best Before Override
                    </label>
                    <input
                      type="date"
                      value={overrideBestByDate}
                      onChange={(e) => setOverrideBestByDate(e.target.value)}
                      className="px-2.5 py-1 bg-white border border-stone-300 rounded-lg font-mono-numbers text-[11px]"
                    />
                  </div>
                  {(overrideMfgDate || overrideBestByDate) && (
                    <button
                      type="button"
                      onClick={() => {
                        setOverrideMfgDate('');
                        setOverrideBestByDate('');
                      }}
                      className="mt-4 px-2 py-1 text-[11px] font-semibold text-stone-600 hover:text-stone-900 underline cursor-pointer"
                    >
                      Use batch defaults
                    </button>
                  )}
                </div>

                <div className="inline-flex items-center p-0.5 bg-stone-200/70 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={() => setLabelCodeMode('both')}
                    className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 cursor-pointer ${
                      labelCodeMode === 'both'
                        ? 'bg-amber-950 text-white'
                        : 'text-stone-700 hover:text-stone-900'
                    }`}
                  >
                    <QrCode className="w-3 h-3" />
                    <span>QR + Barcode</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLabelCodeMode('qr')}
                    className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 cursor-pointer ${
                      labelCodeMode === 'qr'
                        ? 'bg-amber-950 text-white'
                        : 'text-stone-700 hover:text-stone-900'
                    }`}
                  >
                    <QrCode className="w-3 h-3" />
                    <span>QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLabelCodeMode('barcode')}
                    className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 cursor-pointer ${
                      labelCodeMode === 'barcode'
                        ? 'bg-amber-950 text-white'
                        : 'text-stone-700 hover:text-stone-900'
                    }`}
                  >
                    <Barcode className="w-3 h-3" />
                    <span>Barcode</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {labelCards.map((lbl) => {
                  const meta = getProductLabelMeta(lbl.productName);
                  const origin =
                    typeof window !== 'undefined' && window.location?.origin
                      ? window.location.origin
                      : 'https://renees-artisanal.app';
                  const qrValue = `${origin}/?action=order&productId=${encodeURIComponent(lbl.productId)}`;

                  return (
                    <PrintableBottleLabel
                      key={lbl.key}
                      productName={lbl.productName}
                      sku={lbl.sku}
                      bottleSize={lbl.bottleSize}
                      explicitImage={meta.labelImage}
                      mfgDate={lbl.mfgDate}
                      bestBeforeDate={lbl.bestBy}
                      batchCode={lbl.batchCode}
                      qrValue={qrValue}
                      barcodeValue={lbl.sku}
                      codeDisplay={labelCodeMode}
                      orderNumber={order.orderNumber}
                      quantityBadge={`${lbl.quantity}x`}
                      compact={true}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Delete Confirmation Modal */}
        <ConfirmationModal
          isOpen={isDeleting}
          title={`Delete Order ${order.orderNumber}`}
          message="Are you sure you want to delete this order? All invoice items, metrics, and customer tracking will be permanently removed."
          confirmText="Yes, Delete Order"
          cancelText="Cancel"
          isDestructive={true}
          itemDetails={[
            { label: 'Customer', value: order.customerName },
            { label: 'Bottles', value: `${totalBottles} bottles` },
            { label: 'Total Due', value: `$${order.total.toFixed(2)}` },
          ]}
          onConfirm={() => {
            deleteOrder(order.id);
            setIsDeleting(false);
            setViewingInvoiceOrder(null);
          }}
          onCancel={() => setIsDeleting(false)}
        />
      </div>
    </div>
  );
};

