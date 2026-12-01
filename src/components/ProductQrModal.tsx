import React, { useState, useEffect, useMemo } from 'react';
import { Product } from '../types';
import { useApp } from '../context/AppContext';
import {
  X,
  QrCode,
  Copy,
  Check,
  Download,
  Printer,
  Package,
  ShoppingBag,
  MessageCircle,
  Barcode,
  Calendar,
} from 'lucide-react';
import { PrintableBottleLabel, LabelCodeDisplay } from './PrintableBottleLabel';
import { formatBottleSizeDisplay, getProductLabelMeta } from '../data/labelAssets';
import {
  getTodayIsoDate,
  addOneYearIso,
  formatLabelDate,
  generateQrDataUrl,
  renderBarcodeDataUrl,
  sanitizeBarcodeValue,
} from '../utils/labelCodes';

type QrMode = 'whatsapp' | 'order' | 'stock';

interface ProductQrModalProps {
  product: Product | null;
  onClose: () => void;
}

export const ProductQrModal: React.FC<ProductQrModalProps> = ({ product, onClose }) => {
  const { batches } = useApp();

  const [codeDisplay, setCodeDisplay] = useState<LabelCodeDisplay>('both');
  const [mode, setMode] = useState<QrMode>('whatsapp');
  const [mfgDate, setMfgDate] = useState<string>(getTodayIsoDate());
  const [bestBeforeDate, setBestBeforeDate] = useState<string>(addOneYearIso(getTodayIsoDate()));
  const [lotCode, setLotCode] = useState<string>('');
  const [barcodeValue, setBarcodeValue] = useState<string>('');
  const [printCopies, setPrintCopies] = useState<1 | 6 | 12 | 24>(1);
  const [copied, setCopied] = useState(false);

  // Sync defaults from latest batch whenever product changes
  useEffect(() => {
    if (!product) return;
    const latestBatch = batches.find((b) => b.productId === product.id);
    const defaultMfg = latestBatch?.cookedDate || getTodayIsoDate();
    const defaultBest = latestBatch?.bestByDate || addOneYearIso(defaultMfg);
    const defaultLot = latestBatch?.batchCode || product.sku;

    setMfgDate(defaultMfg);
    setBestBeforeDate(defaultBest);
    setLotCode(defaultLot);
    setBarcodeValue(product.sku);
  }, [product, batches]);

  const handleMfgDateChange = (nextMfg: string) => {
    setMfgDate(nextMfg);
    setBestBeforeDate(addOneYearIso(nextMfg));
  };

  const targetUrl = useMemo(() => {
    if (!product) return '';
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://renees-artisanal.app';

    if (mode === 'stock') {
      return `${origin}/?action=stock&productId=${encodeURIComponent(product.id)}`;
    }
    if (mode === 'order') {
      return `${origin}/?action=order&productId=${encodeURIComponent(product.id)}`;
    }
    const sizeText = formatBottleSizeDisplay(product.bottleSize);
    const lotText = lotCode ? ` · Lot ${lotCode}` : '';
    const msg = `Hi Renee's Artisanal! I'd like to order ${product.name} (${sizeText} - $${product.retailPrice.toFixed(2)}). SKU: ${product.sku}${lotText}`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [product, mode, lotCode]);

  useEffect(() => {
    setCopied(false);
  }, [mode, product?.id]);

  if (!product) return null;

  const labelMeta = getProductLabelMeta(product.name, product.image);
  const sizeLabel = formatBottleSizeDisplay(product.bottleSize);
  const cleanBarcode = sanitizeBarcodeValue(barcodeValue || product.sku);
  const formattedMfg = formatLabelDate(mfgDate);
  const formattedBestBefore = formatLabelDate(bestBeforeDate);

  const modeMeta: Record<
    QrMode,
    { title: string; badge: string; helper: string; ctaCaption: string }
  > = {
    whatsapp: {
      title: 'Customer WhatsApp Order',
      badge: 'Bottle Label · Customer Scan',
      helper:
        'Ready for bottle labels, neck tags, and flyers. Customers scan to open a pre-filled WhatsApp order message.',
      ctaCaption: `Scan to Order · $${product.retailPrice.toFixed(2)}`,
    },
    order: {
      title: 'App Order Link',
      badge: 'Direct App Order Pre-Fill',
      helper:
        'Opens the workspace New Order modal with this exact sauce and bottle size pre-selected for fast order entry.',
      ctaCaption: `Scan to Start Order · $${product.retailPrice.toFixed(2)}`,
    },
    stock: {
      title: 'Quick Stock Scan',
      badge: 'Shelf & Pantry Inventory',
      helper:
        'Stick on storage bins, cases, or pantry shelves to jump straight to this SKU and adjust stock or log a batch.',
      ctaCaption: `Scan to Adjust Stock · ${product.sku}`,
    },
  };

  const activeMeta = modeMeta[mode];

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors safely
    }
  };

  const handleDownloadPng = async () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 760;
      canvas.height = codeDisplay === 'both' ? 1040 : 880;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

      ctx.fillStyle = '#451a03';
      ctx.fillRect(20, 20, canvas.width - 40, 102);

      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText("Renee's Artisanal", canvas.width / 2, 70);

      ctx.fillStyle = '#fcd34d';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText(
        `${labelMeta.origin.toUpperCase()}  ·  SCOTCH BONNET PEPPER SAUCE`,
        canvas.width / 2,
        102
      );

      ctx.fillStyle = '#1c1917';
      ctx.font = 'bold 36px Georgia, serif';
      ctx.fillText(product.name, canvas.width / 2, 174, 660);

      ctx.fillStyle = labelMeta.accentHex;
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText(
        `${product.flavorProfile || labelMeta.flavorProfile}  ·  ${sizeLabel}`,
        canvas.width / 2,
        208,
        660
      );

      ctx.fillStyle = '#fafaf9';
      ctx.fillRect(48, 232, canvas.width - 96, 104);
      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 232, canvas.width - 96, 104);

      const colW = (canvas.width - 96) / 3;
      const drawStampCol = (colIdx: number, title: string, value: string, highlight = false) => {
        const cx = 48 + colW * colIdx + colW / 2;
        ctx.fillStyle = '#78716c';
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.fillText(title, cx, 266);
        ctx.fillStyle = highlight ? '#991b1b' : '#1c1917';
        ctx.font = 'bold 22px monospace';
        ctx.fillText(value, cx, 304, colW - 18);
      };

      drawStampCol(0, 'MFG DATE', formattedMfg);
      drawStampCol(1, 'BEST BEFORE', formattedBestBefore, true);
      drawStampCol(2, 'BATCH LOT', lotCode || product.sku);

      const loadImage = (src: string): Promise<HTMLImageElement> =>
        new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = reject;
          image.src = src;
        });

      let cursorY = 364;

      if (codeDisplay === 'qr' || codeDisplay === 'both') {
        const qrSrc = await generateQrDataUrl(targetUrl, 512);
        if (qrSrc) {
          const qrImg = await loadImage(qrSrc);
          const qrSize = codeDisplay === 'both' ? 320 : 380;
          ctx.drawImage(qrImg, (canvas.width - qrSize) / 2, cursorY, qrSize, qrSize);
          cursorY += qrSize + 18;
          ctx.fillStyle = '#78350f';
          ctx.font = 'bold 18px system-ui, sans-serif';
          ctx.fillText(activeMeta.ctaCaption, canvas.width / 2, cursorY);
          cursorY += 28;
        }
      }

      if (codeDisplay === 'barcode' || codeDisplay === 'both') {
        const barcodeSrc = renderBarcodeDataUrl(cleanBarcode, {
          height: 82,
          width: 2.6,
          fontSize: 18,
          displayValue: true,
        });
        if (barcodeSrc) {
          const bImg = await loadImage(barcodeSrc);
          const maxW = 480;
          const scale = Math.min(1, maxW / bImg.width);
          const drawW = bImg.width * scale;
          const drawH = bImg.height * scale;
          ctx.drawImage(bImg, (canvas.width - drawW) / 2, cursorY, drawW, drawH);
        }
      }

      ctx.fillStyle = labelMeta.keepRefrigerated ? '#0c4a6e' : '#57534e';
      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.fillText(
        labelMeta.keepRefrigerated
          ? 'KEEP REFRIGERATED  ·  Shake well before use'
          : 'Shake well  ·  Refrigerate after opening',
        canvas.width / 2,
        canvas.height - 46
      );

      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `${product.sku.toLowerCase()}-label-${codeDisplay}.png`;
      link.click();
    } catch (err) {
      console.error('Failed to download label PNG', err);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-xl shadow-2xl border border-stone-200 overflow-hidden my-6">
        {/* Modal Header */}
        <div className="no-print bg-amber-950 text-white px-6 py-4 flex items-center justify-between border-b border-amber-900">
          <div className="flex items-center gap-2.5">
            <span className="p-1.5 bg-amber-500/20 border border-amber-400/30 rounded-lg text-amber-300">
              <QrCode className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-serif-brand text-lg font-bold">
                Bottle Label, Barcode &amp; QR Generator
              </h3>
              <p className="text-xs text-amber-300">
                {product.name} · {sizeLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-amber-200 hover:text-white rounded-lg hover:bg-amber-900 cursor-pointer"
            aria-label="Close label generator modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Code Type Switcher: Both / QR / Barcode */}
          <div className="no-print space-y-3">
            <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-xl border border-stone-200 text-xs">
              <button
                type="button"
                onClick={() => setCodeDisplay('both')}
                className={`px-2.5 py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  codeDisplay === 'both'
                    ? 'bg-amber-950 text-amber-50 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR + Barcode</span>
              </button>
              <button
                type="button"
                onClick={() => setCodeDisplay('qr')}
                className={`px-2.5 py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  codeDisplay === 'qr'
                    ? 'bg-amber-950 text-amber-50 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR Code Only</span>
              </button>
              <button
                type="button"
                onClick={() => setCodeDisplay('barcode')}
                className={`px-2.5 py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  codeDisplay === 'barcode'
                    ? 'bg-amber-950 text-amber-50 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Barcode className="w-3.5 h-3.5" />
                <span>Barcode Only</span>
              </button>
            </div>

            {/* Mfg Date, Best Before, Lot & Barcode Controls */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-stone-50 p-3.5 rounded-xl border border-stone-200 text-xs">
              <div>
                <label className="flex items-center gap-1 text-[11px] font-bold text-stone-700 mb-1">
                  <Calendar className="w-3 h-3 text-amber-700" />
                  <span>Mfg Date</span>
                </label>
                <input
                  type="date"
                  value={mfgDate}
                  onChange={(e) => handleMfgDateChange(e.target.value)}
                  className="w-full px-2 py-1.5 bg-white border border-stone-300 rounded-lg font-mono-numbers text-[11px]"
                />
              </div>

              <div>
                <label className="flex items-center gap-1 text-[11px] font-bold text-stone-700 mb-1">
                  <Calendar className="w-3 h-3 text-red-700" />
                  <span>Best Before</span>
                </label>
                <input
                  type="date"
                  value={bestBeforeDate}
                  onChange={(e) => setBestBeforeDate(e.target.value)}
                  className="w-full px-2 py-1.5 bg-white border border-stone-300 rounded-lg font-mono-numbers text-[11px]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Batch / Lot Code
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={lotCode}
                  onChange={(e) => setLotCode(e.target.value)}
                  placeholder={product.sku}
                  className="w-full px-2 py-1.5 bg-white border border-stone-300 rounded-lg font-mono-numbers text-[11px]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Barcode (Code 128)
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={barcodeValue}
                  onChange={(e) => setBarcodeValue(e.target.value)}
                  placeholder={product.sku}
                  className="w-full px-2 py-1.5 bg-white border border-stone-300 rounded-lg font-mono-numbers text-[11px]"
                />
              </div>
            </div>

            {/* QR Target Mode Selector (when QR is visible) */}
            {(codeDisplay === 'qr' || codeDisplay === 'both') && (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-xl border border-stone-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setMode('whatsapp')}
                    className={`px-2 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      mode === 'whatsapp'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                    <span>WhatsApp Order</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('order')}
                    className={`px-2 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      mode === 'order'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <ShoppingBag className="w-3.5 h-3.5 text-red-600" />
                    <span>App Order</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('stock')}
                    className={`px-2 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      mode === 'stock'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Package className="w-3.5 h-3.5 text-amber-700" />
                    <span>Stock Scan</span>
                  </button>
                </div>
                <p className="text-[11px] text-stone-500">{activeMeta.helper}</p>
              </div>
            )}

            {/* Print Copies / Sheet Layout Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-amber-50/70 border border-amber-200 rounded-xl px-3.5 py-2">
              <span className="font-semibold text-amber-950">
                Print Sheet Copies:
              </span>
              <div className="inline-flex items-center gap-1">
                {([1, 6, 12, 24] as const).map((qty) => (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => setPrintCopies(qty)}
                    className={`px-2.5 py-1 rounded-lg font-mono-numbers font-bold cursor-pointer transition ${
                      printCopies === qty
                        ? 'bg-amber-950 text-white'
                        : 'bg-white border border-amber-200 text-amber-900 hover:bg-amber-100'
                    }`}
                  >
                    {qty === 1 ? '1 (Single)' : `${qty}x Sheet`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* On-Screen Single Preview (hidden on print when sheet > 1) */}
          <div className={printCopies > 1 ? 'no-print' : undefined}>
            <div id={printCopies === 1 ? 'printable-qr-tag' : undefined}>
              <PrintableBottleLabel
                productName={product.name}
                sku={product.sku}
                bottleSize={product.bottleSize}
                retailPrice={mode !== 'stock' ? product.retailPrice : undefined}
                explicitImage={product.image}
                mfgDate={mfgDate}
                bestBeforeDate={bestBeforeDate}
                batchCode={lotCode || product.sku}
                qrValue={targetUrl}
                qrCaption={activeMeta.ctaCaption}
                barcodeValue={cleanBarcode}
                codeDisplay={codeDisplay}
              />
            </div>
          </div>

          {/* Multi-Label Printable Sheet (visible in print when printCopies > 1) */}
          {printCopies > 1 && (
            <div id="printable-qr-tag" className="hidden print:block">
              <div className="grid grid-cols-2 gap-3">
                {Array.from({ length: printCopies }).map((_, idx) => (
                  <PrintableBottleLabel
                    key={idx}
                    productName={product.name}
                    sku={product.sku}
                    bottleSize={product.bottleSize}
                    retailPrice={mode !== 'stock' ? product.retailPrice : undefined}
                    explicitImage={product.image}
                    mfgDate={mfgDate}
                    bestBeforeDate={bestBeforeDate}
                    batchCode={lotCode || product.sku}
                    qrValue={targetUrl}
                    qrCaption={activeMeta.ctaCaption}
                    barcodeValue={cleanBarcode}
                    codeDisplay={codeDisplay}
                    compact={true}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Encoded QR URL Preview */}
          {(codeDisplay === 'qr' || codeDisplay === 'both') && (
            <div className="no-print bg-stone-100 rounded-xl border border-stone-200 px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono-numbers text-stone-600 truncate">
                {targetUrl}
              </span>
              <button
                type="button"
                onClick={handleCopyLink}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg text-[11px] font-semibold text-stone-800 cursor-pointer transition"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-700" />
                    <span className="text-emerald-700">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Footer Export / Print Actions */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold cursor-pointer transition"
            >
              Close
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 rounded-xl text-xs font-bold cursor-pointer transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Label PNG</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold cursor-pointer transition"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{printCopies === 1 ? 'Print Label' : `Print ${printCopies}x Sheet`}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
