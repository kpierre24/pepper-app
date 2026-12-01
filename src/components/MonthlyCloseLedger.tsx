import React, { useMemo, useState } from 'react';
import { CalendarCheck2, Download, Eye, Lock, RotateCcw, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatMonthLabel, formatMonthShort } from '../utils/accountingPeriod';
import { downloadCSV } from '../utils/exportAndShare';
import { ConfirmationModal } from './ConfirmationModal';

export const MonthlyCloseLedger: React.FC = () => {
  const {
    activeMonth,
    selectedPeriod,
    setSelectedPeriod,
    monthlyCloses,
    getMonthClosePreview,
    setIsMonthlyCloseModalOpen,
    reopenLastClosedMonth,
  } = useApp();

  const [confirmReopen, setConfirmReopen] = useState(false);

  const activePreview = useMemo(
    () => getMonthClosePreview(activeMonth),
    [getMonthClosePreview, activeMonth]
  );

  const sortedClosed = useMemo(
    () => [...monthlyCloses].sort((a, b) => b.month.localeCompare(a.month)),
    [monthlyCloses]
  );

  const latestClosedMonth = sortedClosed[0]?.month;

  const handleExportLedgerCSV = () => {
    const headers = [
      'Month',
      'Status',
      'Fulfilled Orders',
      'Carried Over Orders',
      'Bottles Sold',
      'Fulfilled Revenue ($)',
      'Production Cost ($)',
      'Gross Profit ($)',
      'Expenses ($)',
      'Net Gain / Loss ($)',
      'Net Margin (%)',
      'Notes',
    ];

    const rows: (string | number)[][] = [
      [
        activePreview.closingLabel,
        'Open (Active)',
        activePreview.fulfilledOrders.length,
        activePreview.carryOverOrders.length,
        activePreview.bottlesSold,
        activePreview.grossRevenue.toFixed(2),
        activePreview.productionCost.toFixed(2),
        activePreview.grossProfit.toFixed(2),
        activePreview.totalExpenses.toFixed(2),
        activePreview.netProfit.toFixed(2),
        activePreview.netMarginPercent.toFixed(1),
        'Current open period',
      ],
      ...sortedClosed.map((mc) => [
        mc.label,
        `Closed (${mc.closedAt.slice(0, 10)})`,
        mc.fulfilledOrdersCount,
        mc.carriedOverOrdersCount,
        mc.bottlesSold,
        mc.grossRevenue.toFixed(2),
        mc.productionCost.toFixed(2),
        mc.grossProfit.toFixed(2),
        mc.totalExpenses.toFixed(2),
        mc.netProfit.toFixed(2),
        mc.netMarginPercent.toFixed(1),
        mc.notes || '',
      ]),
    ];

    downloadCSV(
      `renees-artisanal-monthly-ledger-${new Date().toISOString().split('T')[0]}.csv`,
      headers,
      rows
    );
  };

  return (
    <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarCheck2 className="w-4 h-4 text-amber-800" />
            <h3 className="font-serif-brand text-lg font-bold text-stone-900">
              Monthly Close-Offs: Gains, Losses &amp; Expenses Ledger
            </h3>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            Evaluate profit, COGS, and overhead month by month. Closing a month locks its numbers and transfers unfulfilled orders forward.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportLedgerCSV}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-300 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export P&amp;L CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setIsMonthlyCloseModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-stone-900 hover:bg-black text-amber-100 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition"
          >
            <span>Close {formatMonthShort(activeMonth)}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[11px]">
              <th className="py-2.5 pr-3">Month</th>
              <th className="py-2.5 px-2 text-right">Fulfilled</th>
              <th className="py-2.5 px-2 text-right">Carried Over</th>
              <th className="py-2.5 px-2 text-right">Revenue</th>
              <th className="py-2.5 px-2 text-right">COGS</th>
              <th className="py-2.5 px-2 text-right">Gross Profit</th>
              <th className="py-2.5 px-2 text-right">Expenses</th>
              <th className="py-2.5 px-2 text-right">Net Gain / Loss</th>
              <th className="py-2.5 px-2 text-right">Net Margin</th>
              <th className="py-2.5 pl-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 font-mono-numbers tabular-nums">
            {/* Active Open Month Row */}
            <tr
              className={`transition ${
                selectedPeriod === activeMonth ? 'bg-amber-50/50' : 'hover:bg-stone-50/70'
              }`}
            >
              <td className="py-3 pr-3 font-sans">
                <div className="font-bold text-stone-900">
                  {formatMonthLabel(activeMonth)}
                </div>
                <div className="text-[11px] text-emerald-700 font-medium">
                  Active Open Month
                </div>
              </td>
              <td className="py-3 px-2 text-right text-stone-800">
                {activePreview.fulfilledOrders.length}
              </td>
              <td className="py-3 px-2 text-right text-amber-900">
                {activePreview.carryOverOrders.length} open
              </td>
              <td className="py-3 px-2 text-right font-bold text-stone-900">
                ${activePreview.grossRevenue.toFixed(2)}
              </td>
              <td className="py-3 px-2 text-right text-stone-600">
                ${activePreview.productionCost.toFixed(2)}
              </td>
              <td className="py-3 px-2 text-right font-semibold text-emerald-700">
                +${activePreview.grossProfit.toFixed(2)}
              </td>
              <td className="py-3 px-2 text-right font-semibold text-red-700">
                -${activePreview.totalExpenses.toFixed(2)}
              </td>
              <td
                className={`py-3 px-2 text-right font-extrabold ${
                  activePreview.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {activePreview.netProfit >= 0 ? '+' : '-'}$
                {Math.abs(activePreview.netProfit).toFixed(2)}
              </td>
              <td className="py-3 px-2 text-right text-stone-700 font-semibold">
                {activePreview.netMarginPercent.toFixed(1)}%
              </td>
              <td className="py-3 pl-2 text-right font-sans whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => setSelectedPeriod(activeMonth)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition ${
                    selectedPeriod === activeMonth
                      ? 'bg-stone-900 text-amber-100'
                      : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                  }`}
                >
                  {selectedPeriod === activeMonth ? 'Viewing' : 'Inspect'}
                </button>
              </td>
            </tr>

            {/* Closed Month Snapshots */}
            {sortedClosed.map((mc) => {
              const isSelected = selectedPeriod === mc.month;
              const isLatestClosed = mc.month === latestClosedMonth;
              return (
                <tr
                  key={mc.id}
                  className={`transition ${
                    isSelected ? 'bg-amber-50/50' : 'hover:bg-stone-50/70'
                  }`}
                >
                  <td className="py-3 pr-3 font-sans">
                    <div className="flex items-center gap-1.5 font-bold text-stone-900">
                      <Lock className="w-3 h-3 text-stone-400 shrink-0" />
                      <span>{mc.label}</span>
                    </div>
                    <div className="text-[11px] text-stone-500">
                      Closed {new Date(mc.closedAt).toLocaleDateString()}
                      {mc.notes ? ` · ${mc.notes}` : ''}
                    </div>
                  </td>
                  <td className="py-3 px-2 text-right text-stone-800">
                    {mc.fulfilledOrdersCount}
                  </td>
                  <td className="py-3 px-2 text-right text-stone-600">
                    {mc.carriedOverOrdersCount} → {formatMonthShort(mc.nextMonth)}
                  </td>
                  <td className="py-3 px-2 text-right font-bold text-stone-900">
                    ${mc.grossRevenue.toFixed(2)}
                  </td>
                  <td className="py-3 px-2 text-right text-stone-600">
                    ${mc.productionCost.toFixed(2)}
                  </td>
                  <td className="py-3 px-2 text-right font-semibold text-emerald-700">
                    +${mc.grossProfit.toFixed(2)}
                  </td>
                  <td className="py-3 px-2 text-right font-semibold text-red-700">
                    -${mc.totalExpenses.toFixed(2)}
                  </td>
                  <td
                    className={`py-3 px-2 text-right font-extrabold ${
                      mc.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {mc.netProfit >= 0 ? '+' : '-'}${Math.abs(mc.netProfit).toFixed(2)}
                  </td>
                  <td className="py-3 px-2 text-right text-stone-700 font-semibold">
                    {mc.netMarginPercent.toFixed(1)}%
                  </td>
                  <td className="py-3 pl-2 text-right font-sans whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => setSelectedPeriod(mc.month)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition ${
                        isSelected
                          ? 'bg-stone-900 text-amber-100'
                          : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                      }`}
                    >
                      <Eye className="w-3 h-3" />
                      <span>{isSelected ? 'Viewing' : 'Inspect'}</span>
                    </button>
                    {isLatestClosed && (
                      <button
                        type="button"
                        onClick={() => setConfirmReopen(true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-100 cursor-pointer transition"
                        title={`Reopen ${mc.label}`}
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reopen</span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {sortedClosed.length === 0 && (
        <div className="p-3.5 rounded-xl bg-stone-50 border border-dashed border-stone-300 text-xs text-stone-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            No closed months archived yet. When ready to start the next month from scratch, click{' '}
            <strong>Close {formatMonthShort(activeMonth)}</strong> to lock this month&apos;s P&amp;L and carry over all unfulfilled orders.
          </span>
        </div>
      )}

      <ConfirmationModal
        isOpen={confirmReopen}
        title={`Reopen ${latestClosedMonth ? formatMonthLabel(latestClosedMonth) : 'Closed Month'}?`}
        message="This will unlock the most recent closed month, remove its close-off snapshot, and move any still-unfulfilled carried-over orders back into that month."
        confirmText="Yes, Reopen Month"
        cancelText="Keep Closed"
        isDestructive={false}
        onConfirm={() => {
          reopenLastClosedMonth();
          setConfirmReopen(false);
        }}
        onCancel={() => setConfirmReopen(false)}
      />
    </div>
  );
};
