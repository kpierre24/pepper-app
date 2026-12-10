import { Order, OrderItem, ProductionBatch } from '../types';

export interface BatchAvailability {
  batch: ProductionBatch;
  allocatedBottles: number;
  remainingBottles: number;
  isExpired: boolean;
}

/**
 * Computes estimated remaining bottles for each batch of a given product
 * by subtracting quantities already assigned to non-cancelled orders.
 * Sorted oldest-first (FIFO) by cookedDate, then bestByDate.
 */
export function getProductBatchesFifo(
  productId: string,
  batches: ProductionBatch[],
  orders: Order[],
  options?: {
    excludeOrderId?: string;
    todayIso?: string;
  }
): BatchAvailability[] {
  const todayIso = options?.todayIso || new Date().toISOString().split('T')[0];
  const excludeOrderId = options?.excludeOrderId;

  const productBatches = batches.filter((b) => b.productId === productId);
  if (productBatches.length === 0) return [];

  const allocatedByCode = new Map<string, number>();

  orders.forEach((ord) => {
    if (ord.status === 'cancelled') return;
    if (excludeOrderId && ord.id === excludeOrderId) return;

    ord.items.forEach((item) => {
      if (item.isBundle && item.bundleComponents && item.bundleComponents.length > 0) {
        item.bundleComponents.forEach((bc) => {
          if (bc.productId !== productId) return;
          const code = (bc.batchCode || item.batchCode || ord.batchCode || '').trim();
          if (!code) return;
          allocatedByCode.set(
            code,
            (allocatedByCode.get(code) || 0) + item.quantity * bc.quantityPerBundle
          );
        });
      } else if (item.productId === productId) {
        const code = (item.batchCode || ord.batchCode || '').trim();
        if (!code) return;
        allocatedByCode.set(code, (allocatedByCode.get(code) || 0) + item.quantity);
      }
    });
  });

  return productBatches
    .map((batch) => {
      const allocated = allocatedByCode.get(batch.batchCode.trim()) || 0;
      const remaining = Math.max(0, batch.quantityCooked - allocated);
      const isExpired = Boolean(batch.bestByDate && batch.bestByDate < todayIso);
      return {
        batch,
        allocatedBottles: allocated,
        remainingBottles: remaining,
        isExpired,
      };
    })
    .sort((a, b) => {
      // Unexpired batches always precede expired ones
      if (a.isExpired !== b.isExpired) return a.isExpired ? 1 : -1;
      // Oldest cookedDate first (FIFO)
      const cookCmp = a.batch.cookedDate.localeCompare(b.batch.cookedDate);
      if (cookCmp !== 0) return cookCmp;
      // Tie-break by earliest bestByDate, then batchCode
      const bestCmp = a.batch.bestByDate.localeCompare(b.batch.bestByDate);
      if (bestCmp !== 0) return bestCmp;
      return a.batch.batchCode.localeCompare(b.batch.batchCode);
    });
}

/**
 * Picks the best FIFO batch for a product:
 * 1. Oldest unexpired batch with remainingBottles > 0
 * 2. Fallback: oldest unexpired batch (even if estimated remaining is 0)
 * 3. Fallback: oldest batch overall
 */
export function suggestFifoBatchForProduct(
  productId: string,
  batches: ProductionBatch[],
  orders: Order[],
  options?: {
    excludeOrderId?: string;
    todayIso?: string;
  }
): BatchAvailability | null {
  const sorted = getProductBatchesFifo(productId, batches, orders, options);
  if (sorted.length === 0) return null;

  return (
    sorted.find((b) => !b.isExpired && b.remainingBottles > 0) ??
    sorted.find((b) => !b.isExpired) ??
    sorted[0]
  );
}

/**
 * Populates missing per-item (and per-bundle-component) lot codes using FIFO batches.
 * Leaves any already-assigned lot code intact unless `overwrite` is true.
 */
export function applyFifoLotsToItems(
  items: OrderItem[],
  batches: ProductionBatch[],
  orders: Order[],
  options?: {
    excludeOrderId?: string;
    overwrite?: boolean;
  }
): OrderItem[] {
  const overwrite = Boolean(options?.overwrite);

  return items.map((item) => {
    if (item.isBundle && item.bundleComponents && item.bundleComponents.length > 0) {
      const nextComponents = item.bundleComponents.map((bc) => {
        if (!overwrite && bc.batchCode && bc.batchCode.trim()) return bc;
        const suggested = suggestFifoBatchForProduct(bc.productId, batches, orders, options);
        return suggested ? { ...bc, batchCode: suggested.batch.batchCode } : bc;
      });
      const distinctCodes = Array.from(
        new Set(nextComponents.map((c) => c.batchCode?.trim()).filter(Boolean) as string[])
      );
      return {
        ...item,
        bundleComponents: nextComponents,
        batchCode:
          !overwrite && item.batchCode?.trim()
            ? item.batchCode
            : distinctCodes.length === 1
            ? distinctCodes[0]
            : item.batchCode,
      };
    }

    if (!overwrite && item.batchCode && item.batchCode.trim()) return item;
    const suggested = suggestFifoBatchForProduct(item.productId, batches, orders, options);
    return suggested ? { ...item, batchCode: suggested.batch.batchCode } : item;
  });
}

/**
 * Collects all distinct lot codes present on an order (from bundle components, items, and order-level fallback).
 */
export function getOrderDistinctLots(order: Pick<Order, 'items' | 'batchCode'>): string[] {
  const set = new Set<string>();
  order.items.forEach((item) => {
    if (item.isBundle && item.bundleComponents) {
      item.bundleComponents.forEach((bc) => {
        if (bc.batchCode && bc.batchCode.trim()) set.add(bc.batchCode.trim());
      });
    }
    if (item.batchCode && item.batchCode.trim()) {
      set.add(item.batchCode.trim());
    }
  });
  if (set.size === 0 && order.batchCode && order.batchCode.trim()) {
    set.add(order.batchCode.trim());
  }
  return Array.from(set);
}

/**
 * Builds a concise summary string (max 60 chars) for the order-level batchCode field
 * from all per-item / per-component lot codes.
 */
export function buildOrderBatchSummary(
  items: OrderItem[],
  explicitOrderBatchCode?: string
): string | undefined {
  const codes = new Set<string>();
  items.forEach((item) => {
    if (item.isBundle && item.bundleComponents) {
      item.bundleComponents.forEach((bc) => {
        if (bc.batchCode && bc.batchCode.trim()) codes.add(bc.batchCode.trim());
      });
    }
    if (item.batchCode && item.batchCode.trim()) {
      codes.add(item.batchCode.trim());
    }
  });

  if (codes.size === 0) {
    const clean = explicitOrderBatchCode?.trim();
    return clean ? clean.slice(0, 60) : undefined;
  }

  const joined = Array.from(codes).join(', ');
  if (joined.length <= 60) return joined;
  const list = Array.from(codes);
  return `${list[0]} (+${list.length - 1} lots)`.slice(0, 60);
}
