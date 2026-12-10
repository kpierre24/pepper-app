export const LABEL_UNIT_COST = 2.0;

export const LABEL_IMAGE_PINEAPPLE =
  '/assets/aistudio/Renees_Pineapple_Blaze_250ml_Label_300dpi_4031bb67.png';
export const LABEL_IMAGE_GINGER =
  '/assets/aistudio/Renees_Ginger_Fire_250ml_Label_300dpi_00b86b90.png';
export const LABEL_IMAGE_COCONUT =
  '/assets/aistudio/Renees_Coconut_Blaze_250ml_Label_300dpi_34ab53b2.png';
export const ARTISANAL_TRIO_IMAGE =
  '/assets/aistudio/Renee_s_Tropical_Pepper_Sauce_Trio_51b3ba38.png';

export interface ProductLabelMeta {
  flavorKey: 'pineapple' | 'ginger' | 'coconut' | 'custom';
  displayName: string;
  labelImage: string;
  subtitle: string;
  flavorProfile: string;
  origin: string;
  keepRefrigerated: boolean;
  storageInstruction: string;
  netVolume200Text: string;
  accentHex: string;
  borderClass: string;
  surfaceTintClass: string;
  textAccentClass: string;
  barGradientClass: string;
}

export const SIGNATURE_LABELS: ProductLabelMeta[] = [
  {
    flavorKey: 'pineapple',
    displayName: 'Pineapple Blaze',
    labelImage: LABEL_IMAGE_PINEAPPLE,
    subtitle: 'Scotch Bonnet Pepper Sauce',
    flavorProfile: 'SWEET • TANGY • HOT',
    origin: 'Trinidad & Tobago • Est. 2025',
    keepRefrigerated: false,
    storageInstruction: 'Refrigerate after opening',
    netVolume200Text: 'NET 200 ml (6.76 fl oz)',
    accentHex: '#d97706',
    borderClass: 'border-amber-300',
    surfaceTintClass: 'bg-amber-50/70',
    textAccentClass: 'text-amber-900',
    barGradientClass: 'bg-gradient-to-r from-amber-500 to-yellow-500 text-stone-900',
  },
  {
    flavorKey: 'ginger',
    displayName: 'Ginger Fire',
    labelImage: LABEL_IMAGE_GINGER,
    subtitle: 'Scotch Bonnet Pepper Sauce',
    flavorProfile: 'BOLD • AROMATIC • FIERY',
    origin: 'Trinidad & Tobago • Est. 2025',
    keepRefrigerated: false,
    storageInstruction: 'Refrigerate after opening',
    netVolume200Text: 'NET 200 ml (6.76 fl oz)',
    accentHex: '#dc2626',
    borderClass: 'border-red-300',
    surfaceTintClass: 'bg-red-50/70',
    textAccentClass: 'text-red-900',
    barGradientClass: 'bg-gradient-to-r from-red-600 to-amber-600 text-white',
  },
  {
    flavorKey: 'coconut',
    displayName: 'Coconut Blaze',
    labelImage: LABEL_IMAGE_COCONUT,
    subtitle: 'Scotch Bonnet Pepper Sauce',
    flavorProfile: 'CREAMY • TROPICAL • SAVOURY',
    origin: 'Trinidad & Tobago • Est. 2025',
    keepRefrigerated: true,
    storageInstruction: 'Keep Refrigerated',
    netVolume200Text: 'NET 200 ml (6.76 fl oz)',
    accentHex: '#0369a1',
    borderClass: 'border-sky-300',
    surfaceTintClass: 'bg-sky-50/70',
    textAccentClass: 'text-sky-900',
    barGradientClass: 'bg-gradient-to-r from-sky-700 to-teal-700 text-white',
  },
];

export function getProductLabelMeta(
  productName: string,
  explicitImage?: string
): ProductLabelMeta {
  const lower = (productName || '').toLowerCase();
  if (lower.includes('pineapple')) {
    return SIGNATURE_LABELS[0];
  }
  if (lower.includes('ginger')) {
    return SIGNATURE_LABELS[1];
  }
  if (lower.includes('coconut')) {
    return SIGNATURE_LABELS[2];
  }
  return {
    flavorKey: 'custom',
    displayName: productName || 'Artisanal Sauce',
    labelImage: explicitImage || ARTISANAL_TRIO_IMAGE,
    subtitle: 'Scotch Bonnet Pepper Sauce',
    flavorProfile: 'SMALL BATCH • ARTISANAL',
    origin: 'Trinidad & Tobago • Est. 2025',
    keepRefrigerated: false,
    storageInstruction: 'Refrigerate after opening',
    netVolume200Text: 'NET 200 ml (6.76 fl oz)',
    accentHex: '#57534e',
    borderClass: 'border-stone-200',
    surfaceTintClass: 'bg-stone-50',
    textAccentClass: 'text-stone-800',
    barGradientClass: 'bg-stone-800 text-white',
  };
}

export function formatBottleSizeDisplay(bottleSize: string): string {
  if (bottleSize.includes('500 ml')) {
    return 'NET 500 ml (16.9 fl oz)';
  }
  if (bottleSize.includes('200 ml')) {
    return 'NET 200 ml (6.76 fl oz)';
  }
  if (bottleSize.includes('250 ml')) {
    return 'NET 250 ml (8.45 fl oz)';
  }
  return bottleSize;
}
