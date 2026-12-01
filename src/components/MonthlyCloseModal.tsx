import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  CalendarCheck2,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  PackageOpen,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useApp, getOrderBottleCount } from '../context/AppContext';
import { getNextMonthKey, isValidMonthKey } from '../utils/accountingPeriod';

export const MonthlyCloseModal: React.FC = () => {
  const {
    isMonthlyCloseModalOpen,
    setIsMonthlyCloseModalOpen,
    activeMonth,
    getMonthClosePreview,
    closeMonth,
  } = useApp();

  const [targetMonth, setTargetMonth] = useState(activeMonth);
  const [nextMonth, setNextMonth] = useState(getNextMonthKey(activeMonth));
  const [notes, setNotes] = useState('');
  const [closedNotice, setClosedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isMonthlyCloseModalOpen) {
      setTargetMonth(activeMonth);
      setNextMonth(getNextMonthKey(activeMonth));
      setNotes('');
    }
  }, [isMonthlyCloseModalOpen, activeMonth]);

  const preview = useMemo(
    () => getMonthClosePreview(targetMonth, nextMonth),
    [getMonthClosePreview, targetMonth, nextMonth]
  );

  const handleTargetMonthChange = (val: string) => {
    if (!isValidMonthKey(val)) return;
    setTargetMonth(val);
    setNextMonth(getNextMonthKey(val));
  };

  const handleConfirmClose = (e: React.FormEvent) => {
    e.preventDefault();
    if (preview.alreadyClosed) return;
    const result = closeMonth({
      targetMonth: preview.closingMonth,
      nextMonth: preview.nextMonth,
      notes,
    });
    if (result) {
      setIsMonthlyCloseModalOpen(false);
      setClosedNotice(
        `Closed ${result.label} and transferred ${result.carriedOverOrdersCount} unfulfilled order${
          result.carriedOverOrdersCount === 1 ? '' : 's'
        } into ${preview.nextLabel}.`
      );
      setTimeout(() => setClosedNotice(null), 5000);
    }
  };

  return (
    <>
      {isMonthlyCloseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-stone-200 overflow-hidden my-6">
            {/* Header */}
            <div className="bg-amber-950 text-white px-6 py-4 flex items-center justify-between border-b border-amber-900">
              <div className="flex items-center gap-2.5">
                <CalendarCheck2 className="w-5 h-5 text-amber-300" />
                <div>
                  <h3 className="font-serif-brand text-lg font-bold leading-tight">
                    Month-End Close-Off &amp; Order Rollover
                  </h3>
                  <p className="text-[11px] text-amber-200/80">
                    Lock monthly gains, losses &amp; expenses and carry unfulfilled orders into the new month.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMonthlyCloseModalOpen(false)}
                className="p-1 text-amber-200 hover:text-white rounded-lg cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmClose} className="p-6 space-y-5 text-xs">
              {/* Period Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-stone-50 p-4 rounded-xl border border-stone-200">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">
                    Month to Close
                  </label>
                  <input
                    type="month"
                    value={targetMonth}
                    onChange={(e) => handleTargetMonthChange(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
                  />
                  <div className="text-[11px] text-stone-500 mt-1">
                    Closing: <strong className="text-stone-800">{preview.closingLabel}</strong>
                  </div>
                </div>

                <div>
                  <label className="block text-stone-700 font-bold mb-1">
                    New Active Month (Start From $0)
                  </label>
                  <input
                    type="month"
                    value={nextMonth}
                    min={getNextMonthKey(targetMonth)}
                    onChange={(e) => {
                      if (isValidMonthKey(e.target.value)) setNextMonth(e.target.value);
                    }}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg font-mono-numbers font-semibold text-stone-900"
                  />
                  <div className="text-[11px] text-stone-500 mt-1">
                    Next period: <strong className="text-emerald-800">{preview.nextLabel}</strong>
                  </div>
                </div>
              </div>

              {preview.alreadyClosed && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>{preview.closingLabel}</strong> has already been closed. Select an open month or reopen it from the Monthly Ledger before closing again.
                  </span>
                </div>
              )}

              {/* Closing Month Financial Scorecard */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-stone-800 uppercase tracking-wider text-[11px]">
                    {preview.closingLabel} Financial Summary
                  </h4>
                  <span className="text-[11px] text-stone-500 font-mono-numbers tabular-nums">
                    {preview.fulfilledOrders.length} fulfilled · {preview.closingExpenses.length} expenses
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-numbers tabular-nums">
                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                    <span className="text-[10px] font-sans font-semibold uppercase text-stone-500 block">
                      Fulfilled Revenue
                    </span>
                    <strong className="text-base text-stone-900">
                      ${preview.grossRevenue.toFixed(2)}
                    </strong>
                    <span className="text-[10px] font-sans text-stone-500 block mt-0.5">
                      {preview.bottlesSold} bottles sold
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                    <span className="text-[10px] font-sans font-semibold uppercase text-stone-500 block">
                      Gross Profit
                    </span>
                    <strong className="text-base text-emerald-800">
                      +${preview.grossProfit.toFixed(2)}
                    </strong>
                    <span className="text-[10px] font-sans text-stone-500 block mt-0.5">
                      COGS ${preview.productionCost.toFixed(2)}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                    <span className="text-[10px] font-sans font-semibold uppercase text-stone-500 block">
                      Monthly Expenses
                    </span>
                    <strong className="text-base text-red-700">
                      -${preview.totalExpenses.toFixed(2)}
                    </strong>
                    <span className="text-[10px] font-sans text-stone-500 block mt-0.5">
                      {preview.closingExpenses.length} logged items
                    </span>
                  </div>

                  <div
                    className={`p-3 rounded-xl border ${
                      preview.netProfit >= 0
                        ? 'bg-emerald-50 border-emerald-200'
                        : 'bg-red-50 border-red-200'
                    }`}
                  >
                    <span className="text-[10px] font-sans font-semibold uppercase text-stone-600 flex items-center gap-1">
                      {preview.netProfit >= 0 ? (
                        <TrendingUp className="w-3 h-3 text-emerald-700" />
                      ) : (
                        <TrendingDown className="w-3 h-3 text-red-700" />
                      )}
                      Net {preview.netProfit >= 0 ? 'Gain' : 'Loss'}
                    </span>
                    <strong
                      className={`text-base ${
                        preview.netProfit >= 0 ? 'text-emerald-800' : 'text-red-800'
                      }`}
                    >
                      {preview.netProfit >= 0 ? '+' : '-'}${Math.abs(preview.netProfit).toFixed(2)}
                    </strong>
                    <span className="text-[10px] font-sans text-stone-600 block mt-0.5">
                      {preview.netMarginPercent.toFixed(1)}% net margin
                    </span>
                  </div>
                </div>
              </div>

              {/* Unfulfilled Orders Transferring Over */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-stone-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <PackageOpen className="w-3.5 h-3.5 text-amber-800" />
                    <span>
                      Unfulfilled Orders Carrying Over to {preview.nextLabel} ({preview.carryOverOrders.length})
                    </span>
                  </h4>
                  <span className="font-mono-numbers tabular-nums font-bold text-amber-900">
                    ${preview.carriedOverValue.toFixed(2)} pipeline
                  </span>
                </div>

                {preview.carryOverOrders.length === 0 ? (
                  <div className="p-3.5 rounded-xl bg-stone-50 border border-dashed border-stone-300 text-stone-600">
                    No unfulfilled orders remaining — {preview.nextLabel} will start with an empty queue.
                  </div>
                ) : (
                  <div className="max-h-44 overflow-y-auto border border-stone-200 rounded-xl divide-y divide-stone-100">
                    {preview.carryOverOrders.map((ord) => (
                      <div
                        key={ord.id}
                        className="px-3.5 py-2 flex items-center justify-between gap-3 bg-white hover:bg-stone-50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-numbers font-bold text-amber-900">
                              {ord.orderNumber}
                            </span>
                            <span className="font-semibold text-stone-800 truncate">
                              {ord.customerName}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-500 capitalize">
                            {ord.status.replace('_', ' ')} · {getOrderBottleCount(ord)} bottles
                          </div>
                        </div>
                        <div className="text-right font-mono-numbers tabular-nums font-bold text-stone-900 shrink-0">
                          ${ord.total.toFixed(2)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="block text-stone-700 font-bold mb-1">
                  Close-Off Notes (Optional)
                </label>
                <input
                  type="text"
                  maxLength={600}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={`e.g. Closed ${preview.closingLabel} books; carrying open orders into ${preview.nextLabel}`}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                />
              </div>

              {/* Rollover Guarantee Summary */}
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-[11px] text-stone-600 space-y-1">
                <div>
                  1. <strong className="text-stone-900">{preview.closingLabel}</strong> gains, losses, and expenses lock into your Monthly Ledger.
                </div>
                <div>
                  2. <strong className="text-stone-900">{preview.carryOverOrders.length} unfulfilled order{preview.carryOverOrders.length === 1 ? '' : 's'}</strong> transfer automatically to <strong className="text-stone-900">{preview.nextLabel}</strong> and count when fulfilled.
                </div>
                <div>
                  3. <strong className="text-stone-900">{preview.nextLabel}</strong> begins fresh at <strong className="font-mono-numbers text-stone-900">$0.00</strong> revenue and <strong className="font-mono-numbers text-stone-900">$0.00</strong> expenses.
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsMonthlyCloseModalOpen(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={preview.alreadyClosed}
                  className="flex items-center gap-1.5 px-5 py-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 disabled:opacity-50 text-white font-bold rounded-xl shadow-sm cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Close {preview.closingLabel} &amp; Start {preview.nextLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {closedNotice && (
        <div className="fixed bottom-5 right-5 z-50 bg-stone-900 text-amber-100 px-4 py-3 rounded-xl shadow-2xl border border-amber-700 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{closedNotice}</span>
        </div>
      )}
    </>
  );
};
