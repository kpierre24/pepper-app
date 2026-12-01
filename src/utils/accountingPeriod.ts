import { Expense, MonthlyClose, Order } from '../types';

export function getCurrentMonthKey(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function isValidMonthKey(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(val);
}

export function getNextMonthKey(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return getCurrentMonthKey();
  const [yStr, mStr] = monthKey.split('-');
  let year = parseInt(yStr, 10);
  let month = parseInt(mStr, 10) + 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function getPrevMonthKey(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return getCurrentMonthKey();
  const [yStr, mStr] = monthKey.split('-');
  let year = parseInt(yStr, 10);
  let month = parseInt(mStr, 10) - 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Date.UTC(parseInt(yStr, 10), parseInt(mStr, 10) - 1, 15));
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function formatMonthShort(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Date.UTC(parseInt(yStr, 10), parseInt(mStr, 10) - 1, 15));
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function extractMonthKeyFromDateString(dateStr?: string): string | null {
  if (!dateStr) return null;
  const direct = dateStr.match(/^(\d{4}-\d{2})/);
  if (direct && isValidMonthKey(direct[1])) return direct[1];
  const parsed = new Date(dateStr);
  if (!Number.isNaN(parsed.getTime())) {
    return getCurrentMonthKey(parsed);
  }
  return null;
}

export function getOrderAccountingMonth(order: Order): string {
  if (isValidMonthKey(order.accountingMonth)) {
    return order.accountingMonth;
  }
  if (order.status === 'fulfilled' && order.fulfilledAt) {
    const fm = extractMonthKeyFromDateString(order.fulfilledAt);
    if (fm) return fm;
  }
  const cm = extractMonthKeyFromDateString(order.createdAt);
  return cm || getCurrentMonthKey();
}

export function getExpenseAccountingMonth(expense: Expense): string {
  if (isValidMonthKey(expense.accountingMonth)) {
    return expense.accountingMonth;
  }
  const dm = extractMonthKeyFromDateString(expense.date);
  if (dm) return dm;
  const cm = extractMonthKeyFromDateString(expense.createdAt);
  return cm || getCurrentMonthKey();
}

export function getDefaultDateForActiveMonth(activeMonth: string): string {
  const today = new Date();
  const todayMonth = getCurrentMonthKey(today);
  const todayIso = `${todayMonth}-${String(today.getDate()).padStart(2, '0')}`;
  if (activeMonth === todayMonth) return todayIso;
  if (activeMonth > todayMonth) return `${activeMonth}-01`;
  return todayIso;
}

export function doesOrderBelongToPeriod(
  order: Order,
  period: string,
  activeMonth: string,
  monthlyCloses: MonthlyClose[]
): boolean {
  if (period === 'all') return true;

  const matchedClose = monthlyCloses.find((mc) => mc.month === period);
  if (matchedClose) {
    if (order.closedInMonthId === matchedClose.id) return true;
    // Unclosed or fulfilled orders assigned to that closed month
    if (!order.closedInMonthId && getOrderAccountingMonth(order) === period) {
      return order.status === 'fulfilled' || order.status === 'cancelled';
    }
    return false;
  }

  // Viewing the open activeMonth (or another open month)
  if (order.closedInMonthId) {
    // Locked into an already closed month
    return false;
  }

  if (period === activeMonth && monthlyCloses.length === 0) {
    // Before the user performs their very first close-off, include all unclosed orders
    // up through activeMonth so initial workspace & ongoing orders appear seamlessly.
    return getOrderAccountingMonth(order) <= activeMonth;
  }

  return getOrderAccountingMonth(order) === period;
}

export function doesExpenseBelongToPeriod(
  expense: Expense,
  period: string,
  activeMonth: string,
  monthlyCloses: MonthlyClose[]
): boolean {
  if (period === 'all') return true;

  const matchedClose = monthlyCloses.find((mc) => mc.month === period);
  if (matchedClose) {
    if (expense.closedInMonthId === matchedClose.id) return true;
    return !expense.closedInMonthId && getExpenseAccountingMonth(expense) === period;
  }

  if (expense.closedInMonthId) {
    return false;
  }

  if (period === activeMonth && monthlyCloses.length === 0) {
    return getExpenseAccountingMonth(expense) <= activeMonth;
  }

  return getExpenseAccountingMonth(expense) === period;
}
