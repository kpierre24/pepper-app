import { CollationSummaryItem, Product } from '../types';

export type ShoppingCategory = 'produce' | 'pantry' | 'packaging';

export interface ShoppingListItem {
  id: string;
  name: string;
  category: ShoppingCategory;
  quantity: number;
  unit: string;
  estimatedCost: number;
  sauceSources: string[];
}

export function generateShoppingList(
  collation: CollationSummaryItem[],
  products: Product[],
  mode: 'deficit' | 'all_pending'
): ShoppingListItem[] {
  const map = new Map<string, ShoppingListItem>();

  const addIngredient = (
    id: string,
    name: string,
    category: ShoppingCategory,
    qty: number,
    unit: string,
    unitCost: number,
    source: string
  ) => {
    if (qty <= 0) return;
    const existing = map.get(id);
    if (existing) {
      existing.quantity += qty;
      existing.estimatedCost += qty * unitCost;
      if (!existing.sauceSources.includes(source)) {
        existing.sauceSources.push(source);
      }
    } else {
      map.set(id, {
        id,
        name,
        category,
        quantity: qty,
        unit,
        estimatedCost: qty * unitCost,
        sauceSources: [source],
      });
    }
  };

  const getVolumeMultiplier = (size: string): number => {
    if (size.includes('500 ml')) return 4.0;
    if (size.includes('200 ml')) return 1.6;
    if (size.includes('250 ml')) return 2.0;
    if (size.includes('148ml')) return 1.18;
    if (size.includes('296ml')) return 2.37;
    if (size.includes('473ml')) return 3.78;
    if (size.includes('3.78L')) return 30.24;
    return 1.0;
  };

  collation.forEach((col) => {
    const bottles = mode === 'deficit' ? col.stockDeficit : col.totalBottlesOrdered;
    if (bottles <= 0) return;

    const prod =
      products.find((p) => p.id === col.productId) ??
      products.find((p) => p.name === col.productName && p.bottleSize === col.bottleSize) ??
      products.find((p) => p.name === col.productName);
    const bottleSizeLabel = prod?.bottleSize || col.bottleSize || '125 ml (4.2 fl oz)';
    const sizeKey = bottleSizeLabel.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
    const scaledBottles = bottles * getVolumeMultiplier(bottleSizeLabel);

    const labelCost = prod?.costBreakdown.label ?? 2.0;
    const bottleCost = prod?.costBreakdown.bottleAndCap ?? 1.8;
    const lowerName = col.productName.toLowerCase();
    const sourceLabel = `${col.productName} (${bottleSizeLabel.split(' ')[0]}${bottleSizeLabel.includes('ml') ? 'ml' : ''})`;

    // Common base ingredients scaled from 125 ml base bottle
    addIngredient(
      'ing-scotch-bonnet',
      'Fresh Scotch Bonnet Peppers',
      'produce',
      scaledBottles * 0.18,
      'lbs',
      13.5,
      sourceLabel
    );
    addIngredient(
      'ing-garlic',
      'Fresh Garlic Bulbs',
      'produce',
      scaledBottles * 0.12,
      'bulbs',
      0.85,
      sourceLabel
    );
    addIngredient(
      'ing-vinegar-spices',
      'Cane / White Vinegar, Shadow Beni & Island Spices',
      'pantry',
      scaledBottles * 3.0,
      'fl oz',
      0.28,
      sourceLabel
    );

    // Signature flavor ingredients
    if (lowerName.includes('ginger')) {
      addIngredient(
        'ing-ginger-root',
        'Fresh Ginger Root',
        'produce',
        scaledBottles * 0.14,
        'lbs',
        5.0,
        sourceLabel
      );
    } else if (lowerName.includes('pineapple')) {
      addIngredient(
        'ing-pineapple',
        'Fresh Ripe Pineapples',
        'produce',
        scaledBottles * 0.1,
        'whole pineapples',
        4.5,
        sourceLabel
      );
      addIngredient(
        'ing-lime',
        'Fresh Limes',
        'produce',
        scaledBottles * 0.35,
        'limes',
        0.5,
        sourceLabel
      );
    } else if (lowerName.includes('coconut')) {
      addIngredient(
        'ing-coconut-cream',
        'Rich Coconut Cream / Milk (13.5 oz cans)',
        'pantry',
        scaledBottles * 0.28,
        'cans',
        3.25,
        sourceLabel
      );
    } else {
      addIngredient(
        'ing-custom-aromatics',
        `Specialty Aromatics (${col.productName})`,
        'pantry',
        scaledBottles * 0.15,
        'lbs',
        4.0,
        sourceLabel
      );
    }

    // Packaging per bottle (separated by bottle size)
    addIngredient(
      `pkg-bottles-${sizeKey}`,
      `${bottleSizeLabel} Glass Bottles`,
      'packaging',
      bottles,
      'bottles',
      bottleCost * 0.72,
      sourceLabel
    );
    addIngredient(
      `pkg-caps-inserts-${sizeKey}`,
      `Caps, Dripper Inserts & Shrink Seals (${bottleSizeLabel})`,
      'packaging',
      bottles,
      'sets',
      bottleCost * 0.28,
      sourceLabel
    );
    addIngredient(
      `pkg-label-${col.productId}`,
      `Waterproof Vinyl Labels — ${sourceLabel}`,
      'packaging',
      bottles,
      'labels',
      labelCost,
      sourceLabel
    );
  });

  const orderWeight: Record<ShoppingCategory, number> = {
    produce: 1,
    pantry: 2,
    packaging: 3,
  };

  return Array.from(map.values())
    .map((item) => ({
      ...item,
      quantity:
        item.category === 'packaging'
          ? Math.ceil(item.quantity)
          : Number(item.quantity.toFixed(1)),
      estimatedCost: Number(item.estimatedCost.toFixed(2)),
    }))
    .sort((a, b) => orderWeight[a.category] - orderWeight[b.category]);
}
