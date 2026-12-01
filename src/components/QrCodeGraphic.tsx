import React, { useEffect, useState } from 'react';
import { generateQrDataUrl } from '../utils/labelCodes';

interface QrCodeGraphicProps {
  value: string;
  size?: number;
  alt?: string;
  className?: string;
}

export const QrCodeGraphic: React.FC<QrCodeGraphicProps> = ({
  value,
  size = 256,
  alt = 'QR code',
  className = 'w-20 h-20 object-contain',
}) => {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!value) {
      setDataUrl('');
      return;
    }
    generateQrDataUrl(value, size)
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch((err) => {
        console.error('QR render error', err);
      });
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div className={`bg-stone-100 flex items-center justify-center text-[10px] text-stone-400 ${className}`}>
        QR...
      </div>
    );
  }

  return <img src={dataUrl} alt={alt} className={className} />;
};
