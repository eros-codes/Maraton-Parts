// The hero's background behind a banner, chosen from a short list rather
// than typed as CSS: the storefront owns the actual gradients.
export const BANNER_TINTS = [
  'cream',
  'stone',
  'wheat',
  'sand',
  'mist',
] as const;
export type BannerTint = (typeof BANNER_TINTS)[number];
