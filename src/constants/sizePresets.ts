// Size presets from the website designer, stored as physical millimetres.
export const STANDARD_POUCH_SIZE_PRESETS = [
  {
    width: 114.3,
    height: 177.8,
    gusset: 60.325,
    inchLabel: '4oz / 113g - 4.5 x 7 x 2.375 in',
  },
  {
    width: 152.4,
    height: 228.6,
    gusset: 76.2,
    inchLabel: '8oz / 227g - 6 x 9 x 3 in',
  },
  {
    width: 152.4,
    height: 279.4,
    gusset: 76.2,
    inchLabel: '12oz / 340g - 6 x 11 x 3 in',
  },
  {
    width: 177.8,
    height: 292.1,
    gusset: 101.6,
    inchLabel: '1lb / 454g - 7 x 11.5 x 4 in',
  },
  {
    width: 228.6,
    height: 342.9,
    gusset: 120.65,
    inchLabel: '2lb / 907g - 9 x 13.5 x 4.75 in',
  },
] as const;

export const FLAT_BOTTOM_POUCH_SIZE_PRESETS = [
  {
    width: 88.9,
    height: 184.15,
    gusset: 60.96,
    inchLabel: '4oz / 113g - 3.5 x 7.25 x 2.4 in',
    description: 'Sample / single origin',
  },
  {
    width: 114.3,
    height: 200.66,
    gusset: 63.5,
    inchLabel: '8oz / 227g - 4.5 x 7.9 x 2.5 in',
    description: 'Half pound',
  },
  {
    width: 127,
    height: 234.95,
    gusset: 73.025,
    inchLabel: '12oz / 340g - 5 x 9.25 x 2.875 in',
    description: 'Standard retail, ~24-36 cups',
  },
  {
    width: 127,
    height: 254,
    gusset: 76.2,
    inchLabel: '1lb / 454g - 5 x 10 x 3 in',
    description: 'Specialty roaster favorite',
  },
  {
    width: 139.7,
    height: 330.2,
    gusset: 88.9,
    inchLabel: '2lb / 907g - 5.5 x 13 x 3.5 in',
    description: 'Wholesale / bulk',
  },
] as const;

export const THREE_SIDE_SEAL_BAG_SIZE_PRESETS = [
  {
    width: 60.96,
    height: 88.9,
    gusset: 0,
    inchLabel: 'Samples - 2.4 x 3.5 in',
    description: 'Sugar-packet size',
  },
  {
    width: 76.2,
    height: 101.6,
    gusset: 0,
    inchLabel: 'Spices - 3 x 4 in',
    description: 'Tea-bag size',
  },
  {
    width: 88.9,
    height: 127,
    gusset: 0,
    inchLabel: 'Snacks - 3.5 x 5 in',
    description: 'Gum-pack size',
  },
  {
    width: 101.6,
    height: 152.4,
    gusset: 0,
    inchLabel: 'Jerky - 4 x 6 in',
    description: 'Phone size',
  },
  {
    width: 127,
    height: 177.8,
    gusset: 0,
    inchLabel: 'Coffee - 5 x 7 in',
    description: 'Postcard size',
  },
] as const;

export const STICK_PACK_SIZE_PRESETS = [
  {
    width: 40.64,
    height: 114.3,
    gusset: 0,
    inchLabel: 'Sweetener - 1.6 x 4.5 in',
    description: 'Sweetener size',
  },
  {
    width: 44.45,
    height: 139.7,
    gusset: 0,
    inchLabel: 'Hydration - 1.75 x 5.5 in',
    description: 'Hydration size',
  },
  {
    width: 50.8,
    height: 158.75,
    gusset: 0,
    inchLabel: 'Coffee - 2 x 6.25 in',
    description: 'Coffee size',
  },
  {
    width: 57.15,
    height: 177.8,
    gusset: 0,
    inchLabel: 'Protein - 2.25 x 7 in',
    description: 'Protein size',
  },
  {
    width: 69.85,
    height: 203.2,
    gusset: 0,
    inchLabel: 'Nutrition - 2.75 x 8 in',
    description: 'Nutrition size',
  },
] as const;

