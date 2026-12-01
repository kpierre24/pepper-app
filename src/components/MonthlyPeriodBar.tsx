import React from 'react';
import { Calendar, Lock, ArrowRight, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatMonthLabel, formatMonthShort } from '../utils/accountingPeriod';

interface MonthlyPeriodBarProps {
  contextLabel?: string;
}

export const MonthlyPeriodBar: React.FC<MonthlyPeriodBarProps> = ({ contextLabel }) => {
  const {
    activeMonth,
    selectedPeriod,
    setSelectedPeriod,
    monthlyCloses,
    setIsMonthlyCloseModalOpen,
  } = useApp();

  const matchedClose = monthlyCloses.find((mc) => mc.month === selectedPeriod);
  const isAllTime = selectedPeriod === 'all';
  const isViewingActive = selectedPeriod === activeMonth;

  const periodTitle = isAllTime
    ? 'All-Time Combined'
    : formatMonthLabel(selectedPeriod);

  const periodMeta = isAllTime
    ? 'All open & closed months combined'
    : matchedClose
    ? `Closed ${new Date(matchedClose.closedAt).toLocaleDateString()} · ${matchedClose.carriedOverOrdersCount} carried to ${formatMonthShort(matchedClose.nextMonth)}`
    : `Open accounting month${monthlyCloses.length > 0 ? ' · Fresh monthly evaluation' : ''}`;

  return (
    <div className="bg-white rounded-xl border border-stone-200 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="p-2 rounded-lg bg-stone-100 text-stone-700 shrink-0">
          {matchedClose ? <Lock className="w-4 h-4 text-amber-800" /> : <Calendar className="w-4 h-4 text-amber-800" />}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="font-bold text-stone-900 text-sm">{periodTitle}</span>
            {contextLabel && (
              <>
                <span className="text-stone-300" aria-hidden="true">·</span>
                <span className="text-stone-600 font-medium">{contextLabel}</span>
              </>
            )}
          </div>
          <p className="text-[11px] text-stone-500 mt-0.5 truncate">{periodMeta}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <label className="sr-only" htmlFor="accounting-period-select">
          Accounting Period
        </label>
        <select
          id="accounting-period-select"
          value={selectedPeriod}
          onChange={(e) => setSelectedPeriod(e.target.value)}
          className="px-3 py-1.5 text-xs font-semibold bg-stone-50 border border-stone-300 rounded-lg text-stone-800 cursor-pointer"
        >
          <option value={activeMonth}>
            Active Month: {formatMonthLabel(activeMonth)}
          </option>
          {monthlyCloses.map((mc) => (
            <option key={mc.id} value={mc.month}>
              Closed: {mc.label} ({mc.netProfit >= 0 ? '+' : '-'}${Math.abs(mc.netProfit).toFixed(2)})
            </option>
          ))}
          <option value="all">All-Time Combined</option>
        </select>

        {!isViewingActive && (
          <button
            type="button"
            onClick={() => setSelectedPeriod(activeMonth)}
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-300 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Back to {formatMonthShort(activeMonth)}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setIsMonthlyCloseModalOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-stone-900 hover:bg-black text-amber-100 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition"
        >
          <span>Close {formatMonthShort(activeMonth)}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
