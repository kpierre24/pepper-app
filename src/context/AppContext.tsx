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
  Customer,
  Order,
  OrderItem,
  OrderStatus,
  CollationSummaryItem,
  ActiveTab,
  ProductionBatch,
  Expense,
} from '../types';
import {
  INITIAL_PRODUCTS,
  INITIAL_CUSTOMERS,
  INITIAL_ORDERS,
  OFFERING_250ML_PRODUCTS,
} from '../data/seedData';
import confetti from 'canvas-confetti';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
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
}

interface AppContextType {
  products: Product[];
  customers: Customer[];
  orders: Order[];
  batches: ProductionBatch[];
  expenses: Expense[];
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

  // Product CRUD
  addProduct: (product: Omit<Product, 'id'>) => Product;
  updateProduct: (id: string, updates: Partial<Product>) => void;
  deleteProduct: (id: string) => void;
  adjustStock: (id: string, delta: number) => void;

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

  // Expense CRUD
  addExpense: (expense: Omit<Expense, 'id' | 'createdAt'>) => Expense;
  updateExpense: (id: string, updates: Partial<Expense>) => void;
  deleteExpense: (id: string) => void;

  // Collation & Analytics
  pendingCollation: CollationSummaryItem[];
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
    inventoryTotalValue: number;
    inventoryTotalBottles: number;
  };

  // UI Modals helper
  isNewOrderModalOpen: boolean;
  setIsNewOrderModalOpen: (open: boolean) => void;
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
};

const safeId = (raw: string, prefix: string): string => {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `${prefix}-${Date.now()}`;
};

