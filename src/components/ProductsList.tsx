import React, { useState, useMemo } from 'react';
import { useApp, expandOrderItemBottles } from '../context/AppContext';
import { Product, SupplyCategory, SupplyItem } from '../types';
import {
  Package,
  Plus,
  DollarSign,
  Edit2,
  Trash2,
  ChevronDown,
  ChevronUp,
  ChefHat,
  Calendar,
  Box,
  AlertTriangle,
  X,
  QrCode,
  RefreshCw,
  TrendingDown,
  CheckCircle2,
} from 'lucide-react';
import {
  SIGNATURE_LABELS,
  getProductLabelMeta,
  formatBottleSizeDisplay,
  LABEL_UNIT_COST,
} from '../data/labelAssets';
import { ProductLabelThumb } from './ProductLabelThumb';
import { ConfirmationModal } from './ConfirmationModal';
import { ProductQrModal } from './ProductQrModal';
import {
  ProductCogsImpact,
  computeSupplyEditCogsImpacts,
  computePackagingDriftImpacts,
} from '../utils/supplyCogsSync';

const SUPPLY_CATEGORY_LABELS: Record<SupplyCategory, string> = {
  bottles: 'Empty Glass Bottles',
  caps_seals: 'Caps, Orifices & Shrink Bands',
  labels: 'Waterproof Vinyl Labels',
  ingredients: 'Bulk Peppers & Ingredients',
};