export const MAILER_SIZE_PRESETS = [
  {
    width: 315,
    height: 202,
    gusset: 62,
    inchLabel: '315L x 202W x 62H mm',
  },
  {
    width: 152.4,
    height: 101.6,
    gusset: 76.2,
    inchLabel: 'Accessories - 6 x 4 x 3 in',
    description: 'Paperback size',
  },
  {
    width: 203.2,
    height: 152.4,
    gusset: 101.6,
    inchLabel: 'Beauty Sets - 8 x 6 x 4 in',
    description: 'Coffee-mug size',
  },
  {
    width: 254,
    height: 177.8,
    gusset: 101.6,
    inchLabel: 'Books & Gifts - 10 x 7 x 4 in',
    description: 'Hardcover size',
  },
  {
    width: 304.8,
    height: 228.6,
    gusset: 101.6,
    inchLabel: 'Tees & Kits - 12 x 9 x 4 in',
    description: 'Folded-tee size',
  },
  {
    width: 355.6,
    height: 254,
    gusset: 152.4,
    inchLabel: 'Hoodies & Bundles - 14 x 10 x 6 in',
    description: 'Folded-hoodie size',
  },
] as const;

export const FOLDING_CARTON_SIZE_PRESETS = [
  {
    width: 34,
    height: 30,
    gusset: 148,
    inchLabel: 'Web editor default (34×30×148 mm)',
  },
  {
    width: 50.8,
    height: 50.8,
    gusset: 101.6,
    inchLabel: 'Lip & Sample - 2 x 2 x 4 in',
    description: 'AirPods-box size',
  },
  {
    width: 50.8,
    height: 50.8,
    gusset: 152.4,
    inchLabel: 'Slim Bottle - 2 x 2 x 6 in',
    description: 'Red Bull size',
  },
  {
    width: 76.2,
    height: 76.2,
    gusset: 101.6,
    inchLabel: 'Jar & Candle - 3 x 3 x 4 in',
    description: 'Baseball size',
  },
  {
    width: 101.6,
    height: 101.6,
    gusset: 101.6,
    inchLabel: 'Set & Gift - 4 x 4 x 4 in',
    description: "Rubik's-cube size",
  },
  {
    width: 152.4,
    height: 101.6,
    gusset: 50.8,
    inchLabel: 'Soap & Card - 6 x 4 x 2 in',
    description: 'Card-deck flat',
  },
] as const;

export const SHOPPING_BAG_SIZE_PRESETS = [
  {
    length: 139.7,
    width: 82.55,
    height: 215.9,
    inchLabel: 'Small Gift - 5.5 x 8.5 x 3.25 in',
    description: 'Jewelry-box size',
  },
  {
    length: 203.2,
    width: 114.3,
    height: 254,
    inchLabel: 'Boutique - 8 x 10 x 4.5 in',
    description: 'Candle-box size',
  },
  {
    length: 254,
    width: 127,
    height: 330.2,
    inchLabel: 'Everyday - 10 x 13 x 5 in',
    description: 'Folded-tee size',
  },
  {
    length: 330.2,
    width: 177.8,
    height: 431.8,
    inchLabel: 'Grocery - 13 x 17 x 7 in',
    description: 'Grocery-bag size',
  },
  {
    length: 406.4,
    width: 152.4,
    height: 482.6,
    inchLabel: 'Apparel - 16 x 19 x 6 in',
    description: 'Folded-sweater size',
  },
] as const;

export const PILLOW_POUCH_SIZE_PRESETS = [
  [3.94, 6.3, 'Nuts'],
  [5.12, 8.66, 'Cookie'],
  [5.91, 8.27, 'Candies'],
  [7.09, 11.02, 'Pasta'],
  [9.45, 13.78, 'Chips'],
].map(([w, h, name]) => ({
  width: Number(w) * 25.4,
  height: Number(h) * 25.4,
  gusset: 0,
  inchLabel: `${name} - ${w} x ${h} in`,
  description: String(name),
}));
