// The variants Ionic expects for each named colour (--ion-color-<name>-*), derived with the
// same rules as Ionic's colour generator.
export interface ColorVariants {
  base: string;
  rgb: string;
  contrast: string;
  contrastRgb: string;
  shade: string;
  tint: string;
}

type Rgb = [number, number, number];

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];

function parseHex(hex: string): Rgb {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) {
    throw new Error(`Expected a #rrggbb colour, got "${hex}"`);
  }
  return [
    Number.parseInt(match[1], 16),
    Number.parseInt(match[2], 16),
    Number.parseInt(match[3], 16),
  ];
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

// Moves each channel `percent` of the way toward `target`. Integer maths keeps .5 cases exact.
function mix(rgb: Rgb, target: Rgb, percent: number): Rgb {
  return rgb.map((channel, i) =>
    Math.round((channel * (100 - percent) + target[i] * percent) / 100),
  ) as Rgb;
}

// Ionic picks a black or white contrast by YIQ luminance, with 128 as the threshold.
function contrastFor([r, g, b]: Rgb): Rgb {
  return (r * 299 + g * 587 + b * 114) / 1000 >= 128 ? BLACK : WHITE;
}

export function deriveColorVariants(hex: string): ColorVariants {
  const rgb = parseHex(hex);
  const contrast = contrastFor(rgb);
  return {
    base: toHex(rgb),
    rgb: rgb.join(', '),
    contrast: toHex(contrast),
    contrastRgb: contrast.join(', '),
    shade: toHex(mix(rgb, BLACK, 12)),
    tint: toHex(mix(rgb, WHITE, 10)),
  };
}

function primaryDeclarations(hex: string): string {
  const color = deriveColorVariants(hex);
  return [
    `--ion-color-primary: ${color.base};`,
    `--ion-color-primary-rgb: ${color.rgb};`,
    `--ion-color-primary-contrast: ${color.contrast};`,
    `--ion-color-primary-contrast-rgb: ${color.contrastRgb};`,
    `--ion-color-primary-shade: ${color.shade};`,
    `--ion-color-primary-tint: ${color.tint};`,
  ].join(' ');
}

// A stylesheet that sets the Ionic primary for the light palette and for the dark one, which the
// ion-palette-dark class on <html> selects.
export function primaryColorCss(light: string, dark: string): string {
  return [
    `:root { ${primaryDeclarations(light)} }`,
    `:root.ion-palette-dark { ${primaryDeclarations(dark)} }`,
  ].join('\n');
}
