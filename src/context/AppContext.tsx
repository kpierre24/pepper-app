import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useMemo,
  useRef,
  ReactNode,
} from 'react';
import {
  Product,
  CostBreakdown,
  Customer,
  Order,
  OrderItem,
  OrderStatus,
  CollationSummaryItem,
  ActiveTab,
  ProductionBatch,
  Expense,
  SupplyItem,
  PlanningConfigId,
  MonthlyClose,
} from '../types';
import {
  getCurrentMonthKey,
  getNextMonthKey,
  formatMonthLabel,
  isValidMonthKey,
  getOrderAccountingMonth,
  getExpenseAccountingMonth,
  doesOrderBelongToPeriod,
  doesExpenseBelongToPeriod,
} from '../utils/accountingPeriod';
import {
  INITIAL_PRODUCTS,
  INITIAL_CUSTOMERS,
  INITIAL_ORDERS,
  OFFERING_200ML_PRODUCTS,
  OFFERING_500ML_PRODUCTS,
  OFFERING_500ML_SUPPLIES,
  INITIAL_SUPPLIES,
} from '../data/seedData';
import { getProductLabelMeta, LABEL_UNIT_COST } from '../data/labelAssets';
import confetti from 'canvas-confetti';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  where,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export interface LogBatchInput {
  productId: string;
  batchCode: string;
  quantityCooked: number;
  actualBatchCost: number;
  cookedDate: string;
  bestByDate: string;
  notes?: string;
  updateProductCost?: boolean;
  deductPackaging?: boolean;
}

export interface MonthlyClosePreview {
  closingMonth: string;
  closingLabel: string;
  nextMonth: string;
  nextLabel: string;
  alreadyClosed: boolean;
  fulfilledOrders: Order[];
  cancelledOrders: Order[];
  carryOverOrders: Order[];
  closingExpenses: Expense[];
  bottlesSold: number;
  grossRevenue: number;
  productionCost: number;
  grossProfit: number;
  totalExpenses: number;
  netProfit: number;
  profitMarginPercent: number;
  netMarginPercent: number;
  unpaidFulfilledValue: number;
  carriedOverValue: number;
}

interface AppContextType {
  products: Product[];
  customers: Customer[];
  orders: Order[];
  batches: ProductionBatch[];
  expenses: Expense[];
  supplies: SupplyItem[];
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;

  // Cloud Sync & Auth
  user: User | null;
  authLoading: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  uploadLocalToCloud: () => Promise<void>;

  // Synced Planning Configs (Income Forecast & 3-Yr Cash Flow)
  cloudPlanningConfigs: Partial<Record<PlanningConfigId, Record<string, unknown>>>;
  savePlanningConfig: (
    planId: PlanningConfigId,
    scenario: string,
    payload: Record<string, unknown>
  ) => void;

  // Product CRUD
  addProduct: (product: Omit<Product, 'id'>) => Product;
  updateProduct: (id: string, updates: Partial<Product>) => void;
  batchUpdateProductCosts: (
    updates: Array<{ id: string; costBreakdown: CostBreakdown; productionCost: number }>
  ) => void;
  deleteProduct: (id: string) => void;
  adjustStock: (id: string, delta: number) => void;

  // Packaging & Raw Supply CRUD
  addSupply: (supply: Omit<SupplyItem, 'id'>) => SupplyItem;
  updateSupply: (id: string, updates: Partial<SupplyItem>) => void;
  deleteSupply: (id: string) => void;
  adjustSupplyStock: (id: string, delta: number) => void;

  // Batch Production CRUD
  logBatch: (input: LogBatchInput) => ProductionBatch | null;
  deleteBatch: (id: string) => void;

  // Customer CRUD
  addCustomer: (customer: Omit<Customer, 'id' | 'createdAt'>) => Customer;
  updateCustomer: (id: string, updates: Partial<Customer>) => void;
  deleteCustomer: (id: string) => void;

  // Order CRUD
  addOrder: (order: Omit<Order, 'id' | 'orderNumber' | 'createdAt'>) => Order;
  updateOrder: (id: string, updates: Partial<Order>) => void;
  deleteOrder: (id: string) => void;
  updateOrderStatus: (id: string, status: OrderStatus) => void;
  batchUpdateOrderStatus: (orderIds: string[], status: OrderStatus) => void;
  fulfillOrder: (id: string) => void;
  markOrderPaid: (id: string) => void;
  attachOrderBatchCode: (id: string, batchCode: string) => void;

  // Expense CRUD
  addExpense: (expense: Omit<Expense, 'id' | 'createdAt'>) => Expense;
  updateExpense: (id: string, updates: Partial<Expense>) => void;
  deleteExpense: (id: string) => void;
  postDueRecurringExpenses: (forceIds?: string[]) => number;

  // Collation & Analytics (scoped to selectedPeriod for monthly evaluation)
  pendingCollation: CollationSummaryItem[];
  monthlyCloses: MonthlyClose[];
  activeMonth: string;
  selectedPeriod: string;
  setSelectedPeriod: (period: string) => void;
  periodOrders: Order[];
  periodExpenses: Expense[];
  isMonthlyCloseModalOpen: boolean;
  setIsMonthlyCloseModalOpen: (open: boolean) => void;
  getMonthClosePreview: (closingMonth?: string, nextMonth?: string) => MonthlyClosePreview;
  closeMonth: (options?: { targetMonth?: string; nextMonth?: string; notes?: string }) => MonthlyClose | null;
  reopenLastClosedMonth: () => MonthlyClose | null;
  totalStats: {
    totalRevenueFulfilled: number;
    totalCostFulfilled: number;
    totalProfitFulfilled: number;
    profitMarginFulfilled: number;
    totalExpenses: number;
    netProfit: number;
    netMarginPercent: number;
    pendingOrdersCount: number;
    pendingRevenue: number;
    pendingCost: number;
    pendingExpectedProfit: number;
    pendingBottlesCount: number;
    totalOrdersCount: number;
    fulfilledOrdersCount: number;
    inventoryTotalValue: number;
    inventoryTotalBottles: number;
  };

  // UI Modals helper
  isNewOrderModalOpen: boolean;
  setIsNewOrderModalOpen: (open: boolean) => void;
  preselectedCustomerId: string | null;
  setPreselectedCustomerId: (id: string | null) => void;
  preselectedProductId: string | null;
  setPreselectedProductId: (id: string | null) => void;
  openNewOrderForCustomer: (customerId: string) => void;
  openNewOrderForProduct: (productId: string) => void;
  scannedStockProductId: string | null;
  setScannedStockProductId: (id: string | null) => void;
  isNewProductModalOpen: boolean;
  setIsNewProductModalOpen: (open: boolean) => void;
  isNewCustomerModalOpen: boolean;
  setIsNewCustomerModalOpen: (open: boolean) => void;
  logBatchModalState: { isOpen: boolean; productId?: string; suggestedQty?: number };
  openLogBatchModal: (productId?: string, suggestedQty?: number) => void;
  closeLogBatchModal: () => void;
  viewingInvoiceOrder: Order | null;
  setViewingInvoiceOrder: (order: Order | null) => void;
  editingProduct: Product | null;
  setEditingProduct: (prod: Product | null) => void;
  editingOrder: Order | null;
  setEditingOrder: (ord: Order | null) => void;

  // Backup & Restore
  resetToDefaultData: () => void;
  exportDataJSON: () => void;
  importDataJSON: (jsonString: string) => boolean;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEYS = {
  PRODUCTS: 'reneas_artisanal_products_v2',
  CUSTOMERS: 'reneas_artisanal_customers_v2',
  ORDERS: 'reneas_artisanal_orders_v2',
  BATCHES: 'reneas_artisanal_batches_v2',
  EXPENSES: 'reneas_artisanal_expenses_v2',
  SUPPLIES: 'reneas_artisanal_supplies_v1',
  MONTHLY_CLOSES: 'reneas_artisanal_monthly_closes_v1',
  ACTIVE_MONTH: 'reneas_artisanal_active_month_v1',
};

const safeId = (raw: string, prefix: string): string => {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `${prefix}-${Date.now()}`;
};

const trunc = (val: string | undefined, maxLen: number): string => {
  if (!val) return '';
  return val.slice(0, maxLen);
};

const isOfflineOrUnavailableError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code || '';
  const message = (err as { message?: string }).message || String(err);
  const lower = message.toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    lower.includes('client is offline') ||
    lower.includes('offline') ||
    lower.includes('unavailable') ||
    lower.includes('could not reach cloud firestore')
  );
};

export function expandOrderItemBottles(
  item: OrderItem
): { productId: string; productName: string; quantity: number }[] {
  if (item.isBundle && item.bundleComponents && item.bundleComponents.length > 0) {
    return item.bundleComponents.map((bc) => ({
      productId: bc.productId,
      productName: bc.productName,
      quantity: item.quantity * bc.quantityPerBundle,
    }));
  }
  return [
    {
      productId: item.productId,
      productName: item.productName,
      quantity: item.quantity,
    },
  ];
}

export function getOrderBottleCount(order: Pick<Order, 'items'>): number {
  return order.items.reduce((sum, item) => {
    const expanded = expandOrderItemBottles(item);
    return sum + expanded.reduce((s, e) => s + e.quantity, 0);
  }, 0);
}

const serializeProductForFirestore = (p: Product, uid: string, isNew: boolean) => ({
  ownerId: uid,
  id: safeId(p.id, 'prod'),
  name: trunc(p.name, 120) || 'Artisanal Sauce',
  sku: trunc(p.sku, 40) || 'RA-SKU',
  subtitle: trunc(p.subtitle, 120),
  flavorProfile: trunc(p.flavorProfile, 120),
  description: trunc(p.description, 600),
  heatLevel: Math.min(5, Math.max(1, Number(p.heatLevel) || 3)),
  bottleSize: trunc(p.bottleSize, 40) || '125 ml (4.2 fl oz)',
  costBreakdown: {
    peppers: Math.max(0, Number(p.costBreakdown.peppers) || 0),
    bottleAndCap: Math.max(0, Number(p.costBreakdown.bottleAndCap) || 0),
    label: Math.max(0, Number(p.costBreakdown.label) || 0),
    vinegarAndSpices: Math.max(0, Number(p.costBreakdown.vinegarAndSpices) || 0),
    laborAndOverhead: Math.max(0, Number(p.costBreakdown.laborAndOverhead) || 0),
  },
  productionCost: Math.max(0, Number(p.productionCost) || 0),
  retailPrice: Math.max(0, Number(p.retailPrice) || 0),
  wholesalePrice: Math.max(0, Number(p.wholesalePrice) || 0),
  inventoryCount: Math.max(0, Number(p.inventoryCount) || 0),
  minStockAlert: Math.max(0, Number(p.minStockAlert) || 0),
  status: p.status,
  category: p.category,
  image: trunc(p.image, 500),
  origin: trunc(p.origin, 120),
  ...(isNew ? { createdAt: serverTimestamp() } : {}),
  updatedAt: serverTimestamp(),
});

const serializeCustomerForFirestore = (c: Customer, uid: string, isNew: boolean) => ({
  ownerId: uid,
  id: safeId(c.id, 'cust'),
  name: trunc(c.name, 140) || 'Customer',
  email: trunc(c.email, 200),
  phone: trunc(c.phone, 40),
  address: trunc(c.address, 250),
  city: trunc(c.city, 100),
  type: c.type,
  notes: trunc(c.notes, 500),
  createdDate: trunc(c.createdAt, 40),
  ...(isNew ? { createdAt: serverTimestamp() } : {}),
  updatedAt: serverTimestamp(),
});

