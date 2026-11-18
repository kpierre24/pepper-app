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
} from 'lucide-react';
import { ConfirmationModal } from './ConfirmationModal';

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

export const ExpensesView: React.FC = () => {
  const { expenses, totalStats, addExpense, updateExpense, deleteExpense } = useApp();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('ingredients_bulk');
  const [amount, setAmount] = useState<number>(0);
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');

  const openNewModal = () => {
    setEditingExpense(null);
    setTitle('');
    setCategory('ingredients_bulk');
    setAmount(0);
    setDate(new Date().toISOString().split('T')[0]);
    setNotes('');
    setIsModalOpen(true);
  };

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setTitle(exp.title);
    setCategory(exp.category);
    setAmount(exp.amount);
    setDate(exp.date);
    setNotes(exp.notes || '');
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || amount < 0) return;

    if (editingExpense) {
      updateExpense(editingExpense.id, {
        title: title.trim(),
        category,
        amount: Number(amount.toFixed(2)),
        date,
        notes: notes.trim() || undefined,
      });
    } else {
      addExpense({
        title: title.trim(),
        category,
        amount: Number(amount.toFixed(2)),
        date,
        notes: notes.trim() || undefined,
      });
    }
    setIsModalOpen(false);
  };

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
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
  }, [expenses, categoryFilter, searchQuery]);

  const categoryTotals = useMemo(() => {
    const totals = new Map<ExpenseCategory, number>();
    expenses.forEach((e) => {
      totals.set(e.category, (totals.get(e.category) || 0) + e.amount);
    });
    return Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  }, [expenses]);

  const netPositive = totalStats.netProfit >= 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-amber-100 text-amber-800 rounded-lg">
              <Receipt className="w-5 h-5" />
            </span>
            <h2 className="font-serif-brand text-2xl font-bold text-stone-900">
              Business Expenses &amp; True Net Profit
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-stone-500 mt-1">
            Track market booth fees, bulk produce runs, bottle freight, and kitchen overhead alongside realized sales profit.
          </p>
        </div>

        <button
          onClick={openNewModal}
          className="flex items-center gap-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-semibold text-sm px-4 py-2.5 rounded-xl shadow-md border border-red-400/40 cursor-pointer self-start sm:self-auto transition transform active:scale-95"
        >
          <Plus className="w-4 h-4" />
          <span>Record Expense</span>
        </button>
      </div>

      {/* Profit Comparison Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-5 border border-stone-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
            <span>Fulfilled Revenue</span>
            <DollarSign className="w-4 h-4 text-stone-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono-numbers text-stone-900">
            ${totalStats.totalRevenueFulfilled.toFixed(2)}
          </div>
          <div className="text-xs text-stone-500 mt-1">Delivered orders</div>
        </div>

        <div className="bg-white rounded-xl p-5 border border-stone-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
            <span>Gross Profit (Sales)</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono-numbers text-emerald-700">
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
          <div className="text-2xl font-extrabold font-mono-numbers text-red-700">
            -${totalStats.totalExpenses.toFixed(2)}
          </div>
          <div className="text-xs text-stone-500 mt-1">{expenses.length} recorded expenses</div>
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
          <div className="text-2xl sm:text-3xl font-extrabold font-mono-numbers">
            {netPositive ? '+' : '-'}${Math.abs(totalStats.netProfit).toFixed(2)}
          </div>
          <div className="text-xs opacity-80 mt-1 font-mono-numbers">
            {totalStats.netMarginPercent.toFixed(1)}% net margin (Gross - Overhead)
          </div>
        </div>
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
                    <span className="font-mono-numbers font-bold text-stone-900">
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
              All ({expenses.length})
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
                        <div className="font-bold text-stone-900">{exp.title}</div>
                        {exp.notes && <div className="text-[11px] text-stone-500">{exp.notes}</div>}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-numbers font-bold text-red-700">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden">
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
    </div>
  );
};
