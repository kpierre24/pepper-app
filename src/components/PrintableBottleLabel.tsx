import React from 'react';
import { Snowflake } from 'lucide-react';
import { ProductLabelThumb } from './ProductLabelThumb';
import { BarcodeGraphic } from './BarcodeGraphic';
import { QrCodeGraphic } from './QrCodeGraphic';
import { formatBottleSizeDisplay, getProductLabelMeta } from '../data/labelAssets';
import { formatLabelDate } from '../utils/labelCodes';

export type LabelCodeDisplay = 'both' | 'qr' | 'barcode';

export interface PrintableBottleLabelProps {
  productName: string;
  sku: string;
  bottleSize: string;
  retailPrice?: number;
  explicitImage?: string;
  mfgDate: string;
  bestBeforeDate: string;
  batchCode?: string;
  qrValue: string;
  qrCaption?: string;
  barcodeValue?: string;
  codeDisplay?: LabelCodeDisplay;
  orderNumber?: string;
  quantityBadge?: string;
  compact?: boolean;
}

export const PrintableBottleLabel: React.FC<PrintableBottleLabelProps> = ({
  productName,
  sku,
  bottleSize,
  retailPrice,
  explicitImage,
  mfgDate,
  bestBeforeDate,
  batchCode,
  qrValue,
  qrCaption,
  barcodeValue,
  codeDisplay = 'both',
  orderNumber,
  quantityBadge,
  compact = false,
}) => {
  const meta = getProductLabelMeta(productName, explicitImage);
  const sizeLabel = formatBottleSizeDisplay(bottleSize);
  const resolvedLot = batchCode?.trim() || sku;
  const resolvedBarcode = barcodeValue?.trim() || sku;

  const showQr = codeDisplay === 'qr' || codeDisplay === 'both';
  const showBarcode = codeDisplay === 'barcode' || codeDisplay === 'both';

  return (
    <article
      className={`print-label-card relative overflow-hidden bg-white border-2 border-stone-900 rounded-2xl flex flex-col justify-between text-left ${
        compact ? 'p-3.5 gap-2.5' : 'p-5 gap-3.5'
      }`}
    >
      {/* Top Flavor Identity Accent Bar */}
      <div className={`absolute top-0 left-0 right-0 h-1.5 ${meta.barGradientClass}`} />

      {/* Brand + Artwork + Product Name Header */}
      <div className="flex items-start justify-between gap-3 pt-1 pb-2.5 border-b border-stone-200">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <ProductLabelThumb
            productName={productName}
            explicitImage={explicitImage || meta.labelImage}
            size={compact ? 'xs' : 'sm'}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-900 truncate">
              Renee&apos;s Artisanal · {meta.origin}
            </div>
            <h4
              className={`font-serif-brand font-bold text-stone-950 truncate ${
                compact ? 'text-base leading-tight' : 'text-xl leading-snug'
              }`}
            >
              {productName}
            </h4>
            <div
              className={`text-[10px] font-bold tracking-wider uppercase truncate ${meta.textAccentClass}`}
            >
              {meta.flavorProfile}
            </div>
            <div className="text-[11px] text-stone-600 font-mono-numbers flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
              <span>{sizeLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{sku}</span>
              {typeof retailPrice === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-stone-900">${retailPrice.toFixed(2)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {quantityBadge && (
          <span className="font-mono-numbers text-xs font-extrabold bg-amber-950 text-amber-50 px-2 py-0.5 rounded shrink-0">
            {quantityBadge}
          </span>
        )}
      </div>

      {/* Manufacture Date, Best Before & Batch Lot Strip */}
      <div
        className={`w-full grid grid-cols-3 gap-2 bg-stone-50 border border-stone-200 rounded-xl text-center ${
          compact ? 'p-2' : 'p-2.5'
        }`}
      >
        <div>
          <span className="block text-[9px] font-bold uppercase tracking-wider text-stone-500">
            Mfg Date
          </span>
          <span
            className={`font-mono-numbers font-extrabold text-stone-900 ${
              compact ? 'text-[11px]' : 'text-xs'
            }`}
          >
            {formatLabelDate(mfgDate)}
          </span>
        </div>
        <div className="border-x border-stone-200 px-1">
          <span className="block text-[9px] font-bold uppercase tracking-wider text-red-700">
            Best Before
          </span>
          <span
            className={`font-mono-numbers font-extrabold text-red-900 ${
              compact ? 'text-[11px]' : 'text-xs'
            }`}
          >
            {formatLabelDate(bestBeforeDate)}
          </span>
        </div>
        <div>
          <span className="block text-[9px] font-bold uppercase tracking-wider text-stone-500">
            Batch Lot
          </span>
          <span
            className={`font-mono-numbers font-extrabold text-stone-900 truncate block ${
              compact ? 'text-[11px]' : 'text-xs'
            }`}
          >
            {resolvedLot}
          </span>
        </div>
      </div>

      {/* Generated QR Code &/or Code 128 Barcode */}
      <div
        className={`w-full flex items-center justify-center gap-3 ${
          compact ? 'flex-row justify-between' : codeDisplay === 'both' ? 'flex-col sm:flex-row' : 'flex-col'
        }`}
      >
        {showBarcode && (
          <div
            className={`flex flex-col items-center justify-center bg-white rounded-xl border border-stone-200 ${
              compact ? 'px-2 py-1.5 flex-1 min-w-0' : 'px-3 py-2.5'
            }`}
          >
            <BarcodeGraphic
              value={resolvedBarcode}
              height={compact ? 36 : codeDisplay === 'both' ? 52 : 66}
              barWidth={compact ? 1.3 : codeDisplay === 'both' ? 1.55 : 2}
              fontSize={compact ? 10 : 12}
            />
            {!compact && (
              <span className="text-[10px] text-stone-500 font-medium mt-0.5">
                Code 128 SKU / POS Barcode
              </span>
            )}
          </div>
        )}

        {showQr && (
          <div className="flex flex-col items-center shrink-0">
            <div
              className={`bg-white rounded-xl border border-stone-200 ${
                compact ? 'p-1' : 'p-2.5 shadow-xs'
              }`}
            >
              <QrCodeGraphic
                value={qrValue}
                size={compact ? 180 : 512}
                alt={`${productName} QR code`}
                className={
                  compact
                    ? 'w-16 h-16 object-contain'
                    : codeDisplay === 'both'
                    ? 'w-28 h-28 object-contain'
                    : 'w-40 h-40 object-contain'
                }
              />
            </div>
            {qrCaption && !compact && (
              <div className="mt-1.5 text-[11px] font-bold text-amber-950 font-mono-numbers text-center">
                {qrCaption}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Consistent Storage & Traceability Footer */}
      <div className="pt-2 border-t border-dashed border-stone-300 flex flex-wrap items-center justify-between gap-2 text-[10px] text-stone-500">
        <span className="font-mono-numbers font-semibold text-stone-600">
          {orderNumber ? `Order ${orderNumber}` : `SKU ${sku}`}
        </span>
        {meta.keepRefrigerated ? (
          <span className="inline-flex items-center gap-1 font-bold text-sky-900">
            <Snowflake className="w-3 h-3 text-sky-700" />
            <span>KEEP REFRIGERATED · Shake well</span>
          </span>
        ) : (
          <span>Shake well · Refrigerate after opening</span>
        )}
      </div>
    </article>
  );
};