const finiteNum = (val: unknown, fallback = 0): number => {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

const VALID_DELIVERY_METHODS = new Set(['pickup', 'local_delivery', 'shipping', 'market_pickup']);
const VALID_ORDER_STATUSES = new Set(['pending', 'in_production', 'ready', 'fulfilled', 'cancelled']);
const VALID_PAYMENT_STATUSES = new Set(['paid', 'pending', 'cod']);

const serializeOrderItemForFirestore = (item: OrderItem) => {
  const base: Record<string, unknown> = {
    productId: trunc(item.productId, 128) || 'prod-custom',
    productName: trunc(item.productName, 140) || 'Sauce',
    bottleSize: trunc(item.bottleSize, 40) || '125 ml (4.2 fl oz)',
    heatLevel: Math.min(5, Math.max(1, finiteNum(item.heatLevel, 3))),
    quantity: Math.min(10000, Math.max(1, finiteNum(item.quantity, 1))),
    unitPrice: Math.max(0, finiteNum(item.unitPrice, 0)),
    unitProductionCost: Math.max(0, finiteNum(item.unitProductionCost, 0)),
    subtotal: Math.max(0, finiteNum(item.subtotal, 0)),
    subtotalCost: Math.max(0, finiteNum(item.subtotalCost, 0)),
    subtotalProfit: finiteNum(item.subtotalProfit, 0),
  };
  if (item.batchCode && item.batchCode.trim()) {
    base.batchCode = trunc(item.batchCode.trim(), 60);
  }
  if (item.isBundle) {
    base.isBundle = true;
  }
  if (item.bundleComponents && item.bundleComponents.length > 0) {
    base.bundleComponents = item.bundleComponents.slice(0, 10).map((bc) => ({
      productId: trunc(bc.productId, 128) || 'prod-custom',
      productName: trunc(bc.productName, 120) || 'Sauce',
      quantityPerBundle: Math.max(1, finiteNum(bc.quantityPerBundle, 1)),
      ...(bc.batchCode && bc.batchCode.trim()
        ? { batchCode: trunc(bc.batchCode.trim(), 60) }
        : {}),
    }));
  }
  return base;
};

const serializeOrderForFirestore = (o: Order, uid: string, isNew: boolean) => {
  const safeItems = Array.isArray(o.items) && o.items.length > 0
    ? o.items.slice(0, 50).map(serializeOrderItemForFirestore)
    : [
        {
          productId: 'prod-custom',
          productName: 'Artisanal Sauce',
          bottleSize: '125 ml (4.2 fl oz)',
          heatLevel: 3,
          quantity: 1,
          unitPrice: Math.max(0, finiteNum(o.total, 0)),
          unitProductionCost: Math.max(0, finiteNum(o.totalProductionCost, 0)),
          subtotal: Math.max(0, finiteNum(o.total, 0)),
          subtotalCost: Math.max(0, finiteNum(o.totalProductionCost, 0)),
          subtotalProfit: finiteNum(o.totalGrossProfit, 0),
        },
      ];

  return {
    ownerId: uid,
    id: safeId(o.id, 'ord'),
    orderNumber: trunc(o.orderNumber, 40) || `RA-${Date.now()}`,
    customerId: trunc(o.customerId, 128) || 'cust-walkin',
    customerName: trunc(o.customerName, 140) || 'Customer',
    customerPhone: trunc(o.customerPhone, 40),
    customerEmail: trunc(o.customerEmail, 200),
    deliveryAddress: trunc(o.deliveryAddress, 300),
    deliveryMethod: VALID_DELIVERY_METHODS.has(o.deliveryMethod)
      ? o.deliveryMethod
      : 'local_delivery',
    items: safeItems,
    subtotal: Math.max(0, finiteNum(o.subtotal, 0)),
    discount: Math.max(0, finiteNum(o.discount, 0)),
    deliveryFee: Math.max(0, finiteNum(o.deliveryFee, 0)),
    tax: Math.max(0, finiteNum(o.tax, 0)),
    total: Math.max(0, finiteNum(o.total, 0)),
    totalProductionCost: Math.max(0, finiteNum(o.totalProductionCost, 0)),
    totalGrossProfit: finiteNum(o.totalGrossProfit, 0),
    profitMarginPercent: finiteNum(o.profitMarginPercent, 0),
    status: VALID_ORDER_STATUSES.has(o.status) ? o.status : 'pending',
    paymentStatus: VALID_PAYMENT_STATUSES.has(o.paymentStatus) ? o.paymentStatus : 'pending',
    inventoryDeducted: Boolean(o.inventoryDeducted),
    notes: trunc(o.notes, 600),
    dueDate: trunc(o.dueDate, 40),
    fulfilledAt: trunc(o.fulfilledAt, 60),
    batchCode: trunc(o.batchCode, 60),
    paidAt: trunc(o.paidAt, 60),
    tags: Array.isArray(o.tags)
      ? Array.from(
          new Set(o.tags.map((t) => trunc(String(t).trim(), 30)).filter(Boolean))
        ).slice(0, 15)
      : [],
    accountingMonth: trunc(o.accountingMonth, 20),
    carriedOverFrom: trunc(o.carriedOverFrom, 20),
    closedInMonthId: trunc(o.closedInMonthId, 128),
    ...(isNew ? { createdAtIso: trunc(o.createdAt, 60), createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  };
};

const serializeBatchForFirestore = (b: ProductionBatch, uid: string, isNew: boolean) => ({
  ownerId: uid,
  id: safeId(b.id, 'batch'),
  productId: trunc(b.productId, 128),
  productName: trunc(b.productName, 120),
  batchCode: trunc(b.batchCode, 40),
  quantityCooked: Math.max(1, Number(b.quantityCooked) || 1),
  actualBatchCost: Math.max(0, Number(b.actualBatchCost) || 0),
  unitCost: Math.max(0, Number(b.unitCost) || 0),
  cookedDate: trunc(b.cookedDate, 40),
  bestByDate: trunc(b.bestByDate, 40),
  notes: trunc(b.notes, 500),
  ...(isNew ? { createdAt: serverTimestamp() } : {}),
  updatedAt: serverTimestamp(),
});

const serializeExpenseForFirestore = (e: Expense, uid: string, isNew: boolean) => ({
  ownerId: uid,
  id: safeId(e.id, 'exp'),
  title: trunc(e.title, 140) || 'Expense',
  category: e.category,
  amount: Math.max(0, Number(e.amount) || 0),
  date: trunc(e.date, 40),
  notes: trunc(e.notes, 500),
  isRecurring: Boolean(e.isRecurring),
  ...(e.recurrenceFrequency ? { recurrenceFrequency: e.recurrenceFrequency } : {}),
  ...(e.nextDueDate ? { nextDueDate: trunc(e.nextDueDate, 40) } : {}),
  autoPost: Boolean(e.autoPost),
  accountingMonth: trunc(e.accountingMonth, 20),
  closedInMonthId: trunc(e.closedInMonthId, 128),
  ...(isNew ? { createdAt: serverTimestamp() } : {}),
  updatedAt: serverTimestamp(),
});

const serializeMonthlyCloseForFirestore = (mc: MonthlyClose, uid: string, isNew: boolean) => ({
  ownerId: uid,
  id: safeId(mc.id, 'close'),
  month: trunc(mc.month, 20),
  label: trunc(mc.label, 60) || mc.month,
  nextMonth: trunc(mc.nextMonth, 20),
  closedAt: trunc(mc.closedAt, 60) || new Date().toISOString(),
  fulfilledOrdersCount: Math.max(0, Number(mc.fulfilledOrdersCount) || 0),
  cancelledOrdersCount: Math.max(0, Number(mc.cancelledOrdersCount) || 0),
  carriedOverOrdersCount: Math.max(0, Number(mc.carriedOverOrdersCount) || 0),
  carriedOverOrderIds: Array.isArray(mc.carriedOverOrderIds)
    ? mc.carriedOverOrderIds.map((x) => trunc(String(x), 128)).filter(Boolean).slice(0, 500)
    : [],
  carriedOverOrderNumbers: Array.isArray(mc.carriedOverOrderNumbers)
    ? mc.carriedOverOrderNumbers.map((x) => trunc(String(x), 40)).filter(Boolean).slice(0, 500)
    : [],
  carriedOverValue: Math.max(0, Number(mc.carriedOverValue) || 0),
  bottlesSold: Math.max(0, Number(mc.bottlesSold) || 0),
  grossRevenue: Math.max(0, Number(mc.grossRevenue) || 0),
  productionCost: Math.max(0, Number(mc.productionCost) || 0),
  grossProfit: Number(mc.grossProfit) || 0,
  totalExpenses: Math.max(0, Number(mc.totalExpenses) || 0),
  netProfit: Number(mc.netProfit) || 0,
  profitMarginPercent: Number(mc.profitMarginPercent) || 0,
  netMarginPercent: Number(mc.netMarginPercent) || 0,
  unpaidFulfilledValue: Math.max(0, Number(mc.unpaidFulfilledValue) || 0),
  expensesCount: Math.max(0, Number(mc.expensesCount) || 0),
  notes: trunc(mc.notes, 600),
  ...(isNew ? { createdAt: serverTimestamp() } : {}),
  updatedAt: serverTimestamp(),
});

const serializeSupplyForFirestore = (s: SupplyItem, uid: string, isNew: boolean) => ({
  ownerId: uid,
  id: safeId(s.id, 'sup'),
  name: trunc(s.name, 120) || 'Supply Item',
  category: s.category,
  bottleSizeTag: trunc(s.bottleSizeTag, 40),
  stockCount: Math.max(0, Number(s.stockCount) || 0),
  minStockAlert: Math.max(0, Number(s.minStockAlert) || 0),
  unit: trunc(s.unit, 30) || 'pcs',
  unitCost: Math.max(0, Number(s.unitCost) || 0),
  supplier: trunc(s.supplier, 120),
  notes: trunc(s.notes, 400),
  ...(isNew ? { createdAt: serverTimestamp() } : {}),
  updatedAt: serverTimestamp(),
});

function sanitizeFirestoreValue(val: unknown): unknown {
  if (val === undefined) return null;
  if (val === null || typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map(sanitizeFirestoreValue);
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(val as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = sanitizeFirestoreValue(v);
      }
    });
    return out;
  }
  return String(val);
}

function advanceDateIso(dateStr: string, freq: 'weekly' | 'monthly'): string {
  const base = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(base.getTime())) {
    const now = new Date();
    now.setMonth(now.getMonth() + 1);
    return now.toISOString().split('T')[0];
  }
  if (freq === 'weekly') {
    base.setUTCDate(base.getUTCDate() + 7);
  } else {
    base.setUTCMonth(base.getUTCMonth() + 1);
  }
  return base.toISOString().split('T')[0];
}

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
      if (!saved) return INITIAL_PRODUCTS;
      let parsed: Product[] = JSON.parse(saved);
      const has200ml = parsed.some(
        (p) => p.bottleSize?.includes('200 ml') || p.bottleSize?.includes('250 ml')
      );
      const migratedFlag = localStorage.getItem('reneas_artisanal_250ml_migrated_v1');
      if (!has200ml && !migratedFlag) {
        localStorage.setItem('reneas_artisanal_250ml_migrated_v1', '1');
        const existingIds = new Set(parsed.map((p) => p.id));
        const additions = OFFERING_200ML_PRODUCTS.filter((p) => !existingIds.has(p.id));
        parsed = [...parsed, ...additions];
      }
      const labelMigratedFlag = localStorage.getItem('reneas_artisanal_label_2usd_v1');
      if (!labelMigratedFlag) {
        localStorage.setItem('reneas_artisanal_label_2usd_v1', '1');
        parsed = parsed.map((p) => {
          const meta = getProductLabelMeta(p.name, p.image);
          const nextImage = meta.flavorKey !== 'custom' ? meta.labelImage : p.image;
          const oldLabel = Number(p.costBreakdown?.label ?? 0);
          const isLegacyDefaultLabel = Math.abs(oldLabel - 0.9) < 0.01 || Math.abs(oldLabel - 1.1) < 0.01;
          if (!isLegacyDefaultLabel && p.image === nextImage) return p;
          const nextCb = isLegacyDefaultLabel
            ? { ...p.costBreakdown, label: LABEL_UNIT_COST }
            : p.costBreakdown;
          const nextCost = Number(
            (
              nextCb.peppers +
              nextCb.bottleAndCap +
              nextCb.label +
              nextCb.vinegarAndSpices +
              nextCb.laborAndOverhead
            ).toFixed(2)
          );
          return {
            ...p,
            image: nextImage,
            costBreakdown: nextCb,
            productionCost: isLegacyDefaultLabel ? nextCost : p.productionCost,
          };
        });
      }
      const has500ml = parsed.some((p) => p.bottleSize?.includes('500 ml'));
      const migrated500Flag = localStorage.getItem('reneas_artisanal_500ml_migrated_v1');
      if (!has500ml && !migrated500Flag) {
        localStorage.setItem('reneas_artisanal_500ml_migrated_v1', '1');
        const existingIds = new Set(parsed.map((p) => p.id));
        const additions500 = OFFERING_500ML_PRODUCTS.filter((p) => !existingIds.has(p.id));
        parsed = [...parsed, ...additions500];
      }
      const pricing3SizeFlag = localStorage.getItem('reneas_artisanal_3size_pricing_v1');
      if (!pricing3SizeFlag) {
        localStorage.setItem('reneas_artisanal_3size_pricing_v1', '1');
        const core125Ids = new Set(['prod-gf-125', 'prod-pb-125', 'prod-cb-125']);
        const core200Ids = new Set([
          'prod-gf-200',
          'prod-pb-200',
          'prod-cb-200',
          'prod-gf-250',
          'prod-pb-250',
          'prod-cb-250',
        ]);
        parsed = parsed.map((p) => {
          if (
            core125Ids.has(p.id) ||
            (p.bottleSize?.includes('125 ml') && Number(p.retailPrice) === 25)
          ) {
            return {
              ...p,
              retailPrice: 15.0,
              wholesalePrice:
                Number(p.wholesalePrice) >= 15 || Number(p.wholesalePrice) === 16
                  ? 11.5
                  : p.wholesalePrice,
            };
          }
          if (
            core200Ids.has(p.id) ||
            ((p.bottleSize?.includes('200 ml') || p.bottleSize?.includes('250 ml')) &&
              Number(p.retailPrice) === 42)
          ) {
            return {
              ...p,
              retailPrice: 25.0,
              wholesalePrice:
                Number(p.wholesalePrice) >= 25 || Number(p.wholesalePrice) === 28
                  ? 18.0
                  : p.wholesalePrice,
            };
          }
          return p;
        });
      }
      const migrated200Flag = localStorage.getItem('reneas_artisanal_200ml_migrated_v1');
      if (!migrated200Flag) {
        localStorage.setItem('reneas_artisanal_200ml_migrated_v1', '1');
        const legacy250Ids = new Set(['prod-gf-250', 'prod-pb-250', 'prod-cb-250']);
        parsed = parsed.map((p) => {
          if (!legacy250Ids.has(p.id) && !p.bottleSize?.includes('250')) {
            return p;
          }
          return {
            ...p,
            bottleSize: '200 ml (6.8 fl oz)',
            sku: p.sku.replace(/-250\b/g, '-200'),
            description: p.description
              .replace(/250\s*ml\s*\(8\.45\s*fl\s*oz\)/gi, '200 ml (6.76 fl oz)')
              .replace(/250\s*ml\s*\(8\.4\s*fl\s*oz\)/gi, '200 ml (6.8 fl oz)')
              .replace(/250\s*ml/gi, '200 ml'),
          };
        });
      }
      return parsed;
    } catch (e) {
      console.error('Error loading products from localStorage', e);
      return INITIAL_PRODUCTS;
    }
  });

  const [customers, setCustomers] = useState<Customer[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.CUSTOMERS);
      return saved ? JSON.parse(saved) : INITIAL_CUSTOMERS;
    } catch (e) {
      console.error('Error loading customers from localStorage', e);
      return INITIAL_CUSTOMERS;
    }
  });

  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ORDERS);
      return saved ? JSON.parse(saved) : INITIAL_ORDERS;
    } catch (e) {
      console.error('Error loading orders from localStorage', e);
      return INITIAL_ORDERS;
    }
  });

  const [batches, setBatches] = useState<ProductionBatch[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.BATCHES);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      console.error('Error loading batches from localStorage', e);
      return [];
    }
  });

  const [expenses, setExpenses] = useState<Expense[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.EXPENSES);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      console.error('Error loading expenses from localStorage', e);
      return [];
    }
  });

  const [supplies, setSupplies] = useState<SupplyItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SUPPLIES);
      if (!saved) return INITIAL_SUPPLIES;
      let parsed: SupplyItem[] = JSON.parse(saved);
      const supLabelFlag = localStorage.getItem('reneas_artisanal_sup_label_2usd_v1');
      if (!supLabelFlag) {
        localStorage.setItem('reneas_artisanal_sup_label_2usd_v1', '1');
        parsed = parsed.map((s) => {
          if (
            s.category === 'labels' &&
            (Math.abs(s.unitCost - 0.9) < 0.01 || Math.abs(s.unitCost - 1.1) < 0.01)
          ) {
            return { ...s, unitCost: LABEL_UNIT_COST };
          }
          return s;
        });
      }
      const sup500Flag = localStorage.getItem('reneas_artisanal_sup_500ml_v1');
      if (!sup500Flag) {
        localStorage.setItem('reneas_artisanal_sup_500ml_v1', '1');
        const existingSupIds = new Set(parsed.map((s) => s.id));
        const supAdditions = OFFERING_500ML_SUPPLIES.filter((s) => !existingSupIds.has(s.id));
        parsed = [...parsed, ...supAdditions];
      }
      const sup200Flag = localStorage.getItem('reneas_artisanal_sup_200ml_v1');
      if (!sup200Flag) {
        localStorage.setItem('reneas_artisanal_sup_200ml_v1', '1');
        parsed = parsed.map((s) => {
          const has250 =
            s.bottleSizeTag?.includes('250') ||
            s.name?.includes('250') ||
            s.notes?.includes('250');
          if (!has250) return s;
          return {
            ...s,
            name: s.name.replace(/250\s*ml/gi, '200 ml'),
            bottleSizeTag: s.bottleSizeTag
              ? s.bottleSizeTag
                  .replace(/250\s*ml\s*\(8\.45?\s*fl\s*oz\)/gi, '200 ml (6.8 fl oz)')
                  .replace(/250\s*ml/gi, '200 ml')
                  .replace(/250ml/gi, '200ml')
              : s.bottleSizeTag,
            notes: s.notes
              ? s.notes
                  .replace(/250\s*ml\s*\(8\.45\s*fl\s*oz\)/gi, '200 ml (6.76 fl oz)')
                  .replace(/250\s*ml/gi, '200 ml')
              : s.notes,
          };
        });
      }
      return parsed;
    } catch (e) {
      console.error('Error loading supplies from localStorage', e);
      return INITIAL_SUPPLIES;
    }
  });

  const [cloudPlanningConfigs, setCloudPlanningConfigs] = useState<
    Partial<Record<PlanningConfigId, Record<string, unknown>>>
  >({});

  const [monthlyCloses, setMonthlyCloses] = useState<MonthlyClose[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.MONTHLY_CLOSES);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      console.error('Error loading monthly closes from localStorage', e);
      return [];
    }
  });

  const [activeMonth, setActiveMonthState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ACTIVE_MONTH);
      return isValidMonthKey(saved) ? saved : getCurrentMonthKey();
    } catch {
      return getCurrentMonthKey();
    }
  });

  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ACTIVE_MONTH);
      return isValidMonthKey(saved) ? saved : getCurrentMonthKey();
    } catch {
      return getCurrentMonthKey();
    }
  });

  const [isMonthlyCloseModalOpen, setIsMonthlyCloseModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  // Auth & Cloud Sync States
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Refs to keep latest local arrays available for initial cloud migration
  const latestDataRef = useRef({
    products,
    customers,
    orders,
    batches,
    expenses,
    supplies,
    monthlyCloses,
    activeMonth,
  });
  latestDataRef.current = {
    products,
    customers,
    orders,
    batches,
    expenses,
    supplies,
    monthlyCloses,
    activeMonth,
  };

  // Modal states
  const [isNewOrderModalOpen, setIsNewOrderModalOpen] = useState(false);
  const [preselectedCustomerId, setPreselectedCustomerId] = useState<string | null>(null);
  const [preselectedProductId, setPreselectedProductId] = useState<string | null>(null);
  const [scannedStockProductId, setScannedStockProductId] = useState<string | null>(null);
  const [isNewProductModalOpen, setIsNewProductModalOpen] = useState(false);
  const [isNewCustomerModalOpen, setIsNewCustomerModalOpen] = useState(false);
  const [logBatchModalState, setLogBatchModalState] = useState<{
    isOpen: boolean;
    productId?: string;
    suggestedQty?: number;
  }>({ isOpen: false });
  const [viewingInvoiceOrder, setViewingInvoiceOrder] = useState<Order | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);

  const openNewOrderForCustomer = (customerId: string) => {
    setEditingOrder(null);
    setPreselectedProductId(null);
    setPreselectedCustomerId(customerId);
    setIsNewOrderModalOpen(true);
  };

  const openNewOrderForProduct = (productId: string) => {
    setEditingOrder(null);
    setPreselectedCustomerId(null);
    setPreselectedProductId(productId);
    setIsNewOrderModalOpen(true);
  };

  // Handle QR code deep-link actions (?action=stock&productId=... or ?action=order&productId=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const productId = params.get('productId');
    if (!action || !productId) return;

    if (action === 'stock') {
      setActiveTab('products');
      setScannedStockProductId(productId);
    } else if (action === 'order') {
      setActiveTab('orders');
      setEditingOrder(null);
      setPreselectedCustomerId(null);
      setPreselectedProductId(productId);
      setIsNewOrderModalOpen(true);
    }

    // Clean query string after handling so refreshes stay clean
    const cleanUrl = `${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, document.title, cleanUrl);
  }, []);

  const openLogBatchModal = (productId?: string, suggestedQty?: number) => {
    setLogBatchModalState({ isOpen: true, productId, suggestedQty });
  };

  const closeLogBatchModal = () => {
    setLogBatchModalState({ isOpen: false });
  };

  // Persist to localStorage (serves as offline cache even when signed in)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(products));
    } catch (e) {
      console.error('Error saving products', e);
    }
  }, [products]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(customers));
    } catch (e) {
      console.error('Error saving customers', e);
    }
  }, [customers]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(orders));
    } catch (e) {
      console.error('Error saving orders', e);
    }
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.BATCHES, JSON.stringify(batches));
    } catch (e) {
      console.error('Error saving batches', e);
    }
  }, [batches]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(expenses));
    } catch (e) {
      console.error('Error saving expenses', e);
    }
  }, [expenses]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SUPPLIES, JSON.stringify(supplies));
    } catch (e) {
      console.error('Error saving supplies', e);
    }
  }, [supplies]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.MONTHLY_CLOSES, JSON.stringify(monthlyCloses));
    } catch (e) {
      console.error('Error saving monthly closes', e);
    }
  }, [monthlyCloses]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_MONTH, activeMonth);
    } catch (e) {
      console.error('Error saving active month', e);
    }
  }, [activeMonth]);

  // Helper to upload local workspace to user's Firestore account
  const pushWorkspaceToFirestore = async (
    uid: string,
    data: {
      products: Product[];
      customers: Customer[];
      orders: Order[];
      batches: ProductionBatch[];
      expenses: Expense[];
      supplies: SupplyItem[];
      monthlyCloses?: MonthlyClose[];
      activeMonth?: string;
    }
  ) => {
    const batch = writeBatch(db);

    data.products.forEach((p) => {
      const id = safeId(p.id, 'prod');
      batch.set(
        doc(db, 'users', uid, 'products', id),
        serializeProductForFirestore({ ...p, id }, uid, true)
      );
    });

    data.customers.forEach((c) => {
      const id = safeId(c.id, 'cust');
      batch.set(
        doc(db, 'users', uid, 'customers', id),
        serializeCustomerForFirestore({ ...c, id }, uid, true)
      );
    });

    data.orders.forEach((o) => {
      const id = safeId(o.id, 'ord');
      batch.set(
        doc(db, 'users', uid, 'orders', id),
        serializeOrderForFirestore({ ...o, id }, uid, true)
      );
    });

    data.batches.forEach((b) => {
      const id = safeId(b.id, 'batch');
      batch.set(
        doc(db, 'users', uid, 'batches', id),
        serializeBatchForFirestore({ ...b, id }, uid, true)
      );
    });

    data.expenses.forEach((e) => {
      const id = safeId(e.id, 'exp');
      batch.set(
        doc(db, 'users', uid, 'expenses', id),
        serializeExpenseForFirestore({ ...e, id }, uid, true)
      );
    });

    data.supplies.forEach((s) => {
      const id = safeId(s.id, 'sup');
      batch.set(
        doc(db, 'users', uid, 'supplies', id),
        serializeSupplyForFirestore({ ...s, id }, uid, true)
      );
    });

    (data.monthlyCloses || []).forEach((mc) => {
      const id = safeId(mc.id, 'close');
      batch.set(
        doc(db, 'users', uid, 'monthly_closes', id),
        serializeMonthlyCloseForFirestore({ ...mc, id }, uid, true)
      );
    });

    if (data.activeMonth && isValidMonthKey(data.activeMonth)) {
      batch.set(doc(db, 'users', uid, 'planning', 'monthly_ledger'), {
        ownerId: uid,
        id: 'monthly_ledger',
        scenario: 'active',
        payload: { activeMonth: data.activeMonth },
        updatedAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      const currentAuthUser = auth.currentUser;
      if (currentAuthUser && currentAuthUser.uid === uid) {
        await ensureUserProfileExists(currentAuthUser);
      } else {
        const userRef = doc(db, 'users', uid);
        const userSnap = await getDocFromServer(userRef).catch(() => getDoc(userRef));
        if (!userSnap.exists()) {
          await setDoc(userRef, {
            uid,
            email: trunc(currentAuthUser?.email || `${uid}@users.local`, 200),
            displayName: trunc(currentAuthUser?.displayName || 'Renee', 120),
            businessName: "Renee's Artisanal",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    } catch (error) {
      if (isOfflineOrUnavailableError(error)) {
        console.warn('Firestore offline during workspace upload — cached locally.');
        return;
      }
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  };

  // Firebase Auth & Real-Time Firestore Listeners
  useEffect(() => {
    let unsubs: (() => void)[] = [];

    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      // Clear any previous listeners
      unsubs.forEach((u) => u());
      unsubs = [];

      setUser(firebaseUser);
      setAuthLoading(false);

      if (!firebaseUser) {
        setSyncStatus('local');
        setSyncError(null);
        return;
      }

      if (!firebaseUser.emailVerified) {
        setSyncStatus('error');
        setSyncError('Google account email must be verified to sync.');
        return;
      }

      const uid = firebaseUser.uid;
      setSyncStatus('syncing');
      setSyncError(null);
      let needsBootstrapOnReconnect = false;
      let isBootstrapping = false;

      const bootstrapWorkspaceIfOnline = async () => {
        if (isBootstrapping) return;
        isBootstrapping = true;
        try {
        // Ensure owner user profile exists on the Firestore server (avoid stale cache false-positives)
        try {
          await ensureUserProfileExists(firebaseUser);
        } catch (error) {
          if (isOfflineOrUnavailableError(error)) {
            needsBootstrapOnReconnect = true;
            setSyncStatus('local');
            setSyncError('Offline — using cached data. Will sync when reconnected.');
            return;
          }
          handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
        }

        // Check if cloud catalog is empty; if so, migrate local workspace automatically
        const prodQuery = query(
          collection(db, 'users', uid, 'products'),
          where('ownerId', '==', uid)
        );
        let existingProdsSnap;
        try {
          existingProdsSnap = await getDocs(prodQuery);
        } catch (error) {
          if (isOfflineOrUnavailableError(error)) {
            needsBootstrapOnReconnect = true;
            setSyncStatus('local');
            setSyncError('Offline — using cached data. Will sync when reconnected.');
            return;
          }
          handleFirestoreError(error, OperationType.LIST, `users/${uid}/products`);
        }

        if (!existingProdsSnap) return;

        if (existingProdsSnap.empty) {
          await pushWorkspaceToFirestore(uid, latestDataRef.current);
        } else {
          const cloudFlagKey = `reneas_artisanal_250ml_cloud_${uid}`;
          const hasCloud200Or250ml = existingProdsSnap.docs.some((d) => {
            const bs = String(d.data().bottleSize || '');
            return bs.includes('200 ml') || bs.includes('250 ml');
          });
          if (!hasCloud200Or250ml && !localStorage.getItem(cloudFlagKey)) {
            const batch200 = writeBatch(db);
            const existingIds = new Set(existingProdsSnap.docs.map((d) => d.id));
            OFFERING_200ML_PRODUCTS.forEach((p) => {
              const id = safeId(p.id, 'prod');
              if (!existingIds.has(id)) {
                batch200.set(
                  doc(db, 'users', uid, 'products', id),
                  serializeProductForFirestore({ ...p, id }, uid, true)
                );
              }
            });
            try {
              await batch200.commit();
              localStorage.setItem(cloudFlagKey, '1');
            } catch (error) {
              if (isOfflineOrUnavailableError(error)) {
                needsBootstrapOnReconnect = true;
                return;
              }
              handleFirestoreError(error, OperationType.WRITE, `users/${uid}/products`);
            }
          }

          // Seed initial supplies if user's cloud supplies collection is empty
          const suppliesSeedKey = `reneas_artisanal_supplies_cloud_${uid}`;
          let supSnap;
          try {
            supSnap = await getDocs(
              query(collection(db, 'users', uid, 'supplies'), where('ownerId', '==', uid))
            );
          } catch (error) {
            if (isOfflineOrUnavailableError(error)) {
              needsBootstrapOnReconnect = true;
              return;
            }
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/supplies`);
          }
          if (supSnap && !localStorage.getItem(suppliesSeedKey)) {
            if (supSnap.empty && latestDataRef.current.supplies.length > 0) {
              const supBatch = writeBatch(db);
              latestDataRef.current.supplies.forEach((s) => {
                const id = safeId(s.id, 'sup');
                supBatch.set(
                  doc(db, 'users', uid, 'supplies', id),
                  serializeSupplyForFirestore({ ...s, id }, uid, true)
                );
              });
              try {
                await supBatch.commit();
              } catch (error) {
                if (isOfflineOrUnavailableError(error)) {
                  needsBootstrapOnReconnect = true;
                  return;
                }
                handleFirestoreError(error, OperationType.WRITE, `users/${uid}/supplies`);
              }
            }
            localStorage.setItem(suppliesSeedKey, '1');
          }

          // Upgrade legacy cloud label cost ($0.90/$1.10 -> $2.00) & attach real bottle label images
          const cloudLabelFlag = `reneas_artisanal_label_2usd_cloud_${uid}`;
          if (!localStorage.getItem(cloudLabelFlag)) {
            const upgradeBatch = writeBatch(db);
            let hasCloudUpgrades = false;

            existingProdsSnap.docs.forEach((d) => {
              const data = d.data() as Product;
              const meta = getProductLabelMeta(data.name || '', data.image);
              const oldLabel = Number(data.costBreakdown?.label ?? 0);
              const isLegacyLabel =
                Math.abs(oldLabel - 0.9) < 0.01 || Math.abs(oldLabel - 1.1) < 0.01;
              const needsImage = meta.flavorKey !== 'custom' && data.image !== meta.labelImage;
              if (isLegacyLabel || needsImage) {
                const nextCb = isLegacyLabel
                  ? { ...data.costBreakdown, label: LABEL_UNIT_COST }
                  : data.costBreakdown;
                const nextCost = Number(
                  (
                    nextCb.peppers +
                    nextCb.bottleAndCap +
                    nextCb.label +
                    nextCb.vinegarAndSpices +
                    nextCb.laborAndOverhead
                  ).toFixed(2)
                );
                const merged: Product = {
                  ...data,
                  id: d.id,
                  image: needsImage ? meta.labelImage : data.image,
                  costBreakdown: nextCb,
                  productionCost: isLegacyLabel ? nextCost : data.productionCost,
                };
                upgradeBatch.update(
                  doc(db, 'users', uid, 'products', d.id),
                  serializeProductForFirestore(merged, uid, false)
                );
                hasCloudUpgrades = true;
              }
            });

            supSnap.docs.forEach((d) => {
              const sData = d.data() as SupplyItem;
              if (
                sData.category === 'labels' &&
                (Math.abs(Number(sData.unitCost) - 0.9) < 0.01 ||
                  Math.abs(Number(sData.unitCost) - 1.1) < 0.01)
              ) {
                upgradeBatch.update(
                  doc(db, 'users', uid, 'supplies', d.id),
                  serializeSupplyForFirestore(
                    { ...sData, id: d.id, unitCost: LABEL_UNIT_COST },
                    uid,
                    false
                  )
                );
                hasCloudUpgrades = true;
              }
            });

            if (hasCloudUpgrades) {
              try {
                await upgradeBatch.commit();
              } catch (error) {
                if (isOfflineOrUnavailableError(error)) {
                  needsBootstrapOnReconnect = true;
                  return;
                }
                handleFirestoreError(error, OperationType.WRITE, `users/${uid}/products`);
              }
            }
            localStorage.setItem(cloudLabelFlag, '1');
          }

          // Upgrade cloud workspace to 3 bottle sizes (125 ml @ $15, 200 ml @ $25, 500 ml @ $45)
          const cloud500AndPricingFlag = `reneas_artisanal_500ml_3size_cloud_${uid}`;
          if (!localStorage.getItem(cloud500AndPricingFlag)) {
            const sizeBatch = writeBatch(db);
            let hasSizeUpdates = false;
            const existingProdIds = new Set(existingProdsSnap.docs.map((d) => d.id));
            const core125Ids = new Set(['prod-gf-125', 'prod-pb-125', 'prod-cb-125']);
            const core200Ids = new Set([
              'prod-gf-200',
              'prod-pb-200',
              'prod-cb-200',
              'prod-gf-250',
              'prod-pb-250',
              'prod-cb-250',
            ]);

            OFFERING_500ML_PRODUCTS.forEach((p) => {
              const id = safeId(p.id, 'prod');
              if (!existingProdIds.has(id)) {
                sizeBatch.set(
                  doc(db, 'users', uid, 'products', id),
                  serializeProductForFirestore({ ...p, id }, uid, true)
                );
                hasSizeUpdates = true;
              }
            });

            existingProdsSnap.docs.forEach((d) => {
              const data = d.data() as Product;
              const isCore125 =
                core125Ids.has(d.id) ||
                (String(data.bottleSize || '').includes('125 ml') && Number(data.retailPrice) === 25);
              const isCore200 =
                core200Ids.has(d.id) ||
                ((String(data.bottleSize || '').includes('200 ml') ||
                  String(data.bottleSize || '').includes('250 ml')) &&
                  Number(data.retailPrice) === 42);

              if (isCore125 && Number(data.retailPrice) !== 15) {
                const merged: Product = {
                  ...data,
                  id: d.id,
                  retailPrice: 15.0,
                  wholesalePrice:
                    Number(data.wholesalePrice) >= 15 || Number(data.wholesalePrice) === 16
                      ? 11.5
                      : data.wholesalePrice,
                };
                sizeBatch.update(
                  doc(db, 'users', uid, 'products', d.id),
                  serializeProductForFirestore(merged, uid, false)
                );
                hasSizeUpdates = true;
              } else if (isCore200 && Number(data.retailPrice) !== 25) {
                const merged: Product = {
                  ...data,
                  id: d.id,
                  retailPrice: 25.0,
                  wholesalePrice:
                    Number(data.wholesalePrice) >= 25 || Number(data.wholesalePrice) === 28
                      ? 18.0
                      : data.wholesalePrice,
                };
                sizeBatch.update(
                  doc(db, 'users', uid, 'products', d.id),
                  serializeProductForFirestore(merged, uid, false)
                );
                hasSizeUpdates = true;
              }
            });

            if (supSnap && !supSnap.empty) {
              const existingSupIds = new Set(supSnap.docs.map((d) => d.id));
              OFFERING_500ML_SUPPLIES.forEach((s) => {
                const id = safeId(s.id, 'sup');
                if (!existingSupIds.has(id)) {
                  sizeBatch.set(
                    doc(db, 'users', uid, 'supplies', id),
                    serializeSupplyForFirestore({ ...s, id }, uid, true)
                  );
                  hasSizeUpdates = true;
                }
              });
            }

            if (hasSizeUpdates) {
              try {
                await sizeBatch.commit();
              } catch (error) {
                if (isOfflineOrUnavailableError(error)) {
                  needsBootstrapOnReconnect = true;
                  return;
                }
                handleFirestoreError(error, OperationType.WRITE, `users/${uid}/products`);
              }
            }
            localStorage.setItem(cloud500AndPricingFlag, '1');
          }

          // Migrate any legacy 250 ml cloud products and supplies to 200 ml ($25 price point preserved)
          const cloud200mlFlag = `reneas_artisanal_200ml_cloud_${uid}`;
          if (!localStorage.getItem(cloud200mlFlag)) {
            const migrate200Batch = writeBatch(db);
            let has200Updates = false;
            const legacy250Ids = new Set(['prod-gf-250', 'prod-pb-250', 'prod-cb-250']);

            existingProdsSnap.docs.forEach((d) => {
              const data = d.data() as Product;
              const isLegacy250 =
                legacy250Ids.has(d.id) || String(data.bottleSize || '').includes('250');
              if (!isLegacy250) return;
              const merged: Product = {
                ...data,
                id: d.id,
                bottleSize: '200 ml (6.8 fl oz)',
                sku: String(data.sku || '').replace(/-250\b/g, '-200'),
                description: String(data.description || '')
                  .replace(/250\s*ml\s*\(8\.45\s*fl\s*oz\)/gi, '200 ml (6.76 fl oz)')
                  .replace(/250\s*ml\s*\(8\.4\s*fl\s*oz\)/gi, '200 ml (6.8 fl oz)')
                  .replace(/250\s*ml/gi, '200 ml'),
              };
              migrate200Batch.update(
                doc(db, 'users', uid, 'products', d.id),
                serializeProductForFirestore(merged, uid, false)
              );
              has200Updates = true;
            });

            if (supSnap && !supSnap.empty) {
              supSnap.docs.forEach((d) => {
                const sData = d.data() as SupplyItem;
                const has250 =
                  String(sData.bottleSizeTag || '').includes('250') ||
                  String(sData.name || '').includes('250') ||
                  String(sData.notes || '').includes('250');
                if (!has250) return;
                const mergedSup: SupplyItem = {
                  ...sData,
                  id: d.id,
                  name: String(sData.name || '').replace(/250\s*ml/gi, '200 ml'),
                  bottleSizeTag: sData.bottleSizeTag
                    ? String(sData.bottleSizeTag)
                        .replace(/250\s*ml\s*\(8\.45?\s*fl\s*oz\)/gi, '200 ml (6.8 fl oz)')
                        .replace(/250\s*ml/gi, '200 ml')
                        .replace(/250ml/gi, '200ml')
                    : sData.bottleSizeTag,
                  notes: sData.notes
                    ? String(sData.notes)
                        .replace(/250\s*ml\s*\(8\.45\s*fl\s*oz\)/gi, '200 ml (6.76 fl oz)')
                        .replace(/250\s*ml/gi, '200 ml')
                    : sData.notes,
                };
                migrate200Batch.update(
                  doc(db, 'users', uid, 'supplies', d.id),
                  serializeSupplyForFirestore(mergedSup, uid, false)
                );
                has200Updates = true;
              });
            }

            if (has200Updates) {
              try {
                await migrate200Batch.commit();
              } catch (error) {
                if (isOfflineOrUnavailableError(error)) {
                  needsBootstrapOnReconnect = true;
                  return;
                }
                handleFirestoreError(error, OperationType.WRITE, `users/${uid}/products`);
              }
            }
            localStorage.setItem(cloud200mlFlag, '1');
          }
        }
        needsBootstrapOnReconnect = false;
        } finally {
          isBootstrapping = false;
        }
      };

      try {
        await bootstrapWorkspaceIfOnline();

        // Attach live onSnapshot listeners for all workspace collections regardless of initial offline state;
        // Firestore will serve cached snapshots offline and sync automatically when reconnected.
        const productsUnsub = onSnapshot(
          query(collection(db, 'users', uid, 'products'), where('ownerId', '==', uid)),
          (snap) => {
            const list: Product[] = snap.docs.map((d) => {
              const data = d.data();
              return {
                id: d.id,
                name: data.name,
                sku: data.sku,
                subtitle: data.subtitle || undefined,
                flavorProfile: data.flavorProfile || undefined,
                description: data.description || '',
                heatLevel: data.heatLevel,
                bottleSize: data.bottleSize,
                costBreakdown: data.costBreakdown,
                productionCost: data.productionCost,
                retailPrice: data.retailPrice,
                wholesalePrice: data.wholesalePrice,
                inventoryCount: data.inventoryCount,
                minStockAlert: data.minStockAlert,
                status: data.status,
                category: data.category,
                image: data.image || undefined,
                origin: data.origin || undefined,
              };
            });
            setProducts(list);
            setSyncStatus('synced');
            setSyncError(null);
            setLastSyncedAt(new Date().toISOString());
            if (!snap.metadata.fromCache && needsBootstrapOnReconnect) {
              bootstrapWorkspaceIfOnline().catch(() => {
                // handled internally
              });
            }
          },
          (error) => {
            if (isOfflineOrUnavailableError(error)) {
              setSyncStatus('local');
              setSyncError('Offline — using cached workspace.');
              return;
            }
            setSyncStatus('error');
            setSyncError('Permission or sync error on products.');
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/products`);
          }
        );

        const customersUnsub = onSnapshot(
          query(collection(db, 'users', uid, 'customers'), where('ownerId', '==', uid)),
          (snap) => {
            const list: Customer[] = snap.docs.map((d) => {
              const data = d.data();
              const ts = data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString().split('T')[0] : '';
              return {
                id: d.id,
                name: data.name,
                email: data.email || '',
                phone: data.phone || '',
                address: data.address || '',
                city: data.city || '',
                type: data.type,
                notes: data.notes || undefined,
                createdAt: data.createdDate || ts || new Date().toISOString().split('T')[0],
              };
            });
            setCustomers(list);
          },
          (error) => {
            if (isOfflineOrUnavailableError(error)) return;
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/customers`);
          }
        );

        const ordersUnsub = onSnapshot(
          query(collection(db, 'users', uid, 'orders'), where('ownerId', '==', uid)),
          (snap) => {
            const list: Order[] = snap.docs
              .map((d) => {
                const data = d.data();
                const tsIso =
                  data.createdAt instanceof Timestamp
                    ? data.createdAt.toDate().toISOString()
                    : new Date().toISOString();
                return {
                  id: d.id,
                  orderNumber: data.orderNumber,
                  customerId: data.customerId,
                  customerName: data.customerName,
                  customerPhone: data.customerPhone || '',
                  customerEmail: data.customerEmail || '',
                  deliveryAddress: data.deliveryAddress || '',
                  deliveryMethod: data.deliveryMethod,
                  items: data.items || [],
                  subtotal: data.subtotal,
                  discount: data.discount,
                  deliveryFee: data.deliveryFee,
                  tax: data.tax,
                  total: data.total,
                  totalProductionCost: data.totalProductionCost,
                  totalGrossProfit: data.totalGrossProfit,
                  profitMarginPercent: data.profitMarginPercent,
                  status: data.status,
                  paymentStatus: data.paymentStatus,
                  inventoryDeducted: Boolean(data.inventoryDeducted),
                  notes: data.notes || undefined,
                  dueDate: data.dueDate || undefined,
                  fulfilledAt: data.fulfilledAt || undefined,
                  batchCode: data.batchCode || undefined,
                  paidAt: data.paidAt || undefined,
                  tags: Array.isArray(data.tags) ? data.tags : [],
                  accountingMonth: data.accountingMonth || undefined,
                  carriedOverFrom: data.carriedOverFrom || undefined,
                  closedInMonthId: data.closedInMonthId || undefined,
                  createdAt: data.createdAtIso || tsIso,
                };
              })
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
            setOrders(list);
          },
          (error) => {
            if (isOfflineOrUnavailableError(error)) return;
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/orders`);
          }
        );

        const batchesUnsub = onSnapshot(
          query(collection(db, 'users', uid, 'batches'), where('ownerId', '==', uid)),
          (snap) => {
            const list: ProductionBatch[] = snap.docs
              .map((d) => {
                const data = d.data();
                const tsIso =
                  data.createdAt instanceof Timestamp
                    ? data.createdAt.toDate().toISOString()
                    : new Date().toISOString();
                return {
                  id: d.id,
                  productId: data.productId,
                  productName: data.productName,
                  batchCode: data.batchCode,
                  quantityCooked: data.quantityCooked,
                  actualBatchCost: data.actualBatchCost,
                  unitCost: data.unitCost,
                  cookedDate: data.cookedDate,
                  bestByDate: data.bestByDate,
                  notes: data.notes || undefined,
                  createdAt: tsIso,
                };
              })
              .sort((a, b) => b.cookedDate.localeCompare(a.cookedDate));
            setBatches(list);
          },
          (error) => {
            if (isOfflineOrUnavailableError(error)) return;
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/batches`);
          }
        );

        const expensesUnsub = onSnapshot(
          query(collection(db, 'users', uid, 'expenses'), where('ownerId', '==', uid)),
          (snap) => {
            const list: Expense[] = snap.docs
              .map((d) => {
                const data = d.data();
                const tsIso =
                  data.createdAt instanceof Timestamp
                    ? data.createdAt.toDate().toISOString()
                    : new Date().toISOString();
                return {
                  id: d.id,
                  title: data.title,
                  category: data.category,
                  amount: data.amount,
                  date: data.date,
                  notes: data.notes || undefined,
                  isRecurring: Boolean(data.isRecurring),
                  recurrenceFrequency: data.recurrenceFrequency || undefined,
                  nextDueDate: data.nextDueDate || undefined,
                  autoPost: Boolean(data.autoPost),
                  accountingMonth: data.accountingMonth || undefined,
                  closedInMonthId: data.closedInMonthId || undefined,
                  createdAt: tsIso,
                };
              })
              .sort((a, b) => b.date.localeCompare(a.date));
            setExpenses(list);
          },
          (error) => {
            if (isOfflineOrUnavailableError(error)) return;
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/expenses`);
          }
        );

        const suppliesUnsub = onSnapshot(
          query(collection(db, 'users', uid, 'supplies'), where('ownerId', '==', uid)),
          (snap) => {
            const list: SupplyItem[] = snap.docs.map((d) => {
              const data = d.data();
              return {
                id: d.id,
                name: data.name,
                category: data.category,
                bottleSizeTag: data.bottleSizeTag || undefined,
                stockCount: data.stockCount,
                minStockAlert: data.minStockAlert,
                unit: data.unit,
                unitCost: data.unitCost,
                supplier: data.supplier || undefined,
                notes: data.notes || undefined,
              };
            });
            setSupplies(list);
          },
          (error) => {
            if (isOfflineOrUnavailableError(error)) return;
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/supplies`);
          }
        );

        const planningUnsub = onSnapshot(
          query(collection(db, 'users', uid, 'planning'), where('ownerId', '==', uid)),
          (snap) => {
            const map: Partial<Record<PlanningConfigId, Record<string, unknown>>> = {};
            snap.docs.forEach((d) => {
              const data = d.data();
              if (
                (d.id === 'income_forecast' || d.id === 'cashflow_3yr' || d.id === 'monthly_ledger') &&
                data.payload &&
                typeof data.payload === 'object'
              ) {
                map[d.id] = data.payload as Record<string, unknown>;
                if (d.id === 'monthly_ledger') {
                  const cloudMonth = (data.payload as { activeMonth?: unknown }).activeMonth;
                  if (isValidMonthKey(cloudMonth)) {
                    setActiveMonthState((prevActive) => {
                      if (prevActive !== cloudMonth) {
                        setSelectedPeriod((prevPeriod) =>
                          prevPeriod === prevActive ? cloudMonth : prevPeriod
                        );
                      }
                      return cloudMonth;
                    });
                  }
                }
              }
            });
            setCloudPlanningConfigs(map);
          },
          (error) => {
            if (isOfflineOrUnavailableError(error)) return;
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/planning`);
          }
        );

        const monthlyClosesUnsub = onSnapshot(
          query(collection(db, 'users', uid, 'monthly_closes'), where('ownerId', '==', uid)),
          (snap) => {
            const list: MonthlyClose[] = snap.docs
              .map((d) => {
                const data = d.data();
                return {
                  id: d.id,
                  month: data.month,
                  label: data.label || formatMonthLabel(data.month),
                  nextMonth: data.nextMonth,
                  closedAt: data.closedAt,
                  fulfilledOrdersCount: Number(data.fulfilledOrdersCount) || 0,
                  cancelledOrdersCount: Number(data.cancelledOrdersCount) || 0,
                  carriedOverOrdersCount: Number(data.carriedOverOrdersCount) || 0,
                  carriedOverOrderIds: Array.isArray(data.carriedOverOrderIds)
                    ? data.carriedOverOrderIds
                    : [],
                  carriedOverOrderNumbers: Array.isArray(data.carriedOverOrderNumbers)
                    ? data.carriedOverOrderNumbers
                    : [],
                  carriedOverValue: Number(data.carriedOverValue) || 0,
                  bottlesSold: Number(data.bottlesSold) || 0,
                  grossRevenue: Number(data.grossRevenue) || 0,
                  productionCost: Number(data.productionCost) || 0,
                  grossProfit: Number(data.grossProfit) || 0,
                  totalExpenses: Number(data.totalExpenses) || 0,
                  netProfit: Number(data.netProfit) || 0,
                  profitMarginPercent: Number(data.profitMarginPercent) || 0,
                  netMarginPercent: Number(data.netMarginPercent) || 0,
                  unpaidFulfilledValue: Number(data.unpaidFulfilledValue) || 0,
                  expensesCount: Number(data.expensesCount) || 0,
                  notes: data.notes || undefined,
                };
              })
              .sort((a, b) => b.month.localeCompare(a.month));
            setMonthlyCloses(list);
          },
          (error) => {
            if (isOfflineOrUnavailableError(error)) return;
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/monthly_closes`);
          }
        );

        const handleOnline = () => {
          if (needsBootstrapOnReconnect) {
            bootstrapWorkspaceIfOnline().catch(() => {
              // handled internally
            });
          }
        };
        window.addEventListener('online', handleOnline);

        unsubs = [
          productsUnsub,
          customersUnsub,
          ordersUnsub,
          batchesUnsub,
          expensesUnsub,
          suppliesUnsub,
          planningUnsub,
          monthlyClosesUnsub,
          () => window.removeEventListener('online', handleOnline),
        ];
      } catch (err) {
        if (isOfflineOrUnavailableError(err)) {
          console.warn('Firestore temporarily offline — operating on local cache.', err);
          setSyncStatus('local');
          setSyncError('Offline — changes cached locally and will sync when online.');
        } else {
          console.error('Firebase workspace sync error', err);
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : 'Failed to sync with Firebase');
        }
      }
    });

    return () => {
      unsubscribeAuth();
      unsubs.forEach((u) => u());
    };
  }, []);

  const signInWithGoogle = async () => {
    try {
      setSyncStatus('syncing');
      setSyncError(null);
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google Sign-In failed', err);
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : 'Google sign-in failed');
    }
  };

  const signOutUser = async () => {
    try {
      await signOut(auth);
      setSyncStatus('local');
    } catch (err) {
      console.error('Sign out failed', err);
    }
  };

  const uploadLocalToCloud = async () => {
    if (!user) return;
    setSyncStatus('syncing');
    await pushWorkspaceToFirestore(user.uid, latestDataRef.current);
    setSyncStatus('synced');
    setLastSyncedAt(new Date().toISOString());
  };

  // Helper to apply stock deltas in both React state and Firestore
  const applyInventoryDeltas = (deltas: Map<string, number>) => {
    if (deltas.size === 0) return;

    setProducts((prev) =>
      prev.map((p) => {
        const delta = deltas.get(p.id);
        if (delta === undefined || delta === 0) return p;
        const nextCount = Math.max(0, p.inventoryCount + delta);
        if (user) {
          const uid = user.uid;
          const docId = safeId(p.id, 'prod');
          const path = `users/${uid}/products/${docId}`;
          const updatedProd: Product = { ...p, inventoryCount: nextCount, id: docId };
          void persistDocUpdateWithRecovery(
            user,
            doc(db, 'users', uid, 'products', docId),
            () => ({
              inventoryCount: nextCount,
              updatedAt: serverTimestamp(),
            }),
            () => serializeProductForFirestore(updatedProd, uid, true),
            path
          );
        }
        return { ...p, inventoryCount: nextCount };
      })
    );
  };

  const computeBottleDeltas = (items: OrderItem[], sign: -1 | 1): Map<string, number> => {
    const map = new Map<string, number>();
    items.forEach((item) => {
      const expanded = expandOrderItemBottles(item);
      expanded.forEach((part) => {
        const matchedProd =
          products.find((p) => p.id === part.productId) ??
          products.find((p) => p.name === part.productName && p.bottleSize === item.bottleSize) ??
          products.find((p) => p.name === part.productName);
        if (matchedProd) {
          const prev = map.get(matchedProd.id) || 0;
          map.set(matchedProd.id, prev + sign * part.quantity);
        }
      });
    });
    return map;
  };

  // Product Actions
  const addProduct = (productData: Omit<Product, 'id'>): Product => {
    const newId = `prod-${Date.now()}`;
    const newProduct: Product = { ...productData, id: newId };
    setProducts((prev) => [newProduct, ...prev]);
    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/products/${newId}`;
      void persistDocCreateWithRecovery(
        user,
        doc(db, 'users', uid, 'products', newId),
        () => serializeProductForFirestore(newProduct, uid, true),
        path
      );
    }
    return newProduct;
  };

  const updateProduct = (id: string, updates: Partial<Product>) => {
    const existing = products.find((item) => item.id === id);
    if (!existing) return;

    const mergedProduct: Product = { ...existing, ...updates };
    if (updates.costBreakdown) {
      const cb = updates.costBreakdown;
      mergedProduct.productionCost = Number(
        (
          cb.peppers +
          cb.bottleAndCap +
          cb.label +
          cb.vinegarAndSpices +
          cb.laborAndOverhead
        ).toFixed(2)
      );
    }

    setProducts((prev) => prev.map((item) => (item.id === id ? mergedProduct : item)));

    if (user) {
      const uid = user.uid;
      const docId = safeId(id, 'prod');
      const path = `users/${uid}/products/${docId}`;
      const snapshotProd: Product = { ...mergedProduct, id: docId };
      void persistDocUpdateWithRecovery(
        user,
        doc(db, 'users', uid, 'products', docId),
        () => serializeProductForFirestore(snapshotProd, uid, false),
        () => serializeProductForFirestore(snapshotProd, uid, true),
        path
      );
    }
  };

  const batchUpdateProductCosts = (
    updates: Array<{ id: string; costBreakdown: CostBreakdown; productionCost: number }>
  ) => {
    if (updates.length === 0) return;
    const updateMap = new Map(updates.map((u) => [u.id, u]));

    setProducts((prev) =>
      prev.map((item) => {
        const u = updateMap.get(item.id);
        if (!u) return item;
        return {
          ...item,
          costBreakdown: u.costBreakdown,
          productionCost: u.productionCost,
        };
      })
    );

    const targets = products
      .filter((p) => updateMap.has(p.id))
      .map((p) => {
        const u = updateMap.get(p.id)!;
        return {
          ...p,
          costBreakdown: u.costBreakdown,
          productionCost: u.productionCost,
        };
      });

    if (user && targets.length > 0) {
      const uid = user.uid;
      void persistBatchWithRecovery(
        user,
        async () => {
          const wb = writeBatch(db);
          targets.forEach((prod) => {
            const docId = safeId(prod.id, 'prod');
            wb.update(
              doc(db, 'users', uid, 'products', docId),
              serializeProductForFirestore({ ...prod, id: docId }, uid, false)
            );
          });
          await wb.commit();
        },
        OperationType.UPDATE,
        `users/${uid}/products`
      );
    }
  };

  const deleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
    if (user) {
      const path = `users/${user.uid}/products/${id}`;
      void persistDocDeleteSafe(doc(db, 'users', user.uid, 'products', id), path);
    }
  };

  const adjustStock = (id: string, delta: number) => {
    const target = products.find((p) => p.id === id);
    if (!target) return;
    const newCount = Math.max(0, target.inventoryCount + delta);

    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, inventoryCount: newCount } : p))
    );

    if (user) {
      const uid = user.uid;
      const docId = safeId(id, 'prod');
      const path = `users/${uid}/products/${docId}`;
      const updatedProd: Product = { ...target, id: docId, inventoryCount: newCount };
      void persistDocUpdateWithRecovery(
        user,
        doc(db, 'users', uid, 'products', docId),
        () => ({
          inventoryCount: newCount,
          updatedAt: serverTimestamp(),
        }),
        () => serializeProductForFirestore(updatedProd, uid, true),
        path
      );
    }
  };

  // Packaging & Raw Supply Actions
  const addSupply = (supplyData: Omit<SupplyItem, 'id'>): SupplyItem => {
    const newId = `sup-${Date.now()}`;
    const newItem: SupplyItem = { ...supplyData, id: newId };
    setSupplies((prev) => [newItem, ...prev]);
    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/supplies/${newId}`;
      void persistDocCreateWithRecovery(
        user,
        doc(db, 'users', uid, 'supplies', newId),
        () => serializeSupplyForFirestore(newItem, uid, true),
        path
      );
    }
    return newItem;
  };

  const updateSupply = (id: string, updates: Partial<SupplyItem>) => {
    const existing = supplies.find((s) => s.id === id);
    if (!existing) return;
    const merged: SupplyItem = { ...existing, ...updates };
    setSupplies((prev) => prev.map((s) => (s.id === id ? merged : s)));
    if (user) {
      const uid = user.uid;
      const docId = safeId(id, 'sup');
      const path = `users/${uid}/supplies/${docId}`;
      const snapshotSup: SupplyItem = { ...merged, id: docId };
      void persistDocUpdateWithRecovery(
        user,
        doc(db, 'users', uid, 'supplies', docId),
        () => serializeSupplyForFirestore(snapshotSup, uid, false),
        () => serializeSupplyForFirestore(snapshotSup, uid, true),
        path
      );
    }
  };

  const deleteSupply = (id: string) => {
    setSupplies((prev) => prev.filter((s) => s.id !== id));
    if (user) {
      const path = `users/${user.uid}/supplies/${id}`;
      void persistDocDeleteSafe(doc(db, 'users', user.uid, 'supplies', id), path);
    }
  };

  const adjustSupplyStock = (id: string, delta: number) => {
    const target = supplies.find((s) => s.id === id);
    if (!target) return;
    const nextCount = Math.max(0, Number((target.stockCount + delta).toFixed(2)));
    setSupplies((prev) => prev.map((s) => (s.id === id ? { ...s, stockCount: nextCount } : s)));
    if (user) {
      const uid = user.uid;
      const docId = safeId(id, 'sup');
      const path = `users/${uid}/supplies/${docId}`;
      const updatedSup: SupplyItem = { ...target, id: docId, stockCount: nextCount };
      void persistDocUpdateWithRecovery(
        user,
        doc(db, 'users', uid, 'supplies', docId),
        () => ({
          stockCount: nextCount,
          updatedAt: serverTimestamp(),
        }),
        () => serializeSupplyForFirestore(updatedSup, uid, true),
        path
      );
    }
  };

  const savePlanningConfig = (
    planId: PlanningConfigId,
    scenario: string,
    payload: Record<string, unknown>
  ) => {
    const cleanPayload = sanitizeFirestoreValue(payload) as Record<string, unknown>;
    setCloudPlanningConfigs((prev) => ({ ...prev, [planId]: cleanPayload }));
    if (!user) return;
    const uid = user.uid;
    const path = `users/${uid}/planning/${planId}`;
    const docRef = doc(db, 'users', uid, 'planning', planId);
    const cleanScenario = trunc(scenario, 40) || 'custom';
    const updatedAtIso = new Date().toISOString();

    void persistDocUpdateWithRecovery(
      user,
      docRef,
      () => ({
        scenario: cleanScenario,
        payload: cleanPayload,
        updatedAtIso,
        updatedAt: serverTimestamp(),
      }),
      () => ({
        ownerId: uid,
        id: planId,
        scenario: cleanScenario,
        payload: cleanPayload,
        updatedAtIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      path
    );
  };

  // Batch Production Actions
  const logBatch = (input: LogBatchInput): ProductionBatch | null => {
    const prod = products.find((p) => p.id === input.productId);
    if (!prod || input.quantityCooked <= 0) return null;

    const unitCost =
      input.quantityCooked > 0
        ? Number((input.actualBatchCost / input.quantityCooked).toFixed(2))
        : prod.productionCost;

    const batchId = `batch-${Date.now()}`;
    const newBatch: ProductionBatch = {
      id: batchId,
      productId: prod.id,
      productName: prod.name,
      batchCode: input.batchCode.trim() || `RA-${Date.now().toString().slice(-6)}`,
      quantityCooked: input.quantityCooked,
      actualBatchCost: Number(input.actualBatchCost.toFixed(2)),
      unitCost,
      cookedDate: input.cookedDate,
      bestByDate: input.bestByDate,
      notes: input.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    const nextInventory = prod.inventoryCount + input.quantityCooked;
    const updatedProduct: Product = {
      ...prod,
      inventoryCount: nextInventory,
      ...(input.updateProductCost ? { productionCost: unitCost } : {}),
    };

    setBatches((prev) => [newBatch, ...prev]);
    setProducts((prev) => prev.map((p) => (p.id === prod.id ? updatedProduct : p)));

    // Optionally deduct matching empty bottles, caps, shrink bands, and labels
    const supplyUpdates: { id: string; nextCount: number }[] = [];
    if (input.deductPackaging !== false) {
      const sizeIs500 = prod.bottleSize.includes('500');
      const sizeIs200 = prod.bottleSize.includes('200') || prod.bottleSize.includes('250');
      const sizeIs125 = prod.bottleSize.includes('125');
      setSupplies((prev) =>
        prev.map((s) => {
          const matchesSize =
            s.bottleSizeTag === 'All' ||
            (sizeIs500 && s.bottleSizeTag?.includes('500')) ||
            (sizeIs200 && (s.bottleSizeTag?.includes('200') || s.bottleSizeTag?.includes('250'))) ||
            (sizeIs125 && s.bottleSizeTag?.includes('125'));
          if (
            matchesSize &&
            (s.category === 'bottles' || s.category === 'caps_seals' || s.category === 'labels')
          ) {
            const nextCount = Math.max(0, s.stockCount - input.quantityCooked);
            supplyUpdates.push({ id: s.id, nextCount });
            return { ...s, stockCount: nextCount };
          }
          return s;
        })
      );
    }

    if (user) {
      const uid = user.uid;
      const prodDocId = safeId(prod.id, 'prod');
      const batchPath = `users/${uid}/batches/${batchId}`;
      void persistBatchWithRecovery(
        user,
        async () => {
          const wb = writeBatch(db);
          wb.set(
            doc(db, 'users', uid, 'batches', batchId),
            serializeBatchForFirestore(newBatch, uid, true)
          );
          if (input.updateProductCost) {
            wb.update(
              doc(db, 'users', uid, 'products', prodDocId),
              serializeProductForFirestore({ ...updatedProduct, id: prodDocId }, uid, false)
            );
          } else {
            wb.update(doc(db, 'users', uid, 'products', prodDocId), {
              inventoryCount: nextInventory,
              updatedAt: serverTimestamp(),
            });
          }
          supplyUpdates.forEach((su) => {
            wb.update(doc(db, 'users', uid, 'supplies', safeId(su.id, 'sup')), {
              stockCount: su.nextCount,
              updatedAt: serverTimestamp(),
            });
          });
          await wb.commit();
        },
        OperationType.WRITE,
        batchPath,
        async () => {
          // Ensure parent product exists on server (required by existsAfter(productId) rule)
          const prodRef = doc(db, 'users', uid, 'products', prodDocId);
          const prodSnap = await getDocFromServer(prodRef).catch(() => getDoc(prodRef));
          if (!prodSnap.exists()) {
            await setDoc(
              prodRef,
              serializeProductForFirestore({ ...updatedProduct, id: prodDocId }, uid, true)
            );
          }
        }
      );
    }

    return newBatch;
  };

  const deleteBatch = (id: string) => {
    setBatches((prev) => prev.filter((b) => b.id !== id));
    if (user) {
      const path = `users/${user.uid}/batches/${id}`;
      void persistDocDeleteSafe(doc(db, 'users', user.uid, 'batches', id), path);
    }
  };

  // Customer Actions
  const addCustomer = (customerData: Omit<Customer, 'id' | 'createdAt'>): Customer => {
    const newId = `cust-${Date.now()}`;
    const newCustomer: Customer = {
      ...customerData,
      id: newId,
      createdAt: new Date().toISOString().split('T')[0],
    };
    setCustomers((prev) => [newCustomer, ...prev]);

    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/customers/${newId}`;
      void persistDocCreateWithRecovery(
        user,
        doc(db, 'users', uid, 'customers', newId),
        () => serializeCustomerForFirestore(newCustomer, uid, true),
        path
      );
    }

    return newCustomer;
  };

  const updateCustomer = (id: string, updates: Partial<Customer>) => {
    const existing = customers.find((c) => c.id === id);
    if (!existing) return;
    const merged = { ...existing, ...updates };
    setCustomers((prev) => prev.map((c) => (c.id === id ? merged : c)));

    if (user) {
      const uid = user.uid;
      const docId = safeId(id, 'cust');
      const path = `users/${uid}/customers/${docId}`;
      const snapshotCust: Customer = { ...merged, id: docId };
      void persistDocUpdateWithRecovery(
        user,
        doc(db, 'users', uid, 'customers', docId),
        () => serializeCustomerForFirestore(snapshotCust, uid, false),
        () => serializeCustomerForFirestore(snapshotCust, uid, true),
        path
      );
    }
  };

  const deleteCustomer = (id: string) => {
    setCustomers((prev) => prev.filter((c) => c.id !== id));
    if (user) {
      const path = `users/${user.uid}/customers/${id}`;
      void persistDocDeleteSafe(doc(db, 'users', user.uid, 'customers', id), path);
    }
  };

  const upsertCustomer = (
    cId: string | undefined,
    name: string,
    phone: string,
    email: string,
    address: string
  ): string => {
    if (!name || !name.trim()) return cId || 'cust-walkin';

    const trimmedName = name.trim();
    let existing = customers.find((c) => c.id === cId);
    if (!existing) {
      existing = customers.find(
        (c) =>
          c.name.toLowerCase() === trimmedName.toLowerCase() ||
          (email && c.email && c.email.toLowerCase() === email.toLowerCase())
      );
    }

    if (existing) {
      const updatedCustomer: Customer = {
        ...existing,
        phone: phone || existing.phone,
        email: email || existing.email,
        address: address || existing.address,
      };
      setCustomers((prev) => prev.map((c) => (c.id === existing!.id ? updatedCustomer : c)));
      if (user) {
        const uid = user.uid;
        const docId = safeId(existing.id, 'cust');
        const path = `users/${uid}/customers/${docId}`;
        const snapshotCust: Customer = { ...updatedCustomer, id: docId };
        void persistDocUpdateWithRecovery(
          user,
          doc(db, 'users', uid, 'customers', docId),
          () => serializeCustomerForFirestore(snapshotCust, uid, false),
          () => serializeCustomerForFirestore(snapshotCust, uid, true),
          path
        );
      }
      return existing.id;
    }

    const newId = `cust-${Date.now()}`;
    const newCust: Customer = {
      id: newId,
      name: trimmedName,
      phone: phone || '',
      email: email || '',
      address: address || '',
      city: '',
      type: 'retail',
      notes: 'Auto-saved from order',
      createdAt: new Date().toISOString().split('T')[0],
    };
    setCustomers((prev) => [newCust, ...prev]);

    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/customers/${newId}`;
      void persistDocCreateWithRecovery(
        user,
        doc(db, 'users', uid, 'customers', newId),
        () => serializeCustomerForFirestore(newCust, uid, true),
        path
      );
    }

    return newId;
  };

  // Order Actions
  const addOrder = (orderData: Omit<Order, 'id' | 'orderNumber' | 'createdAt'>): Order => {
    const finalCustomerId = upsertCustomer(
      orderData.customerId,
      orderData.customerName,
      orderData.customerPhone,
      orderData.customerEmail,
      orderData.deliveryAddress
    );

    const maxNum = orders.reduce((max, o) => {
      const match = String(o.orderNumber || '').match(/RA-(\d+)/);
      return match ? Math.max(max, parseInt(match[1], 10)) : max;
    }, 1040);
    const orderNum = `RA-${maxNum + 1}`;
    const newId = `ord-${Date.now()}`;

    const shouldDeduct = orderData.status === 'ready' || orderData.status === 'fulfilled';
    const newOrder: Order = {
      ...orderData,
      customerId: finalCustomerId,
      id: newId,
      orderNumber: orderNum,
      inventoryDeducted: shouldDeduct,
      accountingMonth: orderData.accountingMonth || activeMonth,
      fulfilledAt:
        orderData.status === 'fulfilled'
          ? orderData.fulfilledAt || new Date().toISOString()
          : orderData.fulfilledAt,
      createdAt: new Date().toISOString(),
    };

    if (shouldDeduct) {
      applyInventoryDeltas(computeBottleDeltas(newOrder.items, -1));
    }

    setOrders((prev) => [newOrder, ...prev]);

    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/orders/${newId}`;
      void persistDocCreateWithRecovery(
        user,
        doc(db, 'users', uid, 'orders', newId),
        () => serializeOrderForFirestore(newOrder, uid, true),
        path
      );
    }

    return newOrder;
  };

  const updateOrder = (id: string, updates: Partial<Order>) => {
    const existing = orders.find((o) => o.id === id);
    if (!existing) return;

    // Terminal state lock matching firestore.rules (cancelled orders remain locked)
    if (existing.status === 'cancelled') {
      return;
    }

    const nextUpdates = { ...updates };
    if (nextUpdates.customerName) {
      const finalCustomerId = upsertCustomer(
        nextUpdates.customerId,
        nextUpdates.customerName,
        nextUpdates.customerPhone || '',
        nextUpdates.customerEmail || '',
        nextUpdates.deliveryAddress || ''
      );
      nextUpdates.customerId = finalCustomerId;
    }

    const nextStatus = nextUpdates.status ?? existing.status;
    const nextItems = nextUpdates.items ?? existing.items;
    const wasDeducted = Boolean(existing.inventoryDeducted);
    const shouldDeduct = nextStatus === 'ready' || nextStatus === 'fulfilled';

    // Handle inventory deduction/restoration deltas cleanly
    if (!wasDeducted && shouldDeduct) {
      applyInventoryDeltas(computeBottleDeltas(nextItems, -1));
      nextUpdates.inventoryDeducted = true;
    } else if (wasDeducted && !shouldDeduct) {
      applyInventoryDeltas(computeBottleDeltas(existing.items, 1));
      nextUpdates.inventoryDeducted = false;
    } else if (wasDeducted && shouldDeduct && nextUpdates.items) {
      const restore = computeBottleDeltas(existing.items, 1);
      const deduct = computeBottleDeltas(nextItems, -1);
      deduct.forEach((val, key) => {
        restore.set(key, (restore.get(key) || 0) + val);
      });
      applyInventoryDeltas(restore);
    }

    if (nextStatus === 'fulfilled') {
      if (!existing.fulfilledAt && !nextUpdates.fulfilledAt) {
        nextUpdates.fulfilledAt = new Date().toISOString();
      }
    } else {
      nextUpdates.fulfilledAt = undefined;
    }

    const mergedOrder: Order = { ...existing, ...nextUpdates };
    setOrders((prev) => prev.map((ord) => (ord.id === id ? mergedOrder : ord)));

    if (user) {
      const path = `users/${user.uid}/orders/${id}`;
      const payload = serializeOrderForFirestore(mergedOrder, user.uid, false);
      void persistOrderUpdateWithRecovery(user, mergedOrder, payload, path);
    }
  };

  const ensuringUserProfileRef = useRef<Promise<void> | null>(null);

  const ensureUserProfileExists = async (firebaseUser: User) => {
    if (ensuringUserProfileRef.current) {
      return ensuringUserProfileRef.current;
    }
    const uid = firebaseUser.uid;
    const task = (async () => {
      const userRef = doc(db, 'users', uid);
      const userSnap = await getDocFromServer(userRef);
      if (!userSnap.exists()) {
        try {
          await setDoc(userRef, {
            uid,
            email: trunc(firebaseUser.email || `${uid}@users.local`, 200),
            displayName: trunc(firebaseUser.displayName || 'Renee', 120),
            businessName: "Renee's Artisanal",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          // If a concurrent call already created the profile doc, verify before failing
          const retrySnap = await getDocFromServer(userRef).catch(() => null);
          if (!retrySnap?.exists()) {
            throw err;
          }
        }
      }
    })();

    ensuringUserProfileRef.current = task;
    try {
      await task;
    } finally {
      if (ensuringUserProfileRef.current === task) {
        ensuringUserProfileRef.current = null;
      }
    }
  };

  const persistDocCreateWithRecovery = async (
    firebaseUser: User,
    docRef: DocumentReference,
    buildCreatePayload: () => Record<string, unknown>,
    path: string
  ) => {
    try {
      await setDoc(docRef, buildCreatePayload());
    } catch (err) {
      if (isOfflineOrUnavailableError(err)) {
        console.warn('Firestore offline during document creation — cached locally.', path);
        return;
      }
      const code = (err as { code?: string })?.code || '';
      if (code !== 'permission-denied' && code !== 'not-found') {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
      try {
        await ensureUserProfileExists(firebaseUser);
      } catch (profileErr) {
        if (isOfflineOrUnavailableError(profileErr)) {
          console.warn('Firestore offline while ensuring user profile.', path);
          return;
        }
        handleFirestoreError(profileErr, OperationType.CREATE, `users/${firebaseUser.uid}`);
      }
      try {
        await setDoc(docRef, buildCreatePayload());
      } catch (recoveryErr) {
        if (isOfflineOrUnavailableError(recoveryErr)) {
          console.warn('Firestore offline during document creation recovery.', path);
          return;
        }
        handleFirestoreError(recoveryErr, OperationType.CREATE, path);
      }
    }
  };

  const persistDocUpdateWithRecovery = async (
    firebaseUser: User,
    docRef: DocumentReference,
    buildUpdatePayload: () => Record<string, unknown>,
    buildCreatePayload: () => Record<string, unknown>,
    path: string
  ) => {
    try {
      await updateDoc(docRef, buildUpdatePayload());
    } catch (err) {
      if (isOfflineOrUnavailableError(err)) {
        console.warn('Firestore offline during document update — cached locally.', path);
        return;
      }
      const code = (err as { code?: string })?.code || '';
      if (code !== 'not-found' && code !== 'permission-denied') {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
      try {
        await ensureUserProfileExists(firebaseUser);
        let snap;
        try {
          snap = await getDocFromServer(docRef);
        } catch (snapErr) {
          if (isOfflineOrUnavailableError(snapErr)) {
            console.warn('Firestore offline during document update recovery.', path);
            return;
          }
          snap = await getDoc(docRef);
        }

        if (!snap.exists()) {
          await setDoc(docRef, buildCreatePayload());
          return;
        }

        const serverData = snap.data();
        const hasValidCreatedAt = serverData?.createdAt instanceof Timestamp;
        const fullUpdatePayload = {
          ...buildUpdatePayload(),
          ...(!hasValidCreatedAt ? { createdAt: serverTimestamp() } : {}),
        };

        try {
          await updateDoc(docRef, fullUpdatePayload);
          return;
        } catch (fullUpdateErr) {
          if (isOfflineOrUnavailableError(fullUpdateErr)) {
            console.warn('Firestore offline during full update recovery.', path);
            return;
          }
          const fullCode = (fullUpdateErr as { code?: string })?.code || '';
          if (fullCode !== 'permission-denied') {
            throw fullUpdateErr;
          }
          await deleteDoc(docRef);
          await setDoc(docRef, buildCreatePayload());
          return;
        }
      } catch (recoveryErr) {
        if (isOfflineOrUnavailableError(recoveryErr)) {
          console.warn('Firestore offline during document update recovery.', path);
          return;
        }
        handleFirestoreError(recoveryErr, OperationType.UPDATE, path);
      }
    }
  };

  const persistBatchWithRecovery = async (
    firebaseUser: User,
    commitFn: () => Promise<void>,
    opType: OperationType,
    path: string,
    prepareDependencies?: () => Promise<void>
  ) => {
    try {
      await commitFn();
    } catch (err) {
      if (isOfflineOrUnavailableError(err)) {
        console.warn('Firestore offline during batch write — cached locally.', path);
        return;
      }
      const code = (err as { code?: string })?.code || '';
      if (code !== 'permission-denied' && code !== 'not-found') {
        handleFirestoreError(err, opType, path);
      }
      try {
        await ensureUserProfileExists(firebaseUser);
        if (prepareDependencies) {
          await prepareDependencies();
        }
        await commitFn();
      } catch (recoveryErr) {
        if (isOfflineOrUnavailableError(recoveryErr)) {
          console.warn('Firestore offline during batch recovery.', path);
          return;
        }
        handleFirestoreError(recoveryErr, opType, path);
      }
    }
  };

  const persistDocDeleteSafe = async (docRef: DocumentReference, path: string) => {
    try {
      await deleteDoc(docRef);
    } catch (err) {
      if (isOfflineOrUnavailableError(err)) {
        console.warn('Firestore offline during delete — cached locally.', path);
        return;
      }
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const persistOrderUpdateWithRecovery = async (
    firebaseUser: User,
    mergedOrder: Order,
    payload: Record<string, unknown>,
    path: string
  ) => {
    const uid = firebaseUser.uid;
    const docId = safeId(mergedOrder.id, 'ord');
    const orderRef = doc(db, 'users', uid, 'orders', docId);
    try {
      await updateDoc(orderRef, payload);
    } catch (err) {
      if (isOfflineOrUnavailableError(err)) {
        console.warn('Firestore offline during order update — cached locally.', path);
        return;
      }
      const code = (err as { code?: string })?.code || '';
      if (code !== 'not-found' && code !== 'permission-denied') {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }

      try {
        // 1. Guarantee parent owner profile exists (required by userExists(userId) rule)
        await ensureUserProfileExists(firebaseUser);

        // 2. Inspect server document state for missing doc or legacy non-Timestamp createdAt
        let orderSnap;
        try {
          orderSnap = await getDocFromServer(orderRef);
        } catch {
          orderSnap = await getDoc(orderRef);
        }

        const alignedOrder: Order = { ...mergedOrder, id: docId };

        if (!orderSnap.exists()) {
          await setDoc(orderRef, serializeOrderForFirestore(alignedOrder, uid, true));
          return;
        }

        const serverData = orderSnap.data();
        if (serverData?.status === 'cancelled') {
          return;
        }

        const hasValidCreatedAt = serverData?.createdAt instanceof Timestamp;
        const normalizedOrder: Order = {
          ...alignedOrder,
          id: docId,
          orderNumber:
            typeof serverData?.orderNumber === 'string' && serverData.orderNumber
              ? serverData.orderNumber
              : alignedOrder.orderNumber,
        };
        const fullUpdatePayload = {
          ...serializeOrderForFirestore(normalizedOrder, uid, false),
          ...(!hasValidCreatedAt ? { createdAt: serverTimestamp() } : {}),
        };

        try {
          await updateDoc(orderRef, fullUpdatePayload);
          return;
        } catch (fullUpdateErr) {
          if (isOfflineOrUnavailableError(fullUpdateErr)) {
            console.warn('Firestore offline during full order update recovery.', path);
            return;
          }
          const fullCode = (fullUpdateErr as { code?: string })?.code || '';
          if (fullCode !== 'permission-denied') {
            throw fullUpdateErr;
          }
          // Legacy document has unallowed/corrupted keys on server; cleanly replace with valid schema
          const freshCreatePayload = serializeOrderForFirestore(normalizedOrder, uid, true);
          await deleteDoc(orderRef);
          await setDoc(orderRef, freshCreatePayload);
          return;
        }
      } catch (recoveryErr) {
        if (isOfflineOrUnavailableError(recoveryErr)) {
          console.warn('Firestore offline during order update recovery.', path);
          return;
        }
        handleFirestoreError(recoveryErr, OperationType.UPDATE, path);
      }
    }
  };

  const deleteOrder = (id: string) => {
    const existing = orders.find((o) => o.id === id);
    if (existing && existing.inventoryDeducted && existing.status === 'ready') {
      applyInventoryDeltas(computeBottleDeltas(existing.items, 1));
    }

    setOrders((prev) => prev.filter((ord) => ord.id !== id));
    if (user) {
      const path = `users/${user.uid}/orders/${id}`;
      void persistDocDeleteSafe(doc(db, 'users', user.uid, 'orders', id), path);
    }
  };

  const updateOrderStatus = (id: string, status: OrderStatus) => {
    const existing = orders.find((o) => o.id === id);
    if (!existing) return;
    if (existing.status === 'cancelled') return;

    const wasDeducted = Boolean(existing.inventoryDeducted);
    const shouldDeduct = status === 'ready' || status === 'fulfilled';
    let nextInventoryDeducted = wasDeducted;

    if (!wasDeducted && shouldDeduct) {
      applyInventoryDeltas(computeBottleDeltas(existing.items, -1));
      nextInventoryDeducted = true;
    } else if (wasDeducted && !shouldDeduct) {
      applyInventoryDeltas(computeBottleDeltas(existing.items, 1));
      nextInventoryDeducted = false;
    }

    const nextFulfilledAt =
      status === 'fulfilled'
        ? existing.fulfilledAt || new Date().toISOString()
        : '';

    const mergedOrder: Order = {
      ...existing,
      status,
      inventoryDeducted: nextInventoryDeducted,
      fulfilledAt: nextFulfilledAt || undefined,
    };

    setOrders((prev) => prev.map((ord) => (ord.id === id ? mergedOrder : ord)));

    if (user) {
      const path = `users/${user.uid}/orders/${id}`;
      void persistOrderUpdateWithRecovery(
        user,
        mergedOrder,
        {
          status,
          inventoryDeducted: nextInventoryDeducted,
          fulfilledAt: nextFulfilledAt,
          paymentStatus: existing.paymentStatus,
          updatedAt: serverTimestamp(),
        },
        path
      );
    }
  };

  const batchUpdateOrderStatus = (orderIds: string[], status: OrderStatus) => {
    orderIds.forEach((id) => updateOrderStatus(id, status));
  };

  const fulfillOrder = (id: string) => {
    updateOrderStatus(id, 'fulfilled');
    try {
      confetti({
        particleCount: 80,
        spread: 60,
        origin: { y: 0.7 },
        colors: ['#dc2626', '#f59e0b', '#16a34a', '#d97706'],
      });
    } catch {
      // ignore confetti errors in headless browsers
    }
  };

  const markOrderPaid = (id: string) => {
    const existing = orders.find((o) => o.id === id);
    if (!existing || existing.status === 'cancelled') return;
    const paidAt = new Date().toISOString();
    const mergedOrder: Order = { ...existing, paymentStatus: 'paid', paidAt };
    setOrders((prev) => prev.map((ord) => (ord.id === id ? mergedOrder : ord)));
    if (user) {
      const path = `users/${user.uid}/orders/${id}`;
      void persistOrderUpdateWithRecovery(
        user,
        mergedOrder,
        {
          status: existing.status,
          inventoryDeducted: Boolean(existing.inventoryDeducted),
          fulfilledAt: existing.fulfilledAt || '',
          paymentStatus: 'paid',
          paidAt,
          updatedAt: serverTimestamp(),
        },
        path
      );
    }
  };

  const attachOrderBatchCode = (id: string, batchCode: string) => {
    const existing = orders.find((o) => o.id === id);
    if (!existing || existing.status === 'cancelled') return;
    const cleanCode = trunc(batchCode.trim(), 60);
    const mergedOrder: Order = { ...existing, batchCode: cleanCode || undefined };
    setOrders((prev) => prev.map((ord) => (ord.id === id ? mergedOrder : ord)));
    if (user) {
      const path = `users/${user.uid}/orders/${id}`;
      void persistOrderUpdateWithRecovery(
        user,
        mergedOrder,
        {
          status: existing.status,
          inventoryDeducted: Boolean(existing.inventoryDeducted),
          fulfilledAt: existing.fulfilledAt || '',
          paymentStatus: existing.paymentStatus,
          batchCode: cleanCode,
          updatedAt: serverTimestamp(),
        },
        path
      );
    }
  };

  // Expense Actions
  const addExpense = (expenseData: Omit<Expense, 'id' | 'createdAt'>): Expense => {
    const newId = `exp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const closedMonthsSet = new Set(monthlyCloses.map((mc) => mc.month));
    const dateMonth = expenseData.date?.slice(0, 7);
    const resolvedMonth =
      expenseData.accountingMonth ||
      (isValidMonthKey(dateMonth) && !closedMonthsSet.has(dateMonth) ? dateMonth : activeMonth);
    const newExpense: Expense = {
      ...expenseData,
      id: newId,
      accountingMonth: resolvedMonth,
      createdAt: new Date().toISOString(),
    };
    setExpenses((prev) => [newExpense, ...prev]);

    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/expenses/${newId}`;
      void persistDocCreateWithRecovery(
        user,
        doc(db, 'users', uid, 'expenses', newId),
        () => serializeExpenseForFirestore(newExpense, uid, true),
        path
      );
    }

    return newExpense;
  };

  const updateExpense = (id: string, updates: Partial<Expense>) => {
    const existing = expenses.find((e) => e.id === id);
    if (!existing) return;
    const merged: Expense = { ...existing, ...updates };
    setExpenses((prev) => prev.map((e) => (e.id === id ? merged : e)));

    if (user) {
      const uid = user.uid;
      const docId = safeId(id, 'exp');
      const path = `users/${uid}/expenses/${docId}`;
      const snapshotExp: Expense = { ...merged, id: docId };
      void persistDocUpdateWithRecovery(
        user,
        doc(db, 'users', uid, 'expenses', docId),
        () => serializeExpenseForFirestore(snapshotExp, uid, false),
        () => serializeExpenseForFirestore(snapshotExp, uid, true),
        path
      );
    }
  };

  const deleteExpense = (id: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    if (user) {
      const path = `users/${user.uid}/expenses/${id}`;
      void persistDocDeleteSafe(doc(db, 'users', user.uid, 'expenses', id), path);
    }
  };

  const postDueRecurringExpenses = (forceIds?: string[]): number => {
    const todayIso = new Date().toISOString().split('T')[0];
    const candidates = expenses.filter((e) => {
      if (!e.isRecurring || !e.recurrenceFrequency) return false;
      if (forceIds && forceIds.length > 0) return forceIds.includes(e.id);
      const due = e.nextDueDate || e.date;
      return due <= todayIso;
    });

    if (candidates.length === 0) return 0;

    const newEntries: Expense[] = [];
    const updatedTemplates = new Map<string, Expense>();

    const closedMonthsSet = new Set(monthlyCloses.map((mc) => mc.month));
    candidates.forEach((tpl, idx) => {
      const postDate = forceIds ? todayIso : tpl.nextDueDate || todayIso;
      const freq = tpl.recurrenceFrequency || 'monthly';
      const nextDue = advanceDateIso(postDate, freq);
      const postedId = `exp-${Date.now()}-${idx}`;
      const dateMonth = postDate.slice(0, 7);
      const resolvedMonth =
        isValidMonthKey(dateMonth) && !closedMonthsSet.has(dateMonth) ? dateMonth : activeMonth;
      newEntries.push({
        id: postedId,
        title: tpl.title,
        category: tpl.category,
        amount: tpl.amount,
        date: postDate,
        notes: tpl.notes ? `${tpl.notes} (Recurring ${freq})` : `Recurring ${freq} overhead`,
        isRecurring: false,
        accountingMonth: resolvedMonth,
        createdAt: new Date().toISOString(),
      });
      updatedTemplates.set(tpl.id, { ...tpl, nextDueDate: nextDue });
    });

    setExpenses((prev) => [
      ...newEntries,
      ...prev.map((e) => updatedTemplates.get(e.id) || e),
    ]);

    if (user) {
      const uid = user.uid;
      void persistBatchWithRecovery(
        user,
        async () => {
          const wb = writeBatch(db);
          newEntries.forEach((ne) => {
            wb.set(
              doc(db, 'users', uid, 'expenses', ne.id),
              serializeExpenseForFirestore(ne, uid, true)
            );
          });
          updatedTemplates.forEach((ut) => {
            wb.update(
              doc(db, 'users', uid, 'expenses', safeId(ut.id, 'exp')),
              serializeExpenseForFirestore({ ...ut, id: safeId(ut.id, 'exp') }, uid, false)
            );
          });
          await wb.commit();
        },
        OperationType.WRITE,
        `users/${uid}/expenses`
      );
    }

    return newEntries.length;
  };

  // Auto-post any recurring expense templates flagged autoPost when due
  const autoPostCheckedRef = useRef<string>('');
  useEffect(() => {
    const todayIso = new Date().toISOString().split('T')[0];
    const autoDue = expenses.filter(
      (e) =>
        e.isRecurring &&
        e.autoPost &&
        e.recurrenceFrequency &&
        (e.nextDueDate || e.date) <= todayIso
    );
    if (autoDue.length === 0) return;
    const key = autoDue.map((e) => `${e.id}:${e.nextDueDate || e.date}`).join('|');
    if (autoPostCheckedRef.current === key) return;
    autoPostCheckedRef.current = key;
    postDueRecurringExpenses(autoDue.map((e) => e.id));
  }, [expenses]);

  // Collation Summary of all active orders — expands Tropical Trio Bundles into individual bottles
  const pendingCollation = useMemo(() => {
    const activeOrders = orders.filter(
      (o) => o.status === 'pending' || o.status === 'in_production' || o.status === 'ready'
    );

    const collationMap = new Map<string, CollationSummaryItem>();

    activeOrders.forEach((order) => {
      order.items.forEach((item) => {
        const expanded = expandOrderItemBottles(item);
        const componentCount = expanded.length || 1;
        const revShare = item.subtotal / componentCount;
        const costShare = item.subtotalCost / componentCount;
        const profitShare = item.subtotalProfit / componentCount;

        expanded.forEach((part) => {
          const currentProduct =
            products.find((p) => p.id === part.productId) ??
            products.find((p) => p.name === part.productName && p.bottleSize === item.bottleSize) ??
            products.find((p) => p.name === part.productName);
          const key = currentProduct?.id || part.productId || part.productName;
          const currentStock = currentProduct?.inventoryCount ?? 0;
          const existing = collationMap.get(key);

          // If order is already marked 'ready' and inventory was deducted, don't double-count against current shelf stock deficit
          const needsCookingQty =
            order.status === 'ready' && order.inventoryDeducted ? 0 : part.quantity;

          if (existing) {
            existing.totalBottlesOrdered += part.quantity;
            if (!existing.orderNumbers.includes(order.orderNumber)) {
              existing.orderNumbers.push(order.orderNumber);
              existing.ordersCount += 1;
            }
            existing.totalExpectedRevenue += revShare;
            existing.totalProductionCost += costShare;
            existing.totalExpectedProfit += profitShare;
            // Track un-deducted demand against current shelf stock
            const prevDemand = (existing as CollationSummaryItem & { _uncookedDemand?: number })
              ._uncookedDemand ?? 0;
            const nextDemand = prevDemand + needsCookingQty;
            (existing as CollationSummaryItem & { _uncookedDemand?: number })._uncookedDemand =
              nextDemand;
            existing.stockDeficit = Math.max(0, nextDemand - currentStock);
          } else {
            const entry: CollationSummaryItem & { _uncookedDemand?: number } = {
              productId: key,
              productName: currentProduct?.name || part.productName,
              bottleSize: currentProduct?.bottleSize || item.bottleSize,
              heatLevel: currentProduct?.heatLevel || item.heatLevel,
              totalBottlesOrdered: part.quantity,
              currentStock,
              stockDeficit: Math.max(0, needsCookingQty - currentStock),
              ordersCount: 1,
              orderNumbers: [order.orderNumber],
              totalExpectedRevenue: revShare,
              totalProductionCost: costShare,
              totalExpectedProfit: profitShare,
              _uncookedDemand: needsCookingQty,
            };
            collationMap.set(key, entry);
          }
        });
      });
    });

    return Array.from(collationMap.values()).sort(
      (a, b) => b.totalBottlesOrdered - a.totalBottlesOrdered
    );
  }, [orders, products]);

  // Monthly Close-Off Preview, Close Action & Period Scoping
  const getMonthClosePreview = (
    closingMonthInput?: string,
    nextMonthInput?: string
  ): MonthlyClosePreview => {
    const closingMonth = isValidMonthKey(closingMonthInput) ? closingMonthInput : activeMonth;
    const nextMonth =
      isValidMonthKey(nextMonthInput) && nextMonthInput > closingMonth
        ? nextMonthInput
        : getNextMonthKey(closingMonth);
    const alreadyClosed = monthlyCloses.some((mc) => mc.month === closingMonth);
    const isFirstClose = monthlyCloses.length === 0;

    const carryOverOrders = orders.filter(
      (o) =>
        (o.status === 'pending' || o.status === 'in_production' || o.status === 'ready') &&
        !o.closedInMonthId &&
        getOrderAccountingMonth(o) <= closingMonth
    );

    const closingOrders = orders.filter((o) => {
      if (o.closedInMonthId) return false;
      if (o.status !== 'fulfilled' && o.status !== 'cancelled') return false;
      const m = getOrderAccountingMonth(o);
      return isFirstClose ? m <= closingMonth : m === closingMonth;
    });

    const fulfilledOrders = closingOrders.filter((o) => o.status === 'fulfilled');
    const cancelledOrders = closingOrders.filter((o) => o.status === 'cancelled');

    const closingExpenses = expenses.filter((e) => {
      if (e.closedInMonthId) return false;
      const m = getExpenseAccountingMonth(e);
      return isFirstClose ? m <= closingMonth : m === closingMonth;
    });

    const grossRevenue = Number(
      fulfilledOrders.reduce((sum, o) => sum + o.total, 0).toFixed(2)
    );
    const productionCost = Number(
      fulfilledOrders.reduce((sum, o) => sum + o.totalProductionCost, 0).toFixed(2)
    );
    const grossProfit = Number(
      fulfilledOrders.reduce((sum, o) => sum + o.totalGrossProfit, 0).toFixed(2)
    );
    const totalExpenses = Number(
      closingExpenses.reduce((sum, e) => sum + e.amount, 0).toFixed(2)
    );
    const netProfit = Number((grossProfit - totalExpenses).toFixed(2));
    const profitMarginPercent = grossRevenue > 0 ? (grossProfit / grossRevenue) * 100 : 0;
    const netMarginPercent = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0;
    const bottlesSold = fulfilledOrders.reduce((sum, o) => sum + getOrderBottleCount(o), 0);
    const unpaidFulfilledValue = Number(
      fulfilledOrders
        .filter((o) => o.paymentStatus !== 'paid')
        .reduce((sum, o) => sum + o.total, 0)
        .toFixed(2)
    );
    const carriedOverValue = Number(
      carryOverOrders.reduce((sum, o) => sum + o.total, 0).toFixed(2)
    );

    return {
      closingMonth,
      closingLabel: formatMonthLabel(closingMonth),
      nextMonth,
      nextLabel: formatMonthLabel(nextMonth),
      alreadyClosed,
      fulfilledOrders,
      cancelledOrders,
      carryOverOrders,
      closingExpenses,
      bottlesSold,
      grossRevenue,
      productionCost,
      grossProfit,
      totalExpenses,
      netProfit,
      profitMarginPercent,
      netMarginPercent,
      unpaidFulfilledValue,
      carriedOverValue,
    };
  };

  const persistMonthlyLedgerActiveMonth = (nextActiveMonth: string) => {
    if (!user) return;
    const uid = user.uid;
    const path = `users/${uid}/planning/monthly_ledger`;
    const docRef = doc(db, 'users', uid, 'planning', 'monthly_ledger');
    const updatedAtIso = new Date().toISOString();
    void persistDocUpdateWithRecovery(
      user,
      docRef,
      () => ({
        scenario: 'active',
        payload: { activeMonth: nextActiveMonth },
        updatedAtIso,
        updatedAt: serverTimestamp(),
      }),
      () => ({
        ownerId: uid,
        id: 'monthly_ledger',
        scenario: 'active',
        payload: { activeMonth: nextActiveMonth },
        updatedAtIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      path
    );
  };

  const closeMonth = (options?: {
    targetMonth?: string;
    nextMonth?: string;
    notes?: string;
  }): MonthlyClose | null => {
    const preview = getMonthClosePreview(options?.targetMonth, options?.nextMonth);
    if (preview.alreadyClosed) return null;

    const closeId = safeId(`close-${preview.closingMonth}`, 'close');
    const nowIso = new Date().toISOString();

    const record: MonthlyClose = {
      id: closeId,
      month: preview.closingMonth,
      label: preview.closingLabel,
      nextMonth: preview.nextMonth,
      closedAt: nowIso,
      fulfilledOrdersCount: preview.fulfilledOrders.length,
      cancelledOrdersCount: preview.cancelledOrders.length,
      carriedOverOrdersCount: preview.carryOverOrders.length,
      carriedOverOrderIds: preview.carryOverOrders.map((o) => o.id),
      carriedOverOrderNumbers: preview.carryOverOrders.map((o) => o.orderNumber),
      carriedOverValue: preview.carriedOverValue,
      bottlesSold: preview.bottlesSold,
      grossRevenue: preview.grossRevenue,
      productionCost: preview.productionCost,
      grossProfit: preview.grossProfit,
      totalExpenses: preview.totalExpenses,
      netProfit: preview.netProfit,
      profitMarginPercent: Number(preview.profitMarginPercent.toFixed(2)),
      netMarginPercent: Number(preview.netMarginPercent.toFixed(2)),
      unpaidFulfilledValue: preview.unpaidFulfilledValue,
      expensesCount: preview.closingExpenses.length,
      notes: options?.notes?.trim() || undefined,
    };

    const closingOrderIds = new Set([
      ...preview.fulfilledOrders.map((o) => o.id),
      ...preview.cancelledOrders.map((o) => o.id),
    ]);
    const carryOverIds = new Set(preview.carryOverOrders.map((o) => o.id));
    const closingExpenseIds = new Set(preview.closingExpenses.map((e) => e.id));

    const updatedOrders = orders.map((o) => {
      if (closingOrderIds.has(o.id)) {
        return {
          ...o,
          accountingMonth: preview.closingMonth,
          closedInMonthId: closeId,
        };
      }
      if (carryOverIds.has(o.id)) {
        return {
          ...o,
          accountingMonth: preview.nextMonth,
          carriedOverFrom: preview.closingMonth,
        };
      }
      return o;
    });

    const updatedExpenses = expenses.map((e) => {
      if (closingExpenseIds.has(e.id)) {
        return {
          ...e,
          accountingMonth: preview.closingMonth,
          closedInMonthId: closeId,
        };
      }
      return e;
    });

    setMonthlyCloses((prev) =>
      [record, ...prev.filter((m) => m.id !== closeId)].sort((a, b) =>
        b.month.localeCompare(a.month)
      )
    );
    setOrders(updatedOrders);
    setExpenses(updatedExpenses);
    setActiveMonthState(preview.nextMonth);
    setSelectedPeriod(preview.nextMonth);

    if (user) {
      const uid = user.uid;
      void persistDocCreateWithRecovery(
        user,
        doc(db, 'users', uid, 'monthly_closes', closeId),
        () => serializeMonthlyCloseForFirestore(record, uid, true),
        `users/${uid}/monthly_closes/${closeId}`
      );

      updatedOrders.forEach((ord) => {
        // Cancelled orders are locked by terminal security rules; skip Firestore mutation
        if (ord.status === 'cancelled') return;
        if (closingOrderIds.has(ord.id)) {
          const path = `users/${uid}/orders/${ord.id}`;
          void persistOrderUpdateWithRecovery(
            user,
            ord,
            {
              accountingMonth: preview.closingMonth,
              closedInMonthId: closeId,
              updatedAt: serverTimestamp(),
            },
            path
          );
        } else if (carryOverIds.has(ord.id)) {
          const path = `users/${uid}/orders/${ord.id}`;
          void persistOrderUpdateWithRecovery(
            user,
            ord,
            {
              accountingMonth: preview.nextMonth,
              carriedOverFrom: preview.closingMonth,
              updatedAt: serverTimestamp(),
            },
            path
          );
        }
      });

      const closingExpsToPersist = updatedExpenses.filter((exp) => closingExpenseIds.has(exp.id));
      if (closingExpsToPersist.length > 0) {
        void persistBatchWithRecovery(
          user,
          async () => {
            const expBatch = writeBatch(db);
            closingExpsToPersist.forEach((exp) => {
              expBatch.update(doc(db, 'users', uid, 'expenses', safeId(exp.id, 'exp')), {
                accountingMonth: preview.closingMonth,
                closedInMonthId: closeId,
                updatedAt: serverTimestamp(),
              });
            });
            await expBatch.commit();
          },
          OperationType.UPDATE,
          `users/${uid}/expenses`
        );
      }

      persistMonthlyLedgerActiveMonth(preview.nextMonth);
    }

    return record;
  };

  const reopenLastClosedMonth = (): MonthlyClose | null => {
    if (monthlyCloses.length === 0) return null;
    const sorted = [...monthlyCloses].sort((a, b) => b.month.localeCompare(a.month));
    const latest = sorted[0];

    const carriedSet = new Set(latest.carriedOverOrderIds || []);
    const unlockedOrders = orders.map((o) => {
      if (o.closedInMonthId === latest.id) {
        const next = { ...o };
        delete next.closedInMonthId;
        return next;
      }
      if (
        (carriedSet.has(o.id) || o.carriedOverFrom === latest.month) &&
        o.status !== 'fulfilled' &&
        o.status !== 'cancelled'
      ) {
        const next = { ...o, accountingMonth: latest.month };
        delete next.carriedOverFrom;
        return next;
      }
      return o;
    });

    const unlockedExpenses = expenses.map((e) => {
      if (e.closedInMonthId === latest.id) {
        const next = { ...e };
        delete next.closedInMonthId;
        return next;
      }
      return e;
    });

    setMonthlyCloses((prev) => prev.filter((mc) => mc.id !== latest.id));
    setOrders(unlockedOrders);
    setExpenses(unlockedExpenses);
    setActiveMonthState(latest.month);
    setSelectedPeriod(latest.month);

    if (user) {
      const uid = user.uid;
      void persistDocDeleteSafe(
        doc(db, 'users', uid, 'monthly_closes', latest.id),
        `users/${uid}/monthly_closes/${latest.id}`
      );

      orders.forEach((orig) => {
        if (orig.status === 'cancelled') return;
        const updated = unlockedOrders.find((u) => u.id === orig.id);
        if (!updated) return;
        if (orig.closedInMonthId === latest.id) {
          void persistOrderUpdateWithRecovery(
            user,
            updated,
            {
              closedInMonthId: '',
              updatedAt: serverTimestamp(),
            },
            `users/${uid}/orders/${orig.id}`
          );
        } else if (
          (carriedSet.has(orig.id) || orig.carriedOverFrom === latest.month) &&
          orig.status !== 'fulfilled'
        ) {
          void persistOrderUpdateWithRecovery(
            user,
            updated,
            {
              accountingMonth: latest.month,
              carriedOverFrom: '',
              updatedAt: serverTimestamp(),
            },
            `users/${uid}/orders/${orig.id}`
          );
        }
      });

      const unlockExpsToPersist = expenses.filter((e) => e.closedInMonthId === latest.id);
      if (unlockExpsToPersist.length > 0) {
        void persistBatchWithRecovery(
          user,
          async () => {
            const expBatch = writeBatch(db);
            unlockExpsToPersist.forEach((e) => {
              expBatch.update(doc(db, 'users', uid, 'expenses', safeId(e.id, 'exp')), {
                closedInMonthId: '',
                updatedAt: serverTimestamp(),
              });
            });
            await expBatch.commit();
          },
          OperationType.UPDATE,
          `users/${uid}/expenses`
        );
      }

      persistMonthlyLedgerActiveMonth(latest.month);
    }

    return latest;
  };

  const periodOrders = useMemo(
    () =>
      orders.filter((o) =>
        doesOrderBelongToPeriod(o, selectedPeriod, activeMonth, monthlyCloses)
      ),
    [orders, selectedPeriod, activeMonth, monthlyCloses]
  );

  const periodExpenses = useMemo(
    () =>
      expenses.filter((e) =>
        doesExpenseBelongToPeriod(e, selectedPeriod, activeMonth, monthlyCloses)
      ),
    [expenses, selectedPeriod, activeMonth, monthlyCloses]
  );

  // Period-Scoped Financial & Analytics calculation (resets to $0 when entering a newly opened month!)
  const totalStats = useMemo(() => {
    const matchedClose = monthlyCloses.find((mc) => mc.month === selectedPeriod);
    const fulfilledOrders = periodOrders.filter((o) => o.status === 'fulfilled');
    const pendingOrders = periodOrders.filter(
      (o) => o.status === 'pending' || o.status === 'in_production' || o.status === 'ready'
    );

    const useSnapshotFallback =
      Boolean(matchedClose) &&
      fulfilledOrders.length === 0 &&
      (matchedClose?.fulfilledOrdersCount || 0) > 0;

    const totalRevenueFulfilled = useSnapshotFallback
      ? matchedClose!.grossRevenue
      : fulfilledOrders.reduce((sum, o) => sum + o.total, 0);
    const totalCostFulfilled = useSnapshotFallback
      ? matchedClose!.productionCost
      : fulfilledOrders.reduce((sum, o) => sum + o.totalProductionCost, 0);
    const totalProfitFulfilled = useSnapshotFallback
      ? matchedClose!.grossProfit
      : fulfilledOrders.reduce((sum, o) => sum + o.totalGrossProfit, 0);
    const profitMarginFulfilled =
      totalRevenueFulfilled > 0 ? (totalProfitFulfilled / totalRevenueFulfilled) * 100 : 0;

    const totalExpenses =
      matchedClose && periodExpenses.length === 0 && matchedClose.expensesCount > 0
        ? matchedClose.totalExpenses
        : periodExpenses.reduce((sum, e) => sum + e.amount, 0);
    const netProfit = totalProfitFulfilled - totalExpenses;
    const netMarginPercent =
      totalRevenueFulfilled > 0 ? (netProfit / totalRevenueFulfilled) * 100 : 0;

    const pendingRevenue = pendingOrders.reduce((sum, o) => sum + o.total, 0);
    const pendingCost = pendingOrders.reduce((sum, o) => sum + o.totalProductionCost, 0);
    const pendingExpectedProfit = pendingOrders.reduce((sum, o) => sum + o.totalGrossProfit, 0);
    const pendingBottlesCount = pendingOrders.reduce(
      (sum, o) => sum + getOrderBottleCount(o),
      0
    );

    const inventoryTotalBottles = products.reduce((sum, p) => sum + p.inventoryCount, 0);
    const inventoryTotalValue = products.reduce(
      (sum, p) => sum + p.inventoryCount * p.retailPrice,
      0
    );

    return {
      totalRevenueFulfilled,
      totalCostFulfilled,
      totalProfitFulfilled,
      profitMarginFulfilled,
      totalExpenses,
      netProfit,
      netMarginPercent,
      pendingOrdersCount: pendingOrders.length,
      pendingRevenue,
      pendingCost,
      pendingExpectedProfit,
      pendingBottlesCount,
      totalOrdersCount: periodOrders.length,
      fulfilledOrdersCount: useSnapshotFallback
        ? matchedClose!.fulfilledOrdersCount
        : fulfilledOrders.length,
      inventoryTotalValue,
      inventoryTotalBottles,
    };
  }, [periodOrders, periodExpenses, products, monthlyCloses, selectedPeriod]);

  const resetToDefaultData = () => {
    const currMonth = getCurrentMonthKey();
    setProducts(INITIAL_PRODUCTS);
    setCustomers(INITIAL_CUSTOMERS);
    setOrders(INITIAL_ORDERS);
    setBatches([]);
    setExpenses([]);
    setSupplies(INITIAL_SUPPLIES);
    setMonthlyCloses([]);
    setActiveMonthState(currMonth);
    setSelectedPeriod(currMonth);
    localStorage.removeItem(STORAGE_KEYS.PRODUCTS);
    localStorage.removeItem(STORAGE_KEYS.CUSTOMERS);
    localStorage.removeItem(STORAGE_KEYS.ORDERS);
    localStorage.removeItem(STORAGE_KEYS.BATCHES);
    localStorage.removeItem(STORAGE_KEYS.EXPENSES);
    localStorage.removeItem(STORAGE_KEYS.SUPPLIES);
    localStorage.removeItem(STORAGE_KEYS.MONTHLY_CLOSES);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_MONTH);
    localStorage.removeItem('reneas_artisanal_products_v1');
    localStorage.removeItem('reneas_artisanal_customers_v1');
    localStorage.removeItem('reneas_artisanal_orders_v1');

    if (user) {
      pushWorkspaceToFirestore(user.uid, {
        products: INITIAL_PRODUCTS,
        customers: INITIAL_CUSTOMERS,
        orders: INITIAL_ORDERS,
        batches: [],
        expenses: [],
        supplies: INITIAL_SUPPLIES,
        monthlyCloses: [],
        activeMonth: currMonth,
      });
    }
  };

  const exportDataJSON = () => {
    const data = {
      brand: "Renee's Artisanal",
      exportDate: new Date().toISOString(),
      activeMonth,
      monthlyCloses,
      products,
      customers,
      orders,
      batches,
      expenses,
      supplies,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `renees-artisanal-backup-${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const importDataJSON = (jsonString: string): boolean => {
    try {
      const parsed = JSON.parse(jsonString);
      const nextProducts = Array.isArray(parsed.products) ? parsed.products : products;
      const nextCustomers = Array.isArray(parsed.customers) ? parsed.customers : customers;
      const nextOrders = Array.isArray(parsed.orders) ? parsed.orders : orders;
      const nextBatches = Array.isArray(parsed.batches) ? parsed.batches : batches;
      const nextExpenses = Array.isArray(parsed.expenses) ? parsed.expenses : expenses;
      const nextSupplies = Array.isArray(parsed.supplies) ? parsed.supplies : supplies;
      const nextCloses = Array.isArray(parsed.monthlyCloses)
        ? parsed.monthlyCloses
        : monthlyCloses;
      const nextActiveMonth = isValidMonthKey(parsed.activeMonth)
        ? parsed.activeMonth
        : activeMonth;

      setProducts(nextProducts);
      setCustomers(nextCustomers);
      setOrders(nextOrders);
      setBatches(nextBatches);
      setExpenses(nextExpenses);
      setSupplies(nextSupplies);
      setMonthlyCloses(nextCloses);
      setActiveMonthState(nextActiveMonth);
      setSelectedPeriod(nextActiveMonth);

      if (user) {
        pushWorkspaceToFirestore(user.uid, {
          products: nextProducts,
          customers: nextCustomers,
          orders: nextOrders,
          batches: nextBatches,
          expenses: nextExpenses,
          supplies: nextSupplies,
          monthlyCloses: nextCloses,
          activeMonth: nextActiveMonth,
        });
      }
      return true;
    } catch (err) {
      console.error('Import failed', err);
      return false;
    }
  };

  return (
    <AppContext.Provider
      value={{
        products,
        customers,
        orders,
        batches,
        expenses,
        supplies,
        activeTab,
        setActiveTab,
        user,
        authLoading,
        syncStatus,
        syncError,
        lastSyncedAt,
        signInWithGoogle,
        signOutUser,
        uploadLocalToCloud,
        cloudPlanningConfigs,
        savePlanningConfig,
        addProduct,
        updateProduct,
        batchUpdateProductCosts,
        deleteProduct,
        adjustStock,
        addSupply,
        updateSupply,
        deleteSupply,
        adjustSupplyStock,
        logBatch,
        deleteBatch,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        addOrder,
        updateOrder,
        deleteOrder,
        updateOrderStatus,
        batchUpdateOrderStatus,
        fulfillOrder,
        markOrderPaid,
        attachOrderBatchCode,
        addExpense,
        updateExpense,
        deleteExpense,
        postDueRecurringExpenses,
        pendingCollation,
        monthlyCloses,
        activeMonth,
        selectedPeriod,
        setSelectedPeriod,
        periodOrders,
        periodExpenses,
        isMonthlyCloseModalOpen,
        setIsMonthlyCloseModalOpen,
        getMonthClosePreview,
        closeMonth,
        reopenLastClosedMonth,
        totalStats,
        isNewOrderModalOpen,
        setIsNewOrderModalOpen,
        preselectedCustomerId,
        setPreselectedCustomerId,
        preselectedProductId,
        setPreselectedProductId,
        openNewOrderForCustomer,
        openNewOrderForProduct,
        scannedStockProductId,
        setScannedStockProductId,
        isNewProductModalOpen,
        setIsNewProductModalOpen,
        isNewCustomerModalOpen,
        setIsNewCustomerModalOpen,
        logBatchModalState,
        openLogBatchModal,
        closeLogBatchModal,
        viewingInvoiceOrder,
        setViewingInvoiceOrder,
        editingProduct,
        setEditingProduct,
        editingOrder,
        setEditingOrder,
        resetToDefaultData,
        exportDataJSON,
        importDataJSON,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
