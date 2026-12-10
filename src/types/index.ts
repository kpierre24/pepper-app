export type HeatLevel = 1 | 2 | 3 | 4 | 5;

export type BottleSize =
  | '125 ml (4.2 fl oz)'
  | '200 ml (6.8 fl oz)'
  | '500 ml (16.9 fl oz)'
  | '5 oz (148ml)'
  | '10 oz (296ml)'
  | '16 oz (473ml)'
  | '1 Gallon (3.78L)';

export interface CostBreakdown {
  peppers: number; // fresh Scotch Bonnet peppers
  bottleAndCap: number; // glass bottle, cap, dripper orifice insert, seal
  label: number; // premium vinyl label
  vinegarAndSpices: number; // ginger / pineapple / coconut, spices, vinegar, garlic
  laborAndOverhead: number; // artisan prep, bottling, sanitizing, energy
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  subtitle?: string; // e.g. "Scotch Bonnet Pepper Sauce"
  flavorProfile?: string; // e.g. "Bold • Aromatic • Fiery"
  description: string;
  heatLevel: HeatLevel;
  bottleSize: BottleSize;
  costBreakdown: CostBreakdown;
  productionCost: number; // sum of costBreakdown
  retailPrice: number; // retail selling price ($15 / $25 / $45)
  wholesalePrice: number; // wholesale price
  inventoryCount: number; // current bottles in stock
  minStockAlert: number; // restock threshold
  status: 'active' | 'seasonal' | 'archived';
  category: 'hot_sauce' | 'extra_hot' | 'mild_seasoning' | 'fruit_fusion' | 'limited_reserve';
  image?: string;
  origin?: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  type: 'retail' | 'wholesale' | 'subscriber' | 'market_stall';
  notes?: string;
  createdAt: string;
}

export interface BundleComponent {
  productId: string;
  productName: string;
  quantityPerBundle: number;
  batchCode?: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  bottleSize: BottleSize;
  heatLevel: HeatLevel;
  quantity: number;
  unitPrice: number;
  unitProductionCost: number;
  subtotal: number;
  subtotalCost: number;
  subtotalProfit: number;
  batchCode?: string;
  isBundle?: boolean;
  bundleComponents?: BundleComponent[];
}

export type OrderStatus = 'pending' | 'in_production' | 'ready' | 'fulfilled' | 'cancelled';
export type PaymentStatus = 'paid' | 'pending' | 'cod';
export type DeliveryMethod = 'pickup' | 'local_delivery' | 'shipping' | 'market_pickup';

export interface Order {
  id: string;
  orderNumber: string; // e.g. "RA-2026-081"
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  deliveryAddress: string;
  deliveryMethod: DeliveryMethod;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  tax: number;
  total: number;
  totalProductionCost: number;
  totalGrossProfit: number;
  profitMarginPercent: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  inventoryDeducted?: boolean;
  notes?: string;
  createdAt: string;
  fulfilledAt?: string;
  dueDate?: string;
  batchCode?: string;
  paidAt?: string;
  tags?: string[];
  accountingMonth?: string; // YYYY-MM billing/evaluation month
  carriedOverFrom?: string; // YYYY-MM source month if carried over unfulfilled
  closedInMonthId?: string; // MonthlyClose ID if locked into a closed month
}

export interface CollationSummaryItem {
  productId: string;
  productName: string;
  bottleSize: BottleSize;
  heatLevel: HeatLevel;
  totalBottlesOrdered: number;
  currentStock: number;
  stockDeficit: number; // how many need to be cooked / bottled
  ordersCount: number;
  orderNumbers: string[];
  totalExpectedRevenue: number;
  totalProductionCost: number;
  totalExpectedProfit: number;
}

export interface ProductionBatch {
  id: string;
  productId: string;
  productName: string;
  batchCode: string; // e.g. "GF-261115-01"
  quantityCooked: number;
  actualBatchCost: number;
  unitCost: number;
  cookedDate: string;
  bestByDate: string;
  notes?: string;
  createdAt?: string;
}

export type ExpenseCategory =
  | 'ingredients_bulk'
  | 'packaging_labels'
  | 'market_fees'
  | 'delivery_fuel'
  | 'kitchen_utilities'
  | 'marketing'
  | 'other';

export interface Expense {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  notes?: string;
  isRecurring?: boolean;
  recurrenceFrequency?: 'weekly' | 'monthly';
  nextDueDate?: string;
  autoPost?: boolean;
  createdAt?: string;
  accountingMonth?: string; // YYYY-MM billing/evaluation month
  closedInMonthId?: string; // MonthlyClose ID if locked into a closed month
}

export type SupplyCategory = 'bottles' | 'caps_seals' | 'labels' | 'ingredients';

export interface SupplyItem {
  id: string;
  name: string;
  category: SupplyCategory;
  bottleSizeTag?: string;
  stockCount: number;
  minStockAlert: number;
  unit: string;
  unitCost: number;
  supplier?: string;
  notes?: string;
}

export interface MonthlyClose {
  id: string; // e.g. "close-2026-11"
  month: string; // YYYY-MM e.g. "2026-11"
  label: string; // e.g. "November 2026"
  nextMonth: string; // YYYY-MM e.g. "2026-12"
  closedAt: string; // ISO timestamp
  fulfilledOrdersCount: number;
  cancelledOrdersCount: number;
  carriedOverOrdersCount: number;
  carriedOverOrderIds: string[];
  carriedOverOrderNumbers: string[];
  carriedOverValue: number;
  bottlesSold: number;
  grossRevenue: number;
  productionCost: number;
  grossProfit: number;
  totalExpenses: number;
  netProfit: number;
  profitMarginPercent: number;
  netMarginPercent: number;
  unpaidFulfilledValue: number;
  expensesCount: number;
  notes?: string;
}

export type PlanningConfigId = 'income_forecast' | 'cashflow_3yr' | 'monthly_ledger';

export type ActiveTab =
  | 'overview'
  | 'collate'
  | 'orders'
  | 'products'
  | 'customers'
  | 'expenses'
  | 'pricing_calc'
  | 'forecast'
  | 'cashflow';
