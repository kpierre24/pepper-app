import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { X, ChefHat, Flame, Calendar, DollarSign, PackagePlus } from 'lucide-react';

function getSauceInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'RA';
}

function getOneYearLater(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) {
    const next = new Date();
    next.setFullYear(next.getFullYear() + 1);
    return next.toISOString().split('T')[0];
  }
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().split('T')[0];
}

export const LogBatchModal: React.FC = () => {
  const {
    products,
    batches,
    logBatchModalState,
    closeLogBatchModal,
    logBatch,
  } = useApp();

  const [productId, setProductId] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [quantityCooked, setQuantityCooked] = useState<number>(24);
  const [actualBatchCost, setActualBatchCost] = useState<number>(204);
  const [cookedDate, setCookedDate] = useState('');
  const [bestByDate, setBestByDate] = useState('');
  const [notes, setNotes] = useState('');
  const [updateProductCost, setUpdateProductCost] = useState(false);
  const [deductPackaging, setDeductPackaging] = useState(true);

  const selectedProduct = products.find((p) => p.id === productId);

  const generateCode = (pId: string, dateVal: string) => {
    const prod = products.find((p) => p.id === pId);
    const prefix = getSauceInitials(prod?.name || 'RA');
    const compactDate = dateVal.replace(/-/g, '').slice(2, 8);
    const sameDayCount = batches.filter(
      (b) => b.productId === pId && b.cookedDate === dateVal
    ).length;
    const seq = String(sameDayCount + 1).padStart(2, '0');
    return `${prefix}-${compactDate}-${seq}`;
  };

  useEffect(() => {
    if (!logBatchModalState.isOpen) return;

    const today = new Date().toISOString().split('T')[0];
    const targetProdId = logBatchModalState.productId || products[0]?.id || '';
    const targetProd = products.find((p) => p.id === targetProdId);
    const qty = Math.max(1, logBatchModalState.suggestedQty || 24);
    const estCost = Number(((targetProd?.productionCost || 8.5) * qty).toFixed(2));

    setProductId(targetProdId);
    setCookedDate(today);
    setBestByDate(getOneYearLater(today));
    setQuantityCooked(qty);
    setActualBatchCost(estCost);
    setBatchCode(generateCode(targetProdId, today));
    setNotes('');
    setUpdateProductCost(false);
    setDeductPackaging(true);
  }, [logBatchModalState.isOpen, logBatchModalState.productId, logBatchModalState.suggestedQty, products]);

  const handleProductChange = (newId: string) => {
    setProductId(newId);
    const prod = products.find((p) => p.id === newId);
    if (prod) {
      setActualBatchCost(Number((prod.productionCost * quantityCooked).toFixed(2)));
    }
    setBatchCode(generateCode(newId, cookedDate));
  };

  const handleQuantityChange = (nextQty: number) => {
    const safeQty = Math.max(1, nextQty);
    setQuantityCooked(safeQty);
    if (selectedProduct) {
      setActualBatchCost(Number((selectedProduct.productionCost * safeQty).toFixed(2)));
    }
  };

  const handleCookedDateChange = (nextDate: string) => {
    setCookedDate(nextDate);
    setBestByDate(getOneYearLater(nextDate));
    setBatchCode(generateCode(productId, nextDate));
  };

  const unitCost = quantityCooked > 0 ? actualBatchCost / quantityCooked : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId || quantityCooked <= 0) return;

    logBatch({
      productId,
      batchCode,
      quantityCooked,
      actualBatchCost,
      cookedDate,
      bestByDate,
      notes,
      updateProductCost,
      deductPackaging,
    });

    closeLogBatchModal();
  };

  if (!logBatchModalState.isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-stone-200 overflow-hidden my-6">
        <div className="bg-amber-950 text-white px-6 py-4 flex items-center justify-between border-b border-amber-900">
          <div className="flex items-center gap-2.5">
            <span className="p-1.5 bg-red-600 rounded-lg text-white">
              <ChefHat className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-serif-brand text-lg font-bold">
                Log Cooked Kitchen Batch
              </h3>
              <p className="text-xs text-amber-300">
                Record fresh bottles produced, lot code &amp; actual batch cost
              </p>
            </div>
          </div>
          <button
            onClick={closeLogBatchModal}
            className="p-1.5 text-amber-200 hover:text-white rounded-lg hover:bg-amber-900 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {/* Sauce Selection */}
          <div>
            <label className="block text-stone-700 font-bold mb-1">Pepper Sauce Recipe *</label>
            <select
              value={productId}
              onChange={(e) => handleProductChange(e.target.value)}
              className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold text-stone-900"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.bottleSize}) — Current stock: {p.inventoryCount}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-stone-700 font-bold mb-1">Bottles Produced *</label>
              <div className="relative">
                <PackagePlus className="w-4 h-4 text-stone-400 absolute left-3 top-2" />
                <input
                  type="number"
                  min={1}
                  required
                  value={quantityCooked}
                  onChange={(e) => handleQuantityChange(parseInt(e.target.value, 10) || 1)}
                  className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-bold font-mono-numbers text-stone-900"
                />
              </div>
              {selectedProduct && (
                <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                  New stock after batch: {selectedProduct.inventoryCount + quantityCooked} bottles
                </p>
              )}
            </div>

            <div>
              <label className="block text-stone-700 font-bold mb-1">Batch / Lot Code *</label>
              <div className="relative">
                <Flame className="w-4 h-4 text-red-500 absolute left-3 top-2" />
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={batchCode}
                  onChange={(e) => setBatchCode(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono-numbers font-bold text-stone-900 uppercase"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-stone-700 font-bold mb-1">Cooked Date *</label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-stone-400 absolute left-3 top-2" />
                <input
                  type="date"
                  required
                  value={cookedDate}
                  onChange={(e) => handleCookedDateChange(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-stone-700 font-bold mb-1">Best-By Date *</label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-stone-400 absolute left-3 top-2" />
                <input
                  type="date"
                  required
                  value={bestByDate}
                  onChange={(e) => setBestByDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                />
              </div>
            </div>
          </div>

          <div className="p-3.5 bg-amber-50/70 rounded-xl border border-amber-200 space-y-2">
            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-amber-950 font-bold mb-1">Actual Total Batch Cost ($)</label>
                <div className="relative">
                  <DollarSign className="w-3.5 h-3.5 text-amber-700 absolute left-2.5 top-2.5" />
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={actualBatchCost}
                    onChange={(e) => setActualBatchCost(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-full pl-7 pr-3 py-1.5 bg-white border border-amber-300 rounded-lg font-mono-numbers font-bold text-stone-900"
                  />
                </div>
              </div>

              <div className="bg-white px-3 py-1.5 rounded-lg border border-amber-200 text-right">
                <span className="text-[10px] text-stone-500 uppercase font-bold block">
                  Cost / Bottle
                </span>
                <span className="text-base font-extrabold font-mono-numbers text-amber-950">
                  ${unitCost.toFixed(2)}
                </span>
              </div>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-amber-900 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={updateProductCost}
                onChange={(e) => setUpdateProductCost(e.target.checked)}
                className="rounded text-amber-700 focus:ring-amber-500"
              />
              <span>
                Update catalog unit cost for <strong>{selectedProduct?.name}</strong> to{' '}
                <strong className="font-mono-numbers">${unitCost.toFixed(2)}</strong>
              </span>
            </label>

            <label className="flex items-center gap-2 text-[11px] text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={deductPackaging}
                onChange={(e) => setDeductPackaging(e.target.checked)}
                className="rounded text-amber-700 focus:ring-amber-500"
              />
              <span>
                Auto-deduct empty{' '}
                <strong>
                  {selectedProduct?.bottleSize.includes('500')
                    ? '500 ml'
                    : selectedProduct?.bottleSize.includes('200') ||
                      selectedProduct?.bottleSize.includes('250')
                    ? '200 ml'
                    : '125 ml'}
                </strong>{' '}
                bottles, caps, bands &amp; labels (<strong className="font-mono-numbers">-{quantityCooked}</strong>) from Supplies
              </span>
            </label>
          </div>

          <div>
            <label className="block text-stone-700 font-bold mb-1">Batch Kitchen Notes</label>
            <input
              type="text"
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Extra ripe red Scotch Bonnets, pH tested 3.4"
              className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200">
            <button
              type="button"
              onClick={closeLogBatchModal}
              className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-bold rounded-xl shadow-md cursor-pointer transition"
            >
              Log Batch &amp; Add +{quantityCooked} Bottles
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