const trunc = (val: string | undefined, maxLen: number): string => {
  if (!val) return '';
  return val.slice(0, maxLen);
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

const serializeOrderItemForFirestore = (item: OrderItem) => {
  const base: Record<string, unknown> = {
    productId: trunc(item.productId, 128) || 'prod-custom',
    productName: trunc(item.productName, 140) || 'Sauce',
    bottleSize: trunc(item.bottleSize, 40) || '125 ml (4.2 fl oz)',
    heatLevel: Math.min(5, Math.max(1, Number(item.heatLevel) || 3)),
    quantity: Math.max(1, Number(item.quantity) || 1),
    unitPrice: Math.max(0, Number(item.unitPrice) || 0),
    unitProductionCost: Math.max(0, Number(item.unitProductionCost) || 0),
    subtotal: Math.max(0, Number(item.subtotal) || 0),
    subtotalCost: Math.max(0, Number(item.subtotalCost) || 0),
    subtotalProfit: Number(item.subtotalProfit) || 0,
  };
  if (item.isBundle) {
    base.isBundle = true;
  }
  if (item.bundleComponents && item.bundleComponents.length > 0) {
    base.bundleComponents = item.bundleComponents.slice(0, 10).map((bc) => ({
      productId: trunc(bc.productId, 128),
      productName: trunc(bc.productName, 120),
      quantityPerBundle: Math.max(1, Number(bc.quantityPerBundle) || 1),
    }));
  }
  return base;
};

const serializeOrderForFirestore = (o: Order, uid: string, isNew: boolean) => ({
  ownerId: uid,
  id: safeId(o.id, 'ord'),
  orderNumber: trunc(o.orderNumber, 40) || `RA-${Date.now()}`,
  customerId: trunc(o.customerId, 128) || 'cust-walkin',
  customerName: trunc(o.customerName, 140) || 'Customer',
  customerPhone: trunc(o.customerPhone, 40),
  customerEmail: trunc(o.customerEmail, 200),
  deliveryAddress: trunc(o.deliveryAddress, 300),
  deliveryMethod: o.deliveryMethod,
  items: o.items.slice(0, 50).map(serializeOrderItemForFirestore),
  subtotal: Math.max(0, Number(o.subtotal) || 0),
  discount: Math.max(0, Number(o.discount) || 0),
  deliveryFee: Math.max(0, Number(o.deliveryFee) || 0),
  tax: Math.max(0, Number(o.tax) || 0),
  total: Math.max(0, Number(o.total) || 0),
  totalProductionCost: Math.max(0, Number(o.totalProductionCost) || 0),
  totalGrossProfit: Number(o.totalGrossProfit) || 0,
  profitMarginPercent: Number(o.profitMarginPercent) || 0,
  status: o.status,
  paymentStatus: o.paymentStatus,
  inventoryDeducted: Boolean(o.inventoryDeducted),
  notes: trunc(o.notes, 600),
  dueDate: trunc(o.dueDate, 40),
  fulfilledAt: trunc(o.fulfilledAt, 60),
  ...(isNew ? { createdAtIso: trunc(o.createdAt, 60), createdAt: serverTimestamp() } : {}),
  updatedAt: serverTimestamp(),
});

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
  ...(isNew ? { createdAt: serverTimestamp() } : {}),
  updatedAt: serverTimestamp(),
});

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
      if (!saved) return INITIAL_PRODUCTS;
      const parsed: Product[] = JSON.parse(saved);
      const has250ml = parsed.some((p) => p.bottleSize?.includes('250 ml'));
      const migratedFlag = localStorage.getItem('reneas_artisanal_250ml_migrated_v1');
      if (!has250ml && !migratedFlag) {
        localStorage.setItem('reneas_artisanal_250ml_migrated_v1', '1');
        const existingIds = new Set(parsed.map((p) => p.id));
        const additions = OFFERING_250ML_PRODUCTS.filter((p) => !existingIds.has(p.id));
        return [...parsed, ...additions];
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

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  // Auth & Cloud Sync States
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Refs to keep latest local arrays available for initial cloud migration
  const latestDataRef = useRef({ products, customers, orders, batches, expenses });
  latestDataRef.current = { products, customers, orders, batches, expenses };

  // Modal states
  const [isNewOrderModalOpen, setIsNewOrderModalOpen] = useState(false);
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

  // Helper to upload local workspace to user's Firestore account
  const pushWorkspaceToFirestore = async (
    uid: string,
    data: {
      products: Product[];
      customers: Customer[];
      orders: Order[];
      batches: ProductionBatch[];
      expenses: Expense[];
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

    try {
      await batch.commit();
    } catch (error) {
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

      try {
        // Ensure owner user profile exists
        const userRef = doc(db, 'users', uid);
        let userSnap;
        try {
          userSnap = await getDoc(userRef);
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `users/${uid}`);
        }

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
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
          }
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
          handleFirestoreError(error, OperationType.LIST, `users/${uid}/products`);
        }

        if (existingProdsSnap.empty) {
          await pushWorkspaceToFirestore(uid, latestDataRef.current);
        } else {
          const cloudFlagKey = `reneas_artisanal_250ml_cloud_${uid}`;
          const hasCloud250ml = existingProdsSnap.docs.some((d) =>
            String(d.data().bottleSize || '').includes('250 ml')
          );
          if (!hasCloud250ml && !localStorage.getItem(cloudFlagKey)) {
            const batch250 = writeBatch(db);
            const existingIds = new Set(existingProdsSnap.docs.map((d) => d.id));
            OFFERING_250ML_PRODUCTS.forEach((p) => {
              const id = safeId(p.id, 'prod');
              if (!existingIds.has(id)) {
                batch250.set(
                  doc(db, 'users', uid, 'products', id),
                  serializeProductForFirestore({ ...p, id }, uid, true)
                );
              }
            });
            try {
              await batch250.commit();
              localStorage.setItem(cloudFlagKey, '1');
            } catch (error) {
              handleFirestoreError(error, OperationType.WRITE, `users/${uid}/products`);
            }
          }
        }

        // Attach live onSnapshot listeners for all 5 collections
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
            setLastSyncedAt(new Date().toISOString());
          },
          (error) => {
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
                  createdAt: data.createdAtIso || tsIso,
                };
              })
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
            setOrders(list);
          },
          (error) => {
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
                  createdAt: tsIso,
                };
              })
              .sort((a, b) => b.date.localeCompare(a.date));
            setExpenses(list);
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, `users/${uid}/expenses`);
          }
        );

        unsubs = [productsUnsub, customersUnsub, ordersUnsub, batchesUnsub, expensesUnsub];
      } catch (err) {
        console.error('Firebase workspace sync error', err);
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to sync with Firebase');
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
          const path = `users/${user.uid}/products/${p.id}`;
          updateDoc(doc(db, 'users', user.uid, 'products', p.id), {
            inventoryCount: nextCount,
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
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
      const path = `users/${user.uid}/products/${newId}`;
      setDoc(
        doc(db, 'users', user.uid, 'products', newId),
        serializeProductForFirestore(newProduct, user.uid, true)
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));
    }
    return newProduct;
  };

  const updateProduct = (id: string, updates: Partial<Product>) => {
    let mergedProduct: Product | null = null;
    setProducts((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const updated = { ...item, ...updates };
          if (updates.costBreakdown) {
            const cb = updates.costBreakdown;
            updated.productionCost = Number(
              (
                cb.peppers +
                cb.bottleAndCap +
                cb.label +
                cb.vinegarAndSpices +
                cb.laborAndOverhead
              ).toFixed(2)
            );
          }
          mergedProduct = updated;
          return updated;
        }
        return item;
      })
    );

    if (user && mergedProduct) {
      const path = `users/${user.uid}/products/${id}`;
      const payload = serializeProductForFirestore(mergedProduct, user.uid, false);
      updateDoc(doc(db, 'users', user.uid, 'products', id), payload).catch((err) =>
        handleFirestoreError(err, OperationType.UPDATE, path)
      );
    }
  };

  const deleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
    if (user) {
      const path = `users/${user.uid}/products/${id}`;
      deleteDoc(doc(db, 'users', user.uid, 'products', id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, path)
      );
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
      const path = `users/${user.uid}/products/${id}`;
      updateDoc(doc(db, 'users', user.uid, 'products', id), {
        inventoryCount: newCount,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
    }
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

    if (user) {
      const wb = writeBatch(db);
      wb.set(
        doc(db, 'users', user.uid, 'batches', batchId),
        serializeBatchForFirestore(newBatch, user.uid, true)
      );
      if (input.updateProductCost) {
        wb.update(
          doc(db, 'users', user.uid, 'products', prod.id),
          serializeProductForFirestore(updatedProduct, user.uid, false)
        );
      } else {
        wb.update(doc(db, 'users', user.uid, 'products', prod.id), {
          inventoryCount: nextInventory,
          updatedAt: serverTimestamp(),
        });
      }
      wb.commit().catch((err) =>
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/batches/${batchId}`)
      );
    }

    return newBatch;
  };

  const deleteBatch = (id: string) => {
    setBatches((prev) => prev.filter((b) => b.id !== id));
    if (user) {
      const path = `users/${user.uid}/batches/${id}`;
      deleteDoc(doc(db, 'users', user.uid, 'batches', id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, path)
      );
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
      const path = `users/${user.uid}/customers/${newId}`;
      setDoc(
        doc(db, 'users', user.uid, 'customers', newId),
        serializeCustomerForFirestore(newCustomer, user.uid, true)
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));
    }

    return newCustomer;
  };

  const updateCustomer = (id: string, updates: Partial<Customer>) => {
    const existing = customers.find((c) => c.id === id);
    if (!existing) return;
    const merged = { ...existing, ...updates };
    setCustomers((prev) => prev.map((c) => (c.id === id ? merged : c)));

    if (user) {
      const path = `users/${user.uid}/customers/${id}`;
      updateDoc(
        doc(db, 'users', user.uid, 'customers', id),
        serializeCustomerForFirestore(merged, user.uid, false)
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
    }
  };

  const deleteCustomer = (id: string) => {
    setCustomers((prev) => prev.filter((c) => c.id !== id));
    if (user) {
      const path = `users/${user.uid}/customers/${id}`;
      deleteDoc(doc(db, 'users', user.uid, 'customers', id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, path)
      );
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
        const path = `users/${user.uid}/customers/${existing.id}`;
        updateDoc(
          doc(db, 'users', user.uid, 'customers', existing.id),
          serializeCustomerForFirestore(updatedCustomer, user.uid, false)
        ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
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
      const path = `users/${user.uid}/customers/${newId}`;
      setDoc(
        doc(db, 'users', user.uid, 'customers', newId),
        serializeCustomerForFirestore(newCust, user.uid, true)
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));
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
      const match = o.orderNumber.match(/RA-(\d+)/);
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
      const path = `users/${user.uid}/orders/${newId}`;
      setDoc(
        doc(db, 'users', user.uid, 'orders', newId),
        serializeOrderForFirestore(newOrder, user.uid, true)
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));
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
      updateDoc(
        doc(db, 'users', user.uid, 'orders', id),
        serializeOrderForFirestore(mergedOrder, user.uid, false)
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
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
      deleteDoc(doc(db, 'users', user.uid, 'orders', id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, path)
      );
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

    setOrders((prev) =>
      prev.map((ord) =>
        ord.id === id
          ? {
              ...ord,
              status,
              inventoryDeducted: nextInventoryDeducted,
              fulfilledAt: nextFulfilledAt || undefined,
            }
          : ord
      )
    );

    if (user) {
      const path = `users/${user.uid}/orders/${id}`;
      updateDoc(doc(db, 'users', user.uid, 'orders', id), {
        status,
        inventoryDeducted: nextInventoryDeducted,
        fulfilledAt: nextFulfilledAt,
        paymentStatus: existing.paymentStatus,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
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

  // Expense Actions
  const addExpense = (expenseData: Omit<Expense, 'id' | 'createdAt'>): Expense => {
    const newId = `exp-${Date.now()}`;
    const newExpense: Expense = {
      ...expenseData,
      id: newId,
      createdAt: new Date().toISOString(),
    };
    setExpenses((prev) => [newExpense, ...prev]);

    if (user) {
      const path = `users/${user.uid}/expenses/${newId}`;
      setDoc(
        doc(db, 'users', user.uid, 'expenses', newId),
        serializeExpenseForFirestore(newExpense, user.uid, true)
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));
    }

    return newExpense;
  };

  const updateExpense = (id: string, updates: Partial<Expense>) => {
    const existing = expenses.find((e) => e.id === id);
    if (!existing) return;
    const merged: Expense = { ...existing, ...updates };
    setExpenses((prev) => prev.map((e) => (e.id === id ? merged : e)));

    if (user) {
      const path = `users/${user.uid}/expenses/${id}`;
      updateDoc(
        doc(db, 'users', user.uid, 'expenses', id),
        serializeExpenseForFirestore(merged, user.uid, false)
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
    }
  };

  const deleteExpense = (id: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    if (user) {
      const path = `users/${user.uid}/expenses/${id}`;
      deleteDoc(doc(db, 'users', user.uid, 'expenses', id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, path)
      );
    }
  };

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

  // Overall Financial & Analytics calculation
  const totalStats = useMemo(() => {
    const fulfilledOrders = orders.filter((o) => o.status === 'fulfilled');
    const pendingOrders = orders.filter(
      (o) => o.status === 'pending' || o.status === 'in_production' || o.status === 'ready'
    );

    const totalRevenueFulfilled = fulfilledOrders.reduce((sum, o) => sum + o.total, 0);
    const totalCostFulfilled = fulfilledOrders.reduce((sum, o) => sum + o.totalProductionCost, 0);
    const totalProfitFulfilled = fulfilledOrders.reduce((sum, o) => sum + o.totalGrossProfit, 0);
    const profitMarginFulfilled =
      totalRevenueFulfilled > 0 ? (totalProfitFulfilled / totalRevenueFulfilled) * 100 : 0;

    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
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
      totalOrdersCount: orders.length,
      inventoryTotalValue,
      inventoryTotalBottles,
    };
  }, [orders, products, expenses]);

  const resetToDefaultData = () => {
    setProducts(INITIAL_PRODUCTS);
    setCustomers(INITIAL_CUSTOMERS);
    setOrders(INITIAL_ORDERS);
    setBatches([]);
    setExpenses([]);
    localStorage.removeItem(STORAGE_KEYS.PRODUCTS);
    localStorage.removeItem(STORAGE_KEYS.CUSTOMERS);
    localStorage.removeItem(STORAGE_KEYS.ORDERS);
    localStorage.removeItem(STORAGE_KEYS.BATCHES);
    localStorage.removeItem(STORAGE_KEYS.EXPENSES);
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
      });
    }
  };

  const exportDataJSON = () => {
    const data = {
      brand: "Renee's Artisanal",
      exportDate: new Date().toISOString(),
      products,
      customers,
      orders,
      batches,
      expenses,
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

      setProducts(nextProducts);
      setCustomers(nextCustomers);
      setOrders(nextOrders);
      setBatches(nextBatches);
      setExpenses(nextExpenses);

      if (user) {
        pushWorkspaceToFirestore(user.uid, {
          products: nextProducts,
          customers: nextCustomers,
          orders: nextOrders,
          batches: nextBatches,
          expenses: nextExpenses,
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
        addProduct,
        updateProduct,
        deleteProduct,
        adjustStock,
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
        addExpense,
        updateExpense,
        deleteExpense,
        pendingCollation,
        totalStats,
        isNewOrderModalOpen,
        setIsNewOrderModalOpen,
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
