import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { sanitizeBarcodeValue } from '../utils/labelCodes';

interface BarcodeGraphicProps {
  value: string;
  height?: number;
  barWidth?: number;
  fontSize?: number;
  displayValue?: boolean;
  className?: string;
}

export const BarcodeGraphic: React.FC<BarcodeGraphicProps> = ({
  value,
  height = 46,
  barWidth = 1.7,
  fontSize = 11,
  displayValue = true,
  className = '',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const cleanValue = sanitizeBarcodeValue(value);

  useEffect(() => {
    if (!svgRef.current) return;
    try {
      JsBarcode(svgRef.current, cleanValue, {
        format: 'CODE128',
        lineColor: '#1c1917',
        background: '#ffffff',
        width: barWidth,
        height,
        displayValue,
        font: 'JetBrains Mono, monospace',
        fontSize,
        textMargin: 3,
        margin: 4,
      });
    } catch (err) {
      console.error('Failed to render SVG barcode', err);
    }
  }, [cleanValue, height, barWidth, fontSize, displayValue]);

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={`Barcode ${cleanValue}`}
      className={`max-w-full h-auto ${className}`}
    />
  );
};
