import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Expense, ExpenseCategory } from '../types';
import {
  Receipt,
  Plus,
  Search,
  Edit2,
  Trash2,
  TrendingUp,
  TrendingDown,
  DollarSign,
  X,
  Repeat,
  Download,
  Play,
} from 'lucide-react';
import { ConfirmationModal } from './ConfirmationModal';
import { downloadCSV } from '../utils/exportAndShare';
import { MonthlyPeriodBar } from './MonthlyPeriodBar';
import { getDefaultDateForActiveMonth } from '../utils/accountingPeriod';

const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; badgeClass: string; barClass: string }
> = {
  ingredients_bulk: {
    label: 'Bulk Peppers & Produce',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
    barClass: 'bg-red-600',
  },
  packaging_labels: {
    label: 'Bottles, Caps & Labels',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    barClass: 'bg-amber-500',
  },
  market_fees: {
    label: 'Farmers Market & Booth Fees',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
    barClass: 'bg-purple-600',
  },
  delivery_fuel: {
    label: 'Delivery, Shipping & Fuel',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    barClass: 'bg-blue-600',
  },
  kitchen_utilities: {
    label: 'Kitchen Rent & Utilities',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    barClass: 'bg-teal-600',
  },
  marketing: {
    label: 'Marketing & Promo Samples',
    badgeClass: 'bg-pink-50 text-pink-800 border-pink-200',
    barClass: 'bg-pink-600',
  },
  other: {
    label: 'Other Overhead',
    badgeClass: 'bg-stone-100 text-stone-700 border-stone-200',
    barClass: 'bg-stone-500',
  },
};