export const ProductsList: React.FC = () => {
  const {
    products,
    orders,
    batches,
    supplies,
    setIsNewProductModalOpen,
    setEditingProduct,
    batchUpdateProductCosts,
    deleteProduct,
    adjustStock,
    openLogBatchModal,
    deleteBatch,
    addSupply,
    updateSupply,
    deleteSupply,
    adjustSupplyStock,
    scannedStockProductId,
    setScannedStockProductId,
  } = useApp();

  const [subView, setSubView] = useState<'catalog' | 'supplies'>('catalog');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [qrProduct, setQrProduct] = useState<Product | null>(null);
  const [sizeFilter, setSizeFilter] = useState<string>('all');
  const [flavorFilter, setFlavorFilter] = useState<string>('all');

  const scannedProduct = useMemo(
    () => (scannedStockProductId ? products.find((p) => p.id === scannedStockProductId) || null : null),
    [scannedStockProductId, products]
  );

  // Supply Modal state
  const [isSupplyModalOpen, setIsSupplyModalOpen] = useState(false);
  const [editingSupply, setEditingSupply] = useState<SupplyItem | null>(null);
  const [supplyToDelete, setSupplyToDelete] = useState<SupplyItem | null>(null);
  const [supplyCategoryFilter, setSupplyCategoryFilter] = useState<'all' | SupplyCategory>('all');

  const [sName, setSName] = useState('');
  const [sCategory, setSCategory] = useState<SupplyCategory>('bottles');
  const [sSizeTag, setSSizeTag] = useState('125ml');
  const [sStockCount, setSStockCount] = useState<number>(0);
  const [sMinAlert, setSMinAlert] = useState<number>(24);
  const [sUnit, setSUnit] = useState('bottles');
  const [sUnitCost, setSUnitCost] = useState<number>(0);
  const [sSupplier, setSSupplier] = useState('');
  const [sNotes, setSNotes] = useState('');

  // Supply-to-COGS sync review modal state
  const [pendingCogsSync, setPendingCogsSync] = useState<{
    title: string;
    subtitle: string;
    impacts: ProductCogsImpact[];
  } | null>(null);
  const [selectedSyncIds, setSelectedSyncIds] = useState<Record<string, boolean>>({});
  const [cogsSyncToast, setCogsSyncToast] = useState<string | null>(null);

  const packagingDriftImpacts = useMemo(
    () => computePackagingDriftImpacts(products, supplies),
    [products, supplies]
  );

  const driftByProductId = useMemo(
    () => new Map(packagingDriftImpacts.map((imp) => [imp.product.id, imp])),
    [packagingDriftImpacts]
  );

  const openCogsSyncReview = (
    title: string,
    subtitle: string,
    impacts: ProductCogsImpact[]
  ) => {
    const initialSelected: Record<string, boolean> = {};
    impacts.forEach((imp) => {
      initialSelected[imp.product.id] = true;
    });
    setSelectedSyncIds(initialSelected);
    setPendingCogsSync({ title, subtitle, impacts });
  };

  const applySelectedCogsSync = () => {
    if (!pendingCogsSync) return;
    const chosen = pendingCogsSync.impacts.filter((imp) => selectedSyncIds[imp.product.id]);
    if (chosen.length > 0) {
      batchUpdateProductCosts(
        chosen.map((imp) => ({
          id: imp.product.id,
          costBreakdown: imp.nextCostBreakdown,
          productionCost: imp.nextProductionCost,
        }))
      );
      setCogsSyncToast(
        `Updated COGS on ${chosen.length} product${chosen.length === 1 ? '' : 's'} from Supplies.`
      );
      setTimeout(() => setCogsSyncToast(null), 3500);
    }
    setPendingCogsSync(null);
  };

  const lowStockSupplies = useMemo(
    () => supplies.filter((s) => s.stockCount <= s.minStockAlert),
    [supplies]
  );

  const filteredSupplies = useMemo(
    () =>
      supplyCategoryFilter === 'all'
        ? supplies
        : supplies.filter((s) => s.category === supplyCategoryFilter),
    [supplies, supplyCategoryFilter]
  );

  const normalizeSizeTagOption = (tag?: string): string => {
    const t = (tag || '').toLowerCase();
    if (t.includes('500')) return '500 ml (16.9 fl oz)';
    if (t.includes('200') || t.includes('250')) return '200 ml (6.8 fl oz)';
    if (t.includes('125')) return '125 ml (4.2 fl oz)';
    return 'All';
  };

  const openNewSupplyModal = () => {
    setEditingSupply(null);
    setSName('');
    setSCategory('bottles');
    setSSizeTag('125 ml (4.2 fl oz)');
    setSStockCount(48);
    setSMinAlert(24);
    setSUnit('bottles');
    setSUnitCost(0.95);
    setSSupplier('');
    setSNotes('');
    setIsSupplyModalOpen(true);
  };

  const openEditSupplyModal = (item: SupplyItem) => {
    setEditingSupply(item);
    setSName(item.name);
    setSCategory(item.category);
    setSSizeTag(normalizeSizeTagOption(item.bottleSizeTag));
    setSStockCount(item.stockCount);
    setSMinAlert(item.minStockAlert);
    setSUnit(item.unit);
    setSUnitCost(item.unitCost);
    setSSupplier(item.supplier || '');
    setSNotes(item.notes || '');
    setIsSupplyModalOpen(true);
  };

  const handleSaveSupply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim()) return;

    const payload: Omit<SupplyItem, 'id'> = {
      name: sName.trim(),
      category: sCategory,
      bottleSizeTag: sSizeTag,
      stockCount: Math.max(0, Number(sStockCount) || 0),
      minStockAlert: Math.max(0, Number(sMinAlert) || 0),
      unit: sUnit.trim() || 'units',
      unitCost: Math.max(0, Number(sUnitCost) || 0),
      supplier: sSupplier.trim() || undefined,
      notes: sNotes.trim() || undefined,
    };

    if (editingSupply) {
      const prevCost = editingSupply.unitCost;
      updateSupply(editingSupply.id, payload);
      const updatedItem: SupplyItem = { ...editingSupply, ...payload };
      const impacts = computeSupplyEditCogsImpacts(products, supplies, updatedItem, prevCost);
      if (impacts.length > 0) {
        openCogsSyncReview(
          `Sync Recipe COGS — ${updatedItem.name}`,
          `Unit cost changed from $${prevCost.toFixed(2)} to $${updatedItem.unitCost.toFixed(2)}. Review how this impacts each matching SKU's unit cost and margins:`,
          impacts
        );
      }
    } else {
      addSupply(payload);
    }
    setIsSupplyModalOpen(false);
  };

  const productUsageMap = useMemo(() => {
    const map = new Map<string, { soldBottles: number; activeBottles: number; revenue: number }>();
    orders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) => {
        const isFulfilled = o.status === 'fulfilled';
        o.items.forEach((item) => {
          const expanded = expandOrderItemBottles(item);
          const revShare = item.subtotal / Math.max(1, expanded.length);
          expanded.forEach((part) => {
            const matched =
              products.find((p) => p.id === part.productId) ??
              products.find((p) => p.name === part.productName && p.bottleSize === item.bottleSize) ??
              products.find((p) => p.name === part.productName);
            const key = matched?.id || part.productId;
            const prev = map.get(key) || { soldBottles: 0, activeBottles: 0, revenue: 0 };
            map.set(key, {
              soldBottles: prev.soldBottles + (isFulfilled ? part.quantity : 0),
              activeBottles: prev.activeBottles + (!isFulfilled ? part.quantity : 0),
              revenue: prev.revenue + revShare,
            });
          });
        });
      });
    return map;
  }, [orders, products]);

  const availableSizes = Array.from(new Set(products.map((p) => p.bottleSize)));
  const filteredProducts = products.filter((p) => {
    if (sizeFilter !== 'all' && p.bottleSize !== sizeFilter) return false;
    if (flavorFilter !== 'all') {
      const meta = getProductLabelMeta(p.name, p.image);
      if (meta.flavorKey !== flavorFilter) return false;
    }
    return true;
  });

  const toggleExpand = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const handleDelete = (prod: Product) => {
    setProductToDelete(prod);
  };

  // Helper for color branding based on sauce name
  const getSauceStyle = (name: string) => {
    if (name.toLowerCase().includes('ginger')) {
      return {
        tagBg: 'bg-red-50 text-red-800 border-red-200',
        pill: 'bg-gradient-to-r from-red-600 to-amber-600 text-white',
      };
    }
    if (name.toLowerCase().includes('pineapple')) {
      return {
        tagBg: 'bg-amber-50 text-amber-900 border-amber-200',
        pill: 'bg-gradient-to-r from-amber-500 to-yellow-500 text-stone-900',
      };
    }
    if (name.toLowerCase().includes('coconut')) {
      return {
        tagBg: 'bg-sky-50 text-sky-900 border-sky-200',
        pill: 'bg-gradient-to-r from-sky-700 to-teal-700 text-white',
      };
    }
    return {
      tagBg: 'bg-stone-100 text-stone-800 border-stone-200',
      pill: 'bg-stone-800 text-white',
    };
  };

  return (
    <div className="space-y-6">
      {/* Official Bottle Label Showcase Banner */}
      <div className="bg-stone-900 rounded-3xl overflow-hidden border border-amber-900/60 shadow-xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-6 p-6 sm:p-8">
          <div className="lg:col-span-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400 font-medium">
              <span className="font-extrabold tracking-wide text-amber-400">
                Trinidad &amp; Tobago
              </span>
              <span aria-hidden="true">·</span>
              <span>Est. 2025</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-numbers text-amber-200">
                ${LABEL_UNIT_COST.toFixed(2)} / bottle label
              </span>
            </div>
            <div>
              <h2 className="font-serif-brand text-3xl sm:text-4xl font-bold text-amber-50">
                Official Bottle Label Lineup
              </h2>
              <p className="font-serif-brand italic text-base text-amber-300/90 mt-1">
                Pineapple Blaze · Ginger Fire · Coconut Blaze
              </p>
            </div>
            <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
              Each waterproof 300dpi bottle label adds{' '}
              <strong className="text-amber-300 font-mono-numbers">${LABEL_UNIT_COST.toFixed(2)}</strong> per bottle
              to unit cost. Select any label on the right to filter SKUs, or open{' '}
              <strong className="text-amber-200">Label / QR</strong> on any product to print labels with Mfg Date,
              Best Before, Code 128 Barcode &amp; QR Code.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="bg-amber-400 text-stone-950 px-3.5 py-1.5 rounded-xl font-extrabold font-mono-numbers text-sm flex items-center gap-1.5 shadow-md">
                <DollarSign className="w-4 h-4 -mr-1" />
                <span>FROM $15.00</span>
                <span className="text-xs font-medium text-stone-800 font-sans">· 125 ml, 200 ml &amp; 500 ml</span>
              </div>
              <button
                onClick={() => {
                  setEditingProduct(null);
                  setIsNewProductModalOpen(true);
                }}
                className="flex items-center gap-1.5 bg-stone-800 hover:bg-stone-700 text-amber-200 border border-stone-600 text-xs font-semibold px-3.5 py-2 rounded-xl cursor-pointer transition"
              >
                <Plus className="w-4 h-4" />
                <span>Add Custom Sauce</span>
              </button>
            </div>
          </div>

          {/* Interactive 3-Label Guide Showcase */}
          <div className="lg:col-span-7 grid grid-cols-3 gap-3 sm:gap-4">
            {SIGNATURE_LABELS.map((lbl) => {
              const isSelected = flavorFilter === lbl.flavorKey;
              return (
                <button
                  key={lbl.flavorKey}
                  type="button"
                  onClick={() => {
                    setSubView('catalog');
                    setFlavorFilter((curr) => (curr === lbl.flavorKey ? 'all' : lbl.flavorKey));
                  }}
                  className={`group text-left rounded-2xl p-2.5 sm:p-3 border transition cursor-pointer flex flex-col items-center ${
                    isSelected
                      ? 'bg-stone-800 border-amber-400 ring-2 ring-amber-400/50'
                      : 'bg-stone-950/80 border-stone-700/80 hover:border-amber-500/70 hover:bg-stone-800/80'
                  }`}
                >
                  <div className="w-full h-36 sm:h-44 rounded-xl bg-white/95 p-1.5 flex items-center justify-center overflow-hidden">
                    <img
                      src={lbl.labelImage}
                      alt={`${lbl.displayName} 200ml label artwork`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain group-hover:scale-105 transition duration-300"
                    />
                  </div>
                  <div className="w-full mt-2.5 text-center space-y-0.5">
                    <div className="font-serif-brand text-xs sm:text-sm font-bold text-amber-50 truncate">
                      {lbl.displayName}
                    </div>
                    <div className="text-[10px] text-amber-300/90 font-medium truncate">
                      {lbl.flavorProfile}
                    </div>
                    <div className="text-[10px] text-stone-400 truncate">
                      {lbl.keepRefrigerated ? 'Keep Refrigerated' : lbl.netVolume200Text}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sub-view Switcher: Sauce Catalog vs Packaging & Raw Supplies */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-stone-200 shadow-sm">
        <div className="inline-flex items-center p-1 bg-stone-100 rounded-xl border border-stone-200 text-xs self-start">
          <button
            type="button"
            onClick={() => setSubView('catalog')}
            className={`px-4 py-2 rounded-lg font-semibold cursor-pointer whitespace-nowrap transition flex items-center gap-1.5 ${
              subView === 'catalog'
                ? 'bg-amber-950 text-amber-50 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Sauce Catalog ({products.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('supplies')}
            className={`px-4 py-2 rounded-lg font-semibold cursor-pointer whitespace-nowrap transition flex items-center gap-1.5 ${
              subView === 'supplies'
                ? 'bg-amber-950 text-amber-50 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>Packaging &amp; Raw Supplies ({supplies.length})</span>
            {lowStockSupplies.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold bg-red-600 text-white rounded-md">
                {lowStockSupplies.length} Low
              </span>
            )}
          </button>
        </div>

        <div className="text-xs text-stone-500">
          {subView === 'catalog'
            ? 'Finished bottle inventory automatically updates when batches are cooked or orders packed.'
            : 'Logging a cooked batch automatically deducts matching empty glass bottles, caps, bands & vinyl labels.'}
        </div>
      </div>

      {subView === 'catalog' ? (
        <>
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-2 bg-red-100 text-red-700 rounded-lg">
                  <Package className="w-5 h-5" />
                </span>
                <h2 className="font-serif-brand text-2xl font-bold text-stone-900">
                  Active Pepper Sauce Catalog ({products.length} Items)
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-stone-500 mt-1">
                Current recipe costs, selling prices across bottle sizes, retail/wholesale profit margins, and inventory counts.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                onClick={() => openLogBatchModal()}
                className="flex items-center gap-2 bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-sm px-4 py-2.5 rounded-xl border border-amber-300 cursor-pointer whitespace-nowrap transition"
              >
                <ChefHat className="w-4 h-4 text-red-700" />
                <span>Log Kitchen Batch</span>
              </button>
              <button
                onClick={() => {
                  setEditingProduct(null);
                  setIsNewProductModalOpen(true);
                }}
                className="flex items-center gap-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-semibold text-sm px-4 py-2.5 rounded-xl shadow-md border border-red-400/40 cursor-pointer whitespace-nowrap transition transform active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Sauce</span>
              </button>
            </div>
          </div>

          {/* Bottle Size & Label Flavor Filter Bar */}
          {(availableSizes.length > 1 || flavorFilter !== 'all') && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center gap-1 bg-white p-1.5 rounded-xl border border-stone-200 shadow-xs text-xs">
                <button
                  onClick={() => setSizeFilter('all')}
                  className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition ${
                    sizeFilter === 'all'
                      ? 'bg-amber-950 text-white shadow-xs'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  All Sizes ({products.length})
                </button>
                {availableSizes.map((size) => {
                  const count = products.filter((p) => p.bottleSize === size).length;
                  return (
                    <button
                      key={size}
                      onClick={() => setSizeFilter(size)}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition ${
                        sizeFilter === size
                          ? 'bg-amber-950 text-white shadow-xs'
                          : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                      }`}
                    >
                      {formatBottleSizeDisplay(size)} ({count})
                    </button>
                  );
                })}
              </div>

              {flavorFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFlavorFilter('all')}
                  className="text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  Showing {flavorFilter} label · Clear filter
                </button>
              )}
            </div>
          )}

          {/* Scanned Stock QR Quick-Action Banner */}
          {scannedProduct && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
              <div className="flex items-center gap-3.5">
                <ProductLabelThumb
                  productName={scannedProduct.name}
                  explicitImage={scannedProduct.image}
                  size="sm"
                />
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Scanned SKU Quick Stock Adjust</span>
                  </div>
                  <h3 className="font-serif-brand text-lg font-bold text-stone-900">
                    {scannedProduct.name} · {formatBottleSizeDisplay(scannedProduct.bottleSize)}
                  </h3>
                  <div className="text-xs text-stone-600 font-mono-numbers mt-0.5">
                    SKU {scannedProduct.sku} · Current Stock:{' '}
                    <strong className="text-stone-950 text-sm">{scannedProduct.inventoryCount}</strong> bottles
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => adjustStock(scannedProduct.id, -1)}
                  className="px-3 py-1.5 bg-white hover:bg-stone-100 border border-stone-300 rounded-xl font-bold text-stone-800 text-xs cursor-pointer"
                >
                  -1
                </button>
                <button
                  type="button"
                  onClick={() => adjustStock(scannedProduct.id, 1)}
                  className="px-3 py-1.5 bg-white hover:bg-stone-100 border border-stone-300 rounded-xl font-bold text-stone-800 text-xs cursor-pointer"
                >
                  +1
                </button>
                <button
                  type="button"
                  onClick={() => adjustStock(scannedProduct.id, 12)}
                  className="px-3 py-1.5 bg-amber-200 hover:bg-amber-300 border border-amber-400 rounded-xl font-bold text-amber-950 text-xs cursor-pointer"
                >
                  +12 Case
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openLogBatchModal(scannedProduct.id, Math.max(12, scannedProduct.minStockAlert * 2))
                  }
                  className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <ChefHat className="w-3.5 h-3.5 text-amber-400" />
                  <span>Log Batch</span>
                </button>
                <button
                  type="button"
                  onClick={() => setScannedStockProductId(null)}
                  className="p-1.5 text-stone-500 hover:text-stone-800 hover:bg-amber-100 rounded-lg cursor-pointer"
                  title="Dismiss scanned item"
                  aria-label="Dismiss scanned item"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Sauce Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {filteredProducts.map((prod) => {
              const unitProfitRetail = prod.retailPrice - prod.productionCost;
              const retailMargin = (unitProfitRetail / prod.retailPrice) * 100;
              const unitProfitWholesale = prod.wholesalePrice - prod.productionCost;
              const wholesaleMargin = (unitProfitWholesale / prod.wholesalePrice) * 100;
              const isLowStock = prod.inventoryCount <= prod.minStockAlert;
              const isScanned = scannedStockProductId === prod.id;
              const isExpanded = expandedId === prod.id;
              const style = getSauceStyle(prod.name);
              const labelMeta = getProductLabelMeta(prod.name, prod.image);
              const usage = productUsageMap.get(prod.id) || {
                soldBottles: 0,
                activeBottles: 0,
                revenue: 0,
              };

              return (
                <div
                  key={prod.id}
                  className={`bg-white rounded-2xl border ${
                    isScanned
                      ? 'border-red-500 ring-2 ring-red-300'
                      : isLowStock
                      ? 'border-amber-300 ring-2 ring-amber-200'
                      : 'border-stone-200'
                  } p-6 shadow-sm hover:shadow-lg transition flex flex-col justify-between relative overflow-hidden`}
                >
                  {/* Top Accent Color Bar */}
                  <div className={`absolute top-0 left-0 right-0 h-1.5 ${style.pill}`} />

                  <div>
                    {/* Header Metadata */}
                    <div className="flex items-center justify-between text-xs text-stone-500 mb-3 pt-1">
                      <span>
                        {'🌶️'.repeat(prod.heatLevel)} Heat {prod.heatLevel}/5
                      </span>
                      <span className="font-mono-numbers font-semibold text-stone-700">
                        {formatBottleSizeDisplay(prod.bottleSize)}
                      </span>
                    </div>

                    {/* Product Title + Official Label Artwork */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="font-serif-brand text-2xl font-bold text-stone-900 leading-snug">
                          {prod.name}
                        </h3>
                        <div className="text-xs font-semibold text-amber-900 mt-0.5">
                          {prod.subtitle || labelMeta.subtitle}
                        </div>
                        <div className="text-[11px] font-bold tracking-wide text-stone-600 mt-1.5">
                          {prod.flavorProfile || labelMeta.flavorProfile}
                        </div>
                        {labelMeta.keepRefrigerated && (
                          <div className="mt-1.5 text-[11px] font-bold text-sky-900">
                            Storage: Keep Refrigerated
                          </div>
                        )}
                        <p className="text-xs text-stone-600 mt-2 line-clamp-3 leading-relaxed">
                          {prod.description}
                        </p>
                      </div>

                      <ProductLabelThumb
                        productName={prod.name}
                        explicitImage={prod.image}
                        size="md"
                      />
                    </div>

                    {/* Order & Sales Usage Strip */}
                    <div className="mt-3 pt-2.5 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600 font-mono-numbers tabular-nums">
                      <span>
                        Sold: <strong className="text-stone-900">{usage.soldBottles}</strong> · Active:{' '}
                        <strong className="text-amber-900">{usage.activeBottles}</strong>
                      </span>
                      <span>
                        Label: <strong className="text-stone-900">${prod.costBreakdown.label.toFixed(2)}</strong>/btl
                      </span>
                    </div>

                    {/* Stock Quick Controller */}
                    <div className="mt-4 p-3 bg-stone-50 rounded-xl border border-stone-200 flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 block">
                          In-Stock Bottles
                        </span>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xl font-extrabold text-stone-900 font-mono-numbers tabular-nums">
                            {prod.inventoryCount}
                          </span>
                          <span className="text-xs text-stone-500">bottles</span>
                          {isLowStock && (
                            <span className="text-[10px] font-bold bg-red-100 text-red-800 px-2 py-0.5 rounded-md border border-red-300">
                              Low Stock
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Stock adjust buttons */}
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => adjustStock(prod.id, -1)}
                          className="w-7 h-7 bg-white hover:bg-stone-200 border border-stone-300 rounded-lg font-bold text-stone-700 flex items-center justify-center text-sm cursor-pointer active:scale-95 transition"
                          title="Decrease by 1"
                        >
                          -
                        </button>
                        <button
                          onClick={() => adjustStock(prod.id, 1)}
                          className="w-7 h-7 bg-white hover:bg-stone-200 border border-stone-300 rounded-lg font-bold text-stone-700 flex items-center justify-center text-sm cursor-pointer active:scale-95 transition"
                          title="Increase by 1"
                        >
                          +
                        </button>
                        <button
                          onClick={() => adjustStock(prod.id, 12)}
                          className="px-2 h-7 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg font-bold text-amber-900 text-xs flex items-center justify-center cursor-pointer active:scale-95 transition"
                          title="Add 1 dozen batch"
                        >
                          +12
                        </button>
                      </div>
                    </div>

                    {/* Pricing & Profit Margin Cards */}
                    <div className="mt-4 grid grid-cols-2 gap-2 text-xs tabular-nums">
                      <div className="bg-stone-50 p-2.5 rounded-xl border border-stone-200">
                        <span className="text-[10px] text-stone-400 uppercase font-bold block">
                          Production Cost
                        </span>
                        <span className="text-base font-extrabold text-stone-800 font-mono-numbers">
                          ${prod.productionCost.toFixed(2)}
                        </span>
                        <span className="text-[10px] text-stone-500 block">per bottle</span>
                      </div>

                      <div className="bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
                        <span className="text-[10px] text-emerald-800 uppercase font-bold block">
                          Retail Price (${prod.retailPrice.toFixed(2)})
                        </span>
                        <span className="text-base font-extrabold text-emerald-900 font-mono-numbers">
                          +${unitProfitRetail.toFixed(2)}
                        </span>
                        <span className="text-[10px] text-emerald-700 font-bold block">
                          {retailMargin.toFixed(1)}% margin
                        </span>
                      </div>
                    </div>

                    {/* Expandable Cost Breakdown */}
                    <div className="mt-3">
                      <button
                        onClick={() => toggleExpand(prod.id)}
                        className="w-full flex items-center justify-between text-[11px] font-semibold text-stone-500 hover:text-stone-800 py-1 cursor-pointer"
                      >
                        <span>{isExpanded ? 'Hide' : 'View'} unit cost breakdown</span>
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      {isExpanded && (
                        <div className="mt-2 p-3 bg-stone-50 rounded-xl border border-stone-200 text-xs space-y-1.5 font-mono-numbers">
                          <div className="flex justify-between text-stone-600">
                            <span>Scotch Bonnet Peppers:</span>
                            <span>${prod.costBreakdown.peppers.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between text-stone-600">
                            <span>Glass Bottle &amp; Custom Cap:</span>
                            <span>${prod.costBreakdown.bottleAndCap.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between text-stone-600">
                            <span>Artisanal Vinyl Label:</span>
                            <span>${prod.costBreakdown.label.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between text-stone-600">
                            <span>Real Ingredients / Spices:</span>
                            <span>${prod.costBreakdown.vinegarAndSpices.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between text-stone-600">
                            <span>Labor &amp; Gas/Utilities:</span>
                            <span>${prod.costBreakdown.laborAndOverhead.toFixed(2)}</span>
                          </div>
                          <div className="border-t border-stone-200 pt-1 flex justify-between font-bold text-stone-900">
                            <span>Wholesale Price:</span>
                            <span className="text-stone-800">
                              ${prod.wholesalePrice.toFixed(2)}{' '}
                              <span className="text-emerald-700 text-[11px] font-normal">
                                (+${unitProfitWholesale.toFixed(2)} / {wholesaleMargin.toFixed(0)}%)
                              </span>
                            </span>
                          </div>
                          {(() => {
                            const drift = driftByProductId.get(prod.id);
                            if (!drift) return null;
                            return (
                              <div className="mt-2 pt-2 border-t border-amber-200/80 flex items-center justify-between gap-2 font-sans text-[11px]">
                                <span className="text-amber-900">
                                  Supplies pkg differs ({drift.costDelta >= 0 ? '+' : ''}
                                  ${drift.costDelta.toFixed(2)}/btl → ${drift.nextProductionCost.toFixed(2)})
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    batchUpdateProductCosts([
                                      {
                                        id: prod.id,
                                        costBreakdown: drift.nextCostBreakdown,
                                        productionCost: drift.nextProductionCost,
                                      },
                                    ])
                                  }
                                  className="px-2 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 rounded font-semibold cursor-pointer shrink-0"
                                >
                                  Sync COGS
                                </button>
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bottom Card Footer Actions */}
                  <div className="mt-5 pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-stone-400 font-mono-numbers">{prod.sku}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setQrProduct(prod)}
                        className="px-2.5 py-1.5 bg-stone-900 hover:bg-stone-800 text-amber-200 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition"
                        title="Generate printable bottle label with Mfg Date, Best Before, Barcode & QR Code"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Label / QR</span>
                      </button>
                      <button
                        onClick={() => openLogBatchModal(prod.id, Math.max(12, prod.minStockAlert * 2))}
                        className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition"
                        title="Log a cooked batch"
                      >
                        <ChefHat className="w-3.5 h-3.5 text-red-600" />
                        <span>Batch</span>
                      </button>
                      <button
                        onClick={() => {
                          setEditingProduct(prod);
                          setIsNewProductModalOpen(true);
                        }}
                        className="px-2.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        onClick={() => handleDelete(prod)}
                        className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer transition"
                        title="Delete product"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Recent Cooked Batches History */}
          {batches.length > 0 && (
            <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-red-50 text-red-600 rounded-lg">
                    <ChefHat className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-serif-brand text-lg font-bold text-stone-900">
                      Recent Cooked Batches &amp; Lot Traceability ({batches.length})
                    </h3>
                    <p className="text-xs text-stone-500">
                      Logged production batches with bottle yield, lot codes, actual cost per bottle &amp; best-by dates.
                    </p>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 px-3">Lot Code</th>
                      <th className="py-2.5 px-3">Pepper Sauce</th>
                      <th className="py-2.5 px-3 text-center">Yield</th>
                      <th className="py-2.5 px-3 text-right">Batch Cost</th>
                      <th className="py-2.5 px-3 text-right">Unit Cost</th>
                      <th className="py-2.5 px-3">Cooked / Best By</th>
                      <th className="py-2.5 px-3">Notes</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {batches.slice(0, 12).map((b) => (
                      <tr key={b.id} className="hover:bg-stone-50/70">
                        <td className="py-2.5 px-3 font-mono-numbers font-bold text-amber-950">
                          {b.batchCode}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-stone-900">{b.productName}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold font-mono-numbers">
                            +{b.quantityCooked} btls
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-numbers text-stone-700">
                          ${b.actualBatchCost.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-numbers font-bold text-stone-900">
                          ${b.unitCost.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 font-mono-numbers text-stone-600 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-stone-400" />
                            {b.cookedDate} → {b.bestByDate}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-stone-500 max-w-xs truncate">
                          {b.notes || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            onClick={() => deleteBatch(b.id)}
                            className="p-1 text-stone-400 hover:text-red-600 rounded cursor-pointer"
                            title="Remove batch record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        /* PACKAGING & RAW SUPPLIES SUB-VIEW */
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-2 bg-amber-100 text-amber-800 rounded-lg">
                  <Box className="w-5 h-5" />
                </span>
                <h2 className="font-serif-brand text-2xl font-bold text-stone-900">
                  Packaging &amp; Raw Material Inventory
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-stone-500 mt-1">
                Track empty 125 ml, 200 ml &amp; 500 ml glass bottles, caps, tamper shrink bands, vinyl labels, and fresh Scotch Bonnets.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              {packagingDriftImpacts.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    openCogsSyncReview(
                      'Sync Packaging Costs to Catalog COGS',
                      'Your current Supplies unit costs (bottles, caps/seals, labels) differ from these catalog recipes. Select SKUs to update:',
                      packagingDriftImpacts
                    )
                  }
                  className="flex items-center gap-1.5 bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-xs px-3.5 py-2.5 rounded-xl border border-amber-300 cursor-pointer whitespace-nowrap transition"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-amber-800" />
                  <span>Sync Recipe COGS ({packagingDriftImpacts.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={openNewSupplyModal}
                className="flex items-center gap-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-semibold text-sm px-4 py-2.5 rounded-xl shadow-md border border-red-400/40 cursor-pointer whitespace-nowrap transition"
              >
                <Plus className="w-4 h-4" />
                <span>Add Supply Item</span>
              </button>
            </div>
          </div>

          {lowStockSupplies.length > 0 && (
            <div className="bg-amber-50 border-l-4 border-amber-500 p-4 rounded-xl flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-bold text-amber-950">
                  {lowStockSupplies.length} packaging / raw material item{lowStockSupplies.length === 1 ? '' : 's'} at or below reorder alert
                </div>
                <div className="text-amber-800 mt-0.5">
                  {lowStockSupplies.map((s) => `${s.name} (${s.stockCount} ${s.unit})`).join(' · ')}
                </div>
              </div>
            </div>
          )}

          {/* Category Filter */}
          <div className="flex flex-wrap gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setSupplyCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                supplyCategoryFilter === 'all'
                  ? 'bg-stone-900 text-white'
                  : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
              }`}
            >
              All Supplies ({supplies.length})
            </button>
            {(Object.keys(SUPPLY_CATEGORY_LABELS) as SupplyCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSupplyCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  supplyCategoryFilter === cat
                    ? 'bg-amber-950 text-white'
                    : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
                }`}
              >
                {SUPPLY_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredSupplies.map((item) => {
              const isLow = item.stockCount <= item.minStockAlert;
              return (
                <div
                  key={item.id}
                  className={`bg-white rounded-2xl border p-5 shadow-sm flex flex-col justify-between gap-4 ${
                    isLow ? 'border-amber-300 ring-1 ring-amber-200' : 'border-stone-200'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                          {SUPPLY_CATEGORY_LABELS[item.category]}
                          {item.bottleSizeTag ? ` · ${item.bottleSizeTag}` : ''}
                        </span>
                        <h3 className="font-bold text-stone-900 text-base mt-0.5">{item.name}</h3>
                      </div>
                      {item.category === 'labels' && (
                        <ProductLabelThumb productName="Trio" isBundle={true} size="xs" />
                      )}
                      {isLow && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-100 text-red-800 border border-red-200 shrink-0">
                          Reorder
                        </span>
                      )}
                    </div>

                    <div className="mt-4 p-3 bg-stone-50 rounded-xl border border-stone-200 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xl font-extrabold font-mono-numbers tabular-nums text-stone-900">
                          {item.stockCount}{' '}
                          <span className="text-xs font-normal text-stone-500">{item.unit}</span>
                        </div>
                        <div className="text-[11px] text-stone-500">
                          Alert at {item.minStockAlert} · ${item.unitCost.toFixed(2)}/{item.unit.replace(/s$/, '')}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => adjustSupplyStock(item.id, -10)}
                          className="px-2 h-7 bg-white hover:bg-stone-200 border border-stone-300 rounded-lg text-xs font-bold text-stone-700 cursor-pointer"
                          title="Decrease by 10"
                        >
                          -10
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustSupplyStock(item.id, -1)}
                          className="w-7 h-7 bg-white hover:bg-stone-200 border border-stone-300 rounded-lg text-xs font-bold text-stone-700 cursor-pointer"
                          title="Decrease by 1"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustSupplyStock(item.id, 1)}
                          className="w-7 h-7 bg-white hover:bg-stone-200 border border-stone-300 rounded-lg text-xs font-bold text-stone-700 cursor-pointer"
                          title="Increase by 1"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustSupplyStock(item.id, 10)}
                          className="px-2 h-7 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg text-xs font-bold text-amber-950 cursor-pointer"
                          title="Restock +10"
                        >
                          +10
                        </button>
                      </div>
                    </div>

                    {(item.supplier || item.notes) && (
                      <div className="mt-3 text-xs text-stone-500 space-y-0.5">
                        {item.supplier && (
                          <div>
                            Supplier: <strong className="text-stone-700">{item.supplier}</strong>
                          </div>
                        )}
                        {item.notes && <div className="italic">{item.notes}</div>}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-xs">
                    <span className="font-mono-numbers text-stone-500">
                      Est. value: ${(item.stockCount * item.unitCost).toFixed(2)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditSupplyModal(item)}
                        className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSupplyToDelete(item)}
                        className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        title="Delete supply item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add / Edit Supply Modal */}
      {isSupplyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden my-6">
            <div className="bg-amber-950 text-white px-6 py-4 flex items-center justify-between border-b border-amber-900">
              <div className="flex items-center gap-2">
                <Box className="w-5 h-5 text-amber-300" />
                <h3 className="font-serif-brand text-lg font-bold">
                  {editingSupply ? 'Edit Supply Item' : 'Add Packaging / Raw Supply'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSupplyModalOpen(false)}
                className="p-1 text-amber-200 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSupply} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block text-stone-700 font-bold mb-1">Supply Name *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  placeholder="e.g. 200 ml Glass Woozy Bottles (Empty)"
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Category</label>
                  <select
                    value={sCategory}
                    onChange={(e) => setSCategory(e.target.value as SupplyCategory)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                  >
                    {(Object.keys(SUPPLY_CATEGORY_LABELS) as SupplyCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {SUPPLY_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Bottle Size Match</label>
                  <select
                    value={sSizeTag}
                    onChange={(e) => setSSizeTag(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                  >
                    <option value="125 ml (4.2 fl oz)">125 ml (4.2 fl oz)</option>
                    <option value="200 ml (6.8 fl oz)">200 ml (6.8 fl oz)</option>
                    <option value="500 ml (16.9 fl oz)">500 ml (16.9 fl oz)</option>
                    <option value="All">Shared (All Bottles)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Stock Count</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={sStockCount}
                    onChange={(e) => setSStockCount(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono-numbers font-bold"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Alert At</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={sMinAlert}
                    onChange={(e) => setSMinAlert(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono-numbers font-bold"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Unit</label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={sUnit}
                    onChange={(e) => setSUnit(e.target.value)}
                    placeholder="bottles"
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Unit Cost ($)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={sUnitCost}
                    onChange={(e) => setSUnitCost(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl font-mono-numbers font-bold"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Supplier</label>
                  <input
                    type="text"
                    maxLength={120}
                    value={sSupplier}
                    onChange={(e) => setSSupplier(e.target.value)}
                    placeholder="e.g. BottleStore"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-stone-700 font-bold mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={300}
                  value={sNotes}
                  onChange={(e) => setSNotes(e.target.value)}
                  placeholder="Optional SKU, neck finish, lead time..."
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsSupplyModalOpen(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-gradient-to-r from-red-600 to-amber-600 text-white font-bold rounded-xl shadow-sm cursor-pointer"
                >
                  {editingSupply ? 'Save Changes' : 'Add Supply'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Product Confirmation Modal */}
      <ConfirmationModal
        isOpen={!!productToDelete}
        title={`Delete Sauce: ${productToDelete?.name || ''}`}
        message="Are you sure you want to remove this pepper sauce from your active catalog?"
        confirmText="Yes, Delete Sauce"
        cancelText="Cancel"
        isDestructive={true}
        itemDetails={
          productToDelete
            ? [
                { label: 'Sauce Name', value: productToDelete.name },
                { label: 'Bottle Size', value: productToDelete.bottleSize },
                { label: 'Current Inventory', value: `${productToDelete.inventoryCount} bottles` },
              ]
            : undefined
        }
        onConfirm={() => {
          if (productToDelete) {
            deleteProduct(productToDelete.id);
            setProductToDelete(null);
          }
        }}
        onCancel={() => setProductToDelete(null)}
      />

      {/* Delete Supply Confirmation Modal */}
      <ConfirmationModal
        isOpen={!!supplyToDelete}
        title={`Delete Supply: ${supplyToDelete?.name || ''}`}
        message="Remove this packaging or raw material item from supply tracking?"
        confirmText="Yes, Delete Supply"
        cancelText="Cancel"
        isDestructive={true}
        onConfirm={() => {
          if (supplyToDelete) {
            deleteSupply(supplyToDelete.id);
            setSupplyToDelete(null);
          }
        }}
        onCancel={() => setSupplyToDelete(null)}
      />
      {/* Product QR Code Generator Modal */}
      <ProductQrModal product={qrProduct} onClose={() => setQrProduct(null)} />

      {/* Supply-to-COGS Sync Review Modal */}
      {pendingCogsSync && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-stone-200 overflow-hidden my-6">
            <div className="bg-amber-950 text-white px-6 py-4 flex items-center justify-between border-b border-amber-900">
              <div className="flex items-center gap-2.5">
                <RefreshCw className="w-5 h-5 text-amber-300" />
                <div>
                  <h3 className="font-serif-brand text-lg font-bold">{pendingCogsSync.title}</h3>
                  <p className="text-xs text-amber-300">
                    Keep recipe production costs &amp; margins aligned with supplier prices
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingCogsSync(null)}
                className="p-1 text-amber-200 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              <p className="text-stone-600">{pendingCogsSync.subtitle}</p>

              <div className="space-y-2.5">
                {pendingCogsSync.impacts.map((imp) => {
                  const isChecked = Boolean(selectedSyncIds[imp.product.id]);
                  const isCostIncrease = imp.costDelta > 0;
                  const lowWholesaleMargin = imp.nextWholesaleMarginPct < 25;
                  return (
                    <label
                      key={imp.product.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                        isChecked
                          ? 'bg-amber-50/60 border-amber-300'
                          : 'bg-stone-50 border-stone-200 opacity-75'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) =>
                            setSelectedSyncIds((prev) => ({
                              ...prev,
                              [imp.product.id]: e.target.checked,
                            }))
                          }
                          className="mt-1 rounded text-amber-700 focus:ring-amber-500"
                        />
                        <div>
                          <div className="font-bold text-stone-900 text-sm">
                            {imp.product.name}{' '}
                            <span className="text-xs font-normal text-stone-500">
                              ({formatBottleSizeDisplay(imp.product.bottleSize)})
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-500 mt-0.5">
                            Updates: {imp.changedFields.join(', ')}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 font-mono-numbers sm:text-right">
                        <div>
                          <div className="text-[10px] uppercase text-stone-400 font-sans font-bold">
                            Unit Cost
                          </div>
                          <div className="font-bold text-stone-900">
                            ${imp.currentProductionCost.toFixed(2)} → ${imp.nextProductionCost.toFixed(2)}{' '}
                            <span
                              className={
                                isCostIncrease ? 'text-red-700' : 'text-emerald-700'
                              }
                            >
                              ({isCostIncrease ? '+' : ''}
                              ${imp.costDelta.toFixed(2)})
                            </span>
                          </div>
                        </div>

                        <div>
                          <div className="text-[10px] uppercase text-stone-400 font-sans font-bold">
                            Retail / Whsl Margin
                          </div>
                          <div className="text-[11px] font-semibold text-stone-700 flex items-center gap-1">
                            {lowWholesaleMargin && (
                              <TrendingDown className="w-3.5 h-3.5 text-red-600" />
                            )}
                            <span>
                              {imp.nextRetailMarginPct.toFixed(1)}% /{' '}
                              <span className={lowWholesaleMargin ? 'text-red-700 font-bold' : ''}>
                                {imp.nextWholesaleMarginPct.toFixed(1)}%
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setPendingCogsSync(null)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl font-semibold cursor-pointer"
                >
                  Keep Existing Recipe Costs
                </button>
                <button
                  type="button"
                  onClick={applySelectedCogsSync}
                  disabled={Object.values(selectedSyncIds).filter(Boolean).length === 0}
                  className="px-5 py-2 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 disabled:opacity-50 text-white font-bold rounded-xl shadow-sm cursor-pointer"
                >
                  Update Selected COGS (
                  {Object.values(selectedSyncIds).filter(Boolean).length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {cogsSyncToast && (
        <div className="fixed bottom-5 right-5 z-50 bg-stone-900 text-emerald-300 px-4 py-3 rounded-xl shadow-2xl border border-emerald-700/60 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{cogsSyncToast}</span>
        </div>
      )}
    </div>
  );
};

