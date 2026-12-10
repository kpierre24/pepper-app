import { CostBreakdown, Product, SupplyItem } from '../types';

export interface ProductCogsImpact {
  product: Product;
  currentCostBreakdown: CostBreakdown;
  currentProductionCost: number;
  nextCostBreakdown: CostBreakdown;
  nextProductionCost: number;
  costDelta: number;
  currentRetailMarginPct: number;
  nextRetailMarginPct: number;
  currentWholesaleMarginPct: number;
  nextWholesaleMarginPct: number;
  changedFields: (keyof CostBreakdown)[];
}

export function round2(val: number): number {
  return Number((Number.isFinite(val) ? val : 0).toFixed(2));
}

export function sumCostBreakdown(cb: CostBreakdown): number {
  return round2(
    cb.peppers + cb.bottleAndCap + cb.label + cb.vinegarAndSpices + cb.laborAndOverhead
  );
}

/**
 * Checks whether a supply's bottleSizeTag applies to a product's bottleSize.
 */
export function doesSupplyMatchBottleSize(bottleSize: string, bottleSizeTag?: string): boolean {
  const tag = (bottleSizeTag || '').toLowerCase().trim();
  if (!tag || tag === 'all' || tag === 'shared') return true;

  const sizeLower = (bottleSize || '').toLowerCase();
  if (sizeLower.includes('500') && tag.includes('500')) return true;
  if (
    (sizeLower.includes('200') || sizeLower.includes('250')) &&
    (tag.includes('200') || tag.includes('250'))
  ) {
    return true;
  }
  if (sizeLower.includes('125') && tag.includes('125')) return true;
  if (sizeLower.includes('5 oz') && tag.includes('5 oz')) return true;
  if (sizeLower.includes('10 oz') && tag.includes('10 oz')) return true;
  if (sizeLower.includes('16 oz') && tag.includes('16 oz')) return true;
  if (sizeLower.includes('gallon') && tag.includes('gallon')) return true;

  return false;
}

/**
 * Derives 1:1 per-bottle packaging costs (bottle + caps/seals + label) from current SupplyItem records.
 */
export function getSupplyPackagingForProduct(
  product: Pick<Product, 'bottleSize' | 'costBreakdown'>,
  supplies: SupplyItem[]
): {
  bottleAndCap: number;
  label: number;
  matchedBottle: boolean;
  matchedCaps: boolean;
  matchedLabel: boolean;
  details: string[];
} {
  const details: string[] = [];

  const matchingBottles = supplies.filter(
    (s) => s.category === 'bottles' && doesSupplyMatchBottleSize(product.bottleSize, s.bottleSizeTag)
  );
  const matchingCaps = supplies.filter(
    (s) =>
      s.category === 'caps_seals' && doesSupplyMatchBottleSize(product.bottleSize, s.bottleSizeTag)
  );
  const matchingLabels = supplies.filter(
    (s) => s.category === 'labels' && doesSupplyMatchBottleSize(product.bottleSize, s.bottleSizeTag)
  );

  // Use average if multiple bottle/label variants match the same size, and sum distinct caps + seals
  const bottleUnitCost =
    matchingBottles.length > 0
      ? matchingBottles.reduce((sum, s) => sum + s.unitCost, 0) / matchingBottles.length
      : null;
  const capsUnitCost =
    matchingCaps.length > 0 ? matchingCaps.reduce((sum, s) => sum + s.unitCost, 0) : null;
  const labelUnitCost =
    matchingLabels.length > 0
      ? matchingLabels.reduce((sum, s) => sum + s.unitCost, 0) / matchingLabels.length
      : null;

  let bottleAndCap = product.costBreakdown.bottleAndCap;
  if (bottleUnitCost !== null || capsUnitCost !== null) {
    const bPart = bottleUnitCost ?? 0;
    const cPart = capsUnitCost ?? 0;
    bottleAndCap = round2(bPart + cPart);
    if (bottleUnitCost !== null) details.push(`Bottle $${bPart.toFixed(2)}`);
    if (capsUnitCost !== null) details.push(`Caps/Seals $${cPart.toFixed(2)}`);
  }

  const label = labelUnitCost !== null ? round2(labelUnitCost) : product.costBreakdown.label;
  if (labelUnitCost !== null) {
    details.push(`Label $${label.toFixed(2)}`);
  }

  return {
    bottleAndCap,
    label,
    matchedBottle: bottleUnitCost !== null,
    matchedCaps: capsUnitCost !== null,
    matchedLabel: labelUnitCost !== null,
    details,
  };
}

/**
 * Computes the COGS impact across all products when a specific SupplyItem's unitCost changes.
 * - `bottles` / `caps_seals`: updates `bottleAndCap` from the updated supplies list.
 * - `labels`: updates `label` from the updated supplies list.
 * - `ingredients`: scales `peppers` (for pepper items) or `vinegarAndSpices` (for other ingredients)
 *   proportionally when previous unitCost > 0, preserving per-recipe flavor ratios.
 */
