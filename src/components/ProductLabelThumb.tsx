import React, { useState } from 'react';
import { getProductLabelMeta, SIGNATURE_LABELS } from '../data/labelAssets';

interface ProductLabelThumbProps {
  productName: string;
  explicitImage?: string;
  isBundle?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ProductLabelThumbProps['size']>, string> = {
  xs: 'w-7 h-12 rounded-md',
  sm: 'w-10 h-16 rounded-lg',
  md: 'w-16 h-28 rounded-xl',
  lg: 'w-24 h-44 rounded-xl',
};

export const ProductLabelThumb: React.FC<ProductLabelThumbProps> = ({
  productName,
  explicitImage,
  isBundle = false,
  size = 'sm',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);
  const meta = getProductLabelMeta(productName, explicitImage);

  if (isBundle) {
    return (
      <div
        className={`flex items-center -space-x-2 shrink-0 ${className}`}
        title="Tropical Trio Bundle (Pineapple Blaze, Ginger Fire, Coconut Blaze)"
      >
        {SIGNATURE_LABELS.map((lbl) => (
          <div
            key={lbl.flavorKey}
            className="w-6 h-11 rounded border border-stone-200 bg-white overflow-hidden shadow-xs"
          >
            <img
              src={lbl.labelImage}
              alt={`${lbl.displayName} label`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain bg-stone-50"
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={`${SIZE_CLASSES[size]} shrink-0 overflow-hidden border border-stone-200 bg-stone-50 flex items-center justify-center ${className}`}
    >
      {!imgError ? (
        <img
          src={meta.labelImage}
          alt={`${productName} bottle label`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-contain"
        />
      ) : (
        <div
          className="w-full h-full flex flex-col items-center justify-center p-1 text-center text-[9px] font-bold"
          style={{ color: meta.accentHex }}
        >
          <span>{productName.slice(0, 2).toUpperCase()}</span>
        </div>
      )}
    </div>
  );
};