function computeDefaultNextDue(baseDate: string, freq: 'weekly' | 'monthly'): string {
  const d = new Date(`${baseDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().split('T')[0];
  if (freq === 'weekly') {
    d.setDate(d.getDate() + 7);
  } else {
    d.setMonth(d.getMonth() + 1);
  }
  return d.toISOString().split('T')[0];
}

export const ExpensesView: React.FC = () => {
  const {
    expenses,
    periodExpenses,
    activeMonth,
    totalStats,
    addExpense,
    updateExpense,
    deleteExpense,
    postDueRecurringExpenses,
  } = useApp();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [postToast, setPostToast] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('ingredients_bulk');
  const [amount, setAmount] = useState<number>(0);
  const [date, setDate] = useState(() => getDefaultDateForActiveMonth(activeMonth));
  const [notes, setNotes] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<'weekly' | 'monthly'>('monthly');
  const [nextDueDate, setNextDueDate] = useState('');
  const [autoPost, setAutoPost] = useState(true);

  const openNewModal = () => {
    const defaultDate = getDefaultDateForActiveMonth(activeMonth);
    setEditingExpense(null);
    setTitle('');
    setCategory('ingredients_bulk');
    setAmount(0);
    setDate(defaultDate);
    setNotes('');
    setIsRecurring(false);
    setRecurrenceFrequency('monthly');
    setNextDueDate(computeDefaultNextDue(defaultDate, 'monthly'));
    setAutoPost(true);
    setIsModalOpen(true);
  };

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setTitle(exp.title);
    setCategory(exp.category);
    setAmount(exp.amount);
    setDate(exp.date);
    setNotes(exp.notes || '');
    const freq = exp.recurrenceFrequency || 'monthly';
    setIsRecurring(Boolean(exp.isRecurring));
    setRecurrenceFrequency(freq);
    setNextDueDate(exp.nextDueDate || computeDefaultNextDue(exp.date, freq));
    setAutoPost(exp.autoPost !== false);
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || amount < 0) return;

    const payload = {
      title: title.trim(),
      category,
      amount: Number(amount.toFixed(2)),
      date,
      notes: notes.trim() || undefined,
      isRecurring,
      recurrenceFrequency: isRecurring ? recurrenceFrequency : undefined,
      nextDueDate: isRecurring
        ? nextDueDate || computeDefaultNextDue(date, recurrenceFrequency)
        : undefined,
      autoPost: isRecurring ? autoPost : undefined,
    };

    if (editingExpense) {
      updateExpense(editingExpense.id, payload);
    } else {
      addExpense(payload);
    }
    setIsModalOpen(false);
  };

  const recurringTemplates = useMemo(
    () => expenses.filter((e) => e.isRecurring),
    [expenses]
  );

  const todayIso = new Date().toISOString().split('T')[0];
  const dueRecurringTemplates = useMemo(
    () => recurringTemplates.filter((e) => e.nextDueDate && e.nextDueDate <= todayIso),
    [recurringTemplates, todayIso]
  );

  const recurringMonthlyRunRate = useMemo(() => {
    return recurringTemplates.reduce((sum, e) => {
      const mult = e.recurrenceFrequency === 'weekly' ? 4.33 : 1;
      return sum + e.amount * mult;
    }, 0);
  }, [recurringTemplates]);

  const handlePostRecurring = (forceIds?: string[]) => {
    const count = postDueRecurringExpenses(forceIds);
    setPostToast(
      count > 0
        ? `Posted ${count} recurring expense${count === 1 ? '' : 's'} to ledger.`
        : 'All recurring expenses are up to date.'
    );
    setTimeout(() => setPostToast(null), 3000);
  };

  const filteredExpenses = useMemo(() => {
    return periodExpenses.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          e.title.toLowerCase().includes(q) ||
          (e.notes && e.notes.toLowerCase().includes(q)) ||
          CATEGORY_META[e.category].label.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [periodExpenses, categoryFilter, searchQuery]);

  const categoryTotals = useMemo(() => {
    const totals = new Map<ExpenseCategory, number>();
    periodExpenses.forEach((e) => {
      totals.set(e.category, (totals.get(e.category) || 0) + e.amount);
    });
    return Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  }, [periodExpenses]);

  const handleExportCSV = () => {
    const headers = [
      'Date',
      'Description',
      'Category',
      'Amount ($)',
      'Recurring',
      'Frequency',
      'Next Due Date',
      'Notes / Vendor',
    ];
    const rows = filteredExpenses.map((e) => [
      e.date,
      e.title,
      CATEGORY_META[e.category].label,
      e.amount.toFixed(2),
      e.isRecurring ? 'Yes' : 'No',
      e.recurrenceFrequency || '',
      e.nextDueDate || '',
      e.notes || '',
    ]);
    downloadCSV(
      `renees-artisanal-expenses-${new Date().toISOString().split('T')[0]}.csv`,
      headers,
      rows
    );
  };

  const netPositive = totalStats.netProfit >= 0;

  return (
    <div className="space-y-6">
      <MonthlyPeriodBar contextLabel="Monthly Expenses & Overhead" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-amber-100 text-amber-800 rounded-lg">
              <Receipt className="w-5 h-5" />
            </span>
            <h2 className="font-serif-brand text-2xl font-bold text-stone-900">
              Business Expenses &amp; Recurring Overhead
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-stone-500 mt-1">
            Track market booth fees, bulk produce runs, bottle freight, and fixed weekly/monthly overhead templates.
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
            onClick={openNewModal}
            className="flex items-center gap-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-semibold text-sm px-4 py-2.5 rounded-xl shadow-md border border-red-400/40 cursor-pointer whitespace-nowrap transition transform active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Record Expense</span>
          </button>
        </div>
      </div>

      {/* Profit Comparison Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-5 border border-stone-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
            <span>Fulfilled Revenue</span>
            <DollarSign className="w-4 h-4 text-stone-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono-numbers tabular-nums text-stone-900">
            ${totalStats.totalRevenueFulfilled.toFixed(2)}
          </div>
          <div className="text-xs text-stone-500 mt-1">Delivered orders</div>
        </div>

        <div className="bg-white rounded-xl p-5 border border-stone-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
            <span>Gross Profit (Sales)</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono-numbers tabular-nums text-emerald-700">
            +${totalStats.totalProfitFulfilled.toFixed(2)}
          </div>
          <div className="text-xs text-stone-500 mt-1">
            After ${totalStats.totalCostFulfilled.toFixed(2)} per-bottle cost
          </div>
        </div>

        <div className="bg-white rounded-xl p-5 border border-stone-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
            <span>Business Overhead</span>
            <TrendingDown className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-2xl font-extrabold font-mono-numbers tabular-nums text-red-700">
            -${totalStats.totalExpenses.toFixed(2)}
          </div>
          <div className="text-xs text-stone-500 mt-1">{periodExpenses.length} recorded expenses</div>
        </div>

        <div
          className={`rounded-xl p-5 border shadow-sm ${
            netPositive
              ? 'bg-emerald-950 text-emerald-50 border-emerald-800'
              : 'bg-red-950 text-red-50 border-red-800'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider opacity-80 mb-2">
            <span>True Net Profit</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono-numbers tabular-nums">
            {netPositive ? '+' : '-'}${Math.abs(totalStats.netProfit).toFixed(2)}
          </div>
          <div className="text-xs opacity-80 mt-1 font-mono-numbers">
            {totalStats.netMarginPercent.toFixed(1)}% net margin (Gross - Overhead)
          </div>
        </div>
      </div>

      {/* Recurring Fixed Overhead Templates */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-50 text-amber-800 rounded-lg">
              <Repeat className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif-brand text-base font-bold text-stone-900">
                Recurring Overhead Templates ({recurringTemplates.length})
              </h3>
              <p className="text-xs text-stone-500">
                Est. monthly fixed commitment:{' '}
                <strong className="font-mono-numbers text-stone-800">
                  ${recurringMonthlyRunRate.toFixed(2)}/mo
                </strong>
                {dueRecurringTemplates.length > 0 && (
                  <span className="text-amber-800 font-semibold">
                    {' '}
                    · {dueRecurringTemplates.length} due now
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {dueRecurringTemplates.length > 0 && (
              <button
                type="button"
                onClick={() => handlePostRecurring()}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-950 hover:bg-stone-900 text-amber-50 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap transition"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Post Due Now ({dueRecurringTemplates.length})</span>
              </button>
            )}
          </div>
        </div>

        {recurringTemplates.length === 0 ? (
          <div className="p-4 rounded-xl bg-stone-50 border border-dashed border-stone-300 text-xs text-stone-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              No recurring overhead templates set up yet. Check <strong>Recurring Fixed Expense</strong> when logging commissary rent, weekly market booth fees, or kitchen utilities.
            </span>
            <button
              type="button"
              onClick={openNewModal}
              className="text-xs font-semibold text-amber-900 hover:underline whitespace-nowrap cursor-pointer self-start sm:self-auto"
            >
              + Add Recurring Template
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {recurringTemplates.map((tpl) => {
              const isDue = Boolean(tpl.nextDueDate && tpl.nextDueDate <= todayIso);
              return (
                <div
                  key={tpl.id}
                  className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2 ${
                    isDue
                      ? 'bg-amber-50/70 border-amber-300'
                      : 'bg-stone-50 border-stone-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-stone-900">{tpl.title}</div>
                      <div className="text-[11px] text-stone-500 mt-0.5 capitalize">
                        {tpl.recurrenceFrequency || 'monthly'} · {CATEGORY_META[tpl.category].label}
                      </div>
                    </div>
                    <div className="font-mono-numbers font-bold text-stone-900">
                      ${tpl.amount.toFixed(2)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-stone-200/70 text-[11px]">
                    <span className={isDue ? 'text-amber-900 font-semibold' : 'text-stone-500'}>
                      Next due: {tpl.nextDueDate || '—'} {tpl.autoPost ? '(Auto)' : '(Manual)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handlePostRecurring([tpl.id])}
                      className="text-amber-900 hover:text-amber-950 font-semibold cursor-pointer"
                    >
                      Post Cycle
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Category Spend Breakdown (if expenses exist) */}
      {categoryTotals.length > 0 && (
        <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm">
          <h3 className="font-serif-brand text-base font-bold text-stone-900 mb-4">
            Overhead Breakdown by Category
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {categoryTotals.map(([cat, amt]) => {
              const pct = totalStats.totalExpenses > 0 ? (amt / totalStats.totalExpenses) * 100 : 0;
              const meta = CATEGORY_META[cat];
              return (
                <div key={cat} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-semibold text-stone-800">{meta.label}</span>
                    <span className="font-mono-numbers font-bold text-stone-900 tabular-nums">
                      ${amt.toFixed(2)} ({pct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${meta.barClass}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter + Ledger Table */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 text-xs">
            <button
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-stone-900 text-white font-bold'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              All ({periodExpenses.length})
            </button>
            {(Object.keys(CATEGORY_META) as ExpenseCategory[]).map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-amber-900 text-white font-bold'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                }`}
              >
                {CATEGORY_META[cat].label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2" />
            <input
              type="text"
              placeholder="Search expenses..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-300 rounded-lg"
            />
          </div>
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="py-12 text-center bg-stone-50 rounded-xl border border-dashed border-stone-300">
            <Receipt className="w-10 h-10 text-stone-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-stone-700">No expenses logged yet</p>
            <p className="text-xs text-stone-500 mt-1 max-w-md mx-auto">
              Log Farmers Market booth fees, bulk Scotch Bonnet purchases, shipping supplies, or vinyl label orders to see your true Net Profit.
            </p>
            <button
              onClick={openNewModal}
              className="mt-3 text-xs bg-amber-800 hover:bg-amber-900 text-white font-semibold px-4 py-2 rounded-lg cursor-pointer"
            >
              + Log First Expense
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredExpenses.map((exp) => {
                  const meta = CATEGORY_META[exp.category];
                  return (
                    <tr key={exp.id} className="hover:bg-stone-50/70 transition">
                      <td className="py-3 px-3 font-mono-numbers text-stone-600 whitespace-nowrap">
                        {exp.date}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-stone-900">{exp.title}</span>
                          {exp.isRecurring && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 capitalize">
                              {exp.recurrenceFrequency || 'monthly'} template
                            </span>
                          )}
                        </div>
                        {exp.notes && <div className="text-[11px] text-stone-500">{exp.notes}</div>}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-numbers tabular-nums font-bold text-red-700">
                        -${exp.amount.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap space-x-1">
                        <button
                          onClick={() => openEditModal(exp)}
                          className="p-1.5 text-stone-600 hover:bg-stone-100 rounded-lg cursor-pointer"
                          title="Edit expense"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setExpenseToDelete(exp)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          title="Delete expense"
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
        )}
      </div>

      {/* Add / Edit Expense Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden my-6">
            <div className="bg-amber-950 text-white px-6 py-4 flex items-center justify-between border-b border-amber-900">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-amber-300" />
                <h3 className="font-serif-brand text-lg font-bold">
                  {editingExpense ? 'Edit Business Expense' : 'Record Business Expense'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-amber-200 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block text-stone-700 font-bold mb-1">Expense Description *</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Saturday Farmers Market Booth Fee"
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-medium"
                  >
                    {(Object.keys(CATEGORY_META) as ExpenseCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-stone-700 font-bold mb-1">Amount ($) *</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono-numbers font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-stone-700 font-bold mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-stone-700 font-bold mb-1">Notes / Vendor</label>
                <input
                  type="text"
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional receipt # or supplier name"
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                />
              </div>

              {/* Recurring Fixed Expense Controls */}
              <div className="p-3.5 bg-amber-50/60 border border-amber-200 rounded-xl space-y-3">
                <label className="flex items-center gap-2 font-bold text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    className="rounded text-amber-700 focus:ring-amber-500"
                  />
                  <span>Recurring Fixed Expense Template</span>
                </label>

                {isRecurring && (
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-stone-600 font-semibold mb-1">Frequency</label>
                        <select
                          value={recurrenceFrequency}
                          onChange={(e) => {
                            const freq = e.target.value as 'weekly' | 'monthly';
                            setRecurrenceFrequency(freq);
                            setNextDueDate(computeDefaultNextDue(date, freq));
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg"
                        >
                          <option value="monthly">Monthly</option>
                          <option value="weekly">Weekly</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-stone-600 font-semibold mb-1">Next Due Date</label>
                        <input
                          type="date"
                          value={nextDueDate}
                          onChange={(e) => setNextDueDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-stone-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoPost}
                        onChange={(e) => setAutoPost(e.target.checked)}
                        className="rounded text-amber-700 focus:ring-amber-500"
                      />
                      <span>Auto-post to expense ledger on due date</span>
                    </label>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-gradient-to-r from-red-600 to-amber-600 text-white font-bold rounded-xl shadow-sm cursor-pointer"
                >
                  {editingExpense ? 'Save Changes' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmationModal
        isOpen={!!expenseToDelete}
        title="Delete Expense"
        message="Are you sure you want to permanently remove this expense from your business ledger?"
        confirmText="Yes, Delete Expense"
        cancelText="Cancel"
        isDestructive={true}
        itemDetails={
          expenseToDelete
            ? [
                { label: 'Description', value: expenseToDelete.title },
                { label: 'Date', value: expenseToDelete.date },
                { label: 'Amount', value: `$${expenseToDelete.amount.toFixed(2)}` },
              ]
            : undefined
        }
        onConfirm={() => {
          if (expenseToDelete) {
            deleteExpense(expenseToDelete.id);
            setExpenseToDelete(null);
          }
        }}
        onCancel={() => setExpenseToDelete(null)}
      />

      {postToast && (
        <div className="fixed bottom-5 right-5 z-50 bg-stone-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-stone-700 text-xs font-semibold">
          {postToast}
        </div>
      )}
    </div>
  );
};