export function computeSupplyEditCogsImpacts(
  products: Product[],
  suppliesBefore: SupplyItem[],
  updatedSupply: SupplyItem,
  previousUnitCost: number
): ProductCogsImpact[] {
  const deltaUnit = updatedSupply.unitCost - previousUnitCost;
  if (Math.abs(deltaUnit) < 0.0001) return [];

  const nextSupplies = suppliesBefore.map((s) =>
    s.id === updatedSupply.id ? updatedSupply : s
  );

  const ratio =
    previousUnitCost > 0 ? updatedSupply.unitCost / previousUnitCost : 1;
  const isPepperSupply =
    updatedSupply.category === 'ingredients' &&
    updatedSupply.name.toLowerCase().includes('pepper');

  const impacts: ProductCogsImpact[] = [];

  products.forEach((prod) => {
    if (!doesSupplyMatchBottleSize(prod.bottleSize, updatedSupply.bottleSizeTag)) {
      return;
    }

    const curCb = prod.costBreakdown;
    const nextCb: CostBreakdown = { ...curCb };
    const changedFields: (keyof CostBreakdown)[] = [];

    if (updatedSupply.category === 'bottles' || updatedSupply.category === 'caps_seals') {
      const pkg = getSupplyPackagingForProduct(prod, nextSupplies);
      if (Math.abs(pkg.bottleAndCap - curCb.bottleAndCap) >= 0.01) {
        nextCb.bottleAndCap = pkg.bottleAndCap;
        changedFields.push('bottleAndCap');
      }
    } else if (updatedSupply.category === 'labels') {
      const pkg = getSupplyPackagingForProduct(prod, nextSupplies);
      if (Math.abs(pkg.label - curCb.label) >= 0.01) {
        nextCb.label = pkg.label;
        changedFields.push('label');
      }
    } else if (updatedSupply.category === 'ingredients' && previousUnitCost > 0) {
      if (isPepperSupply) {
        const nextPeppers = round2(curCb.peppers * ratio);
        if (Math.abs(nextPeppers - curCb.peppers) >= 0.01) {
          nextCb.peppers = nextPeppers;
          changedFields.push('peppers');
        }
      } else {
        const nextSpices = round2(curCb.vinegarAndSpices * ratio);
        if (Math.abs(nextSpices - curCb.vinegarAndSpices) >= 0.01) {
          nextCb.vinegarAndSpices = nextSpices;
          changedFields.push('vinegarAndSpices');
        }
      }
    }

    if (changedFields.length === 0) return;

    const currentProductionCost = round2(prod.productionCost);
    const nextProductionCost = sumCostBreakdown(nextCb);
    const costDelta = round2(nextProductionCost - currentProductionCost);

    const currentRetailMarginPct =
      prod.retailPrice > 0
        ? ((prod.retailPrice - currentProductionCost) / prod.retailPrice) * 100
        : 0;
    const nextRetailMarginPct =
      prod.retailPrice > 0
        ? ((prod.retailPrice - nextProductionCost) / prod.retailPrice) * 100
        : 0;
    const currentWholesaleMarginPct =
      prod.wholesalePrice > 0
        ? ((prod.wholesalePrice - currentProductionCost) / prod.wholesalePrice) * 100
        : 0;
    const nextWholesaleMarginPct =
      prod.wholesalePrice > 0
        ? ((prod.wholesalePrice - nextProductionCost) / prod.wholesalePrice) * 100
        : 0;

    impacts.push({
      product: prod,
      currentCostBreakdown: curCb,
      currentProductionCost,
      nextCostBreakdown: nextCb,
      nextProductionCost,
      costDelta,
      currentRetailMarginPct,
      nextRetailMarginPct,
      currentWholesaleMarginPct,
      nextWholesaleMarginPct,
      changedFields,
    });
  });

  return impacts;
}

/**
 * Finds all products whose packaging costBreakdown (bottleAndCap or label)
 * has drifted from current Supplies unit costs by >= $0.01.
 */
export function computePackagingDriftImpacts(
  products: Product[],
  supplies: SupplyItem[]
): ProductCogsImpact[] {
  const impacts: ProductCogsImpact[] = [];

  products.forEach((prod) => {
    const curCb = prod.costBreakdown;
    const pkg = getSupplyPackagingForProduct(prod, supplies);
    const nextCb: CostBreakdown = { ...curCb };
    const changedFields: (keyof CostBreakdown)[] = [];

    if ((pkg.matchedBottle || pkg.matchedCaps) && Math.abs(pkg.bottleAndCap - curCb.bottleAndCap) >= 0.01) {
      nextCb.bottleAndCap = pkg.bottleAndCap;
      changedFields.push('bottleAndCap');
    }
    if (pkg.matchedLabel && Math.abs(pkg.label - curCb.label) >= 0.01) {
      nextCb.label = pkg.label;
      changedFields.push('label');
    }

    if (changedFields.length === 0) return;

    const currentProductionCost = round2(prod.productionCost);
    const nextProductionCost = sumCostBreakdown(nextCb);
    const costDelta = round2(nextProductionCost - currentProductionCost);

    const currentRetailMarginPct =
      prod.retailPrice > 0
        ? ((prod.retailPrice - currentProductionCost) / prod.retailPrice) * 100
        : 0;
    const nextRetailMarginPct =
      prod.retailPrice > 0
        ? ((prod.retailPrice - nextProductionCost) / prod.retailPrice) * 100
        : 0;
    const currentWholesaleMarginPct =
      prod.wholesalePrice > 0
        ? ((prod.wholesalePrice - currentProductionCost) / prod.wholesalePrice) * 100
        : 0;
    const nextWholesaleMarginPct =
      prod.wholesalePrice > 0
        ? ((prod.wholesalePrice - nextProductionCost) / prod.wholesalePrice) * 100
        : 0;

    impacts.push({
      product: prod,
      currentCostBreakdown: curCb,
      currentProductionCost,
      nextCostBreakdown: nextCb,
      nextProductionCost,
      costDelta,
      currentRetailMarginPct,
      nextRetailMarginPct,
      currentWholesaleMarginPct,
      nextWholesaleMarginPct,
      changedFields,
    });
  });

  return impacts;
}
