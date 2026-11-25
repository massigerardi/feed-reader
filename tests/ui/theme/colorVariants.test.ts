import { describe, expect, it } from 'vitest';
import { deriveColorVariants, primaryColorCss } from '../../../src/ui/theme/colorVariants';

// Sum of the channels of a #rrggbb colour, to compare lightness.
function channelSum(hex: string): number {
  return [1, 3, 5].reduce((sum, i) => sum + Number.parseInt(hex.slice(i, i + 2), 16), 0);
}

describe('deriveColorVariants', () => {
  it('derives the light brand primary', () => {
    const color = deriveColorVariants('#C2410C');
    expect(color).toEqual({
      base: '#c2410c',
      rgb: '194, 65, 12',
      contrast: '#ffffff',
      contrastRgb: '255, 255, 255',
      shade: '#ab390b',
      tint: '#c85424',
    });
    expect(channelSum(color.shade)).toBeLessThan(channelSum(color.base));
    expect(channelSum(color.tint)).toBeGreaterThan(channelSum(color.base));
  });

  it('derives the dark brand primary', () => {
    const color = deriveColorVariants('#FB923C');
    expect(color).toEqual({
      base: '#fb923c',
      rgb: '251, 146, 60',
      contrast: '#000000',
      contrastRgb: '0, 0, 0',
      shade: '#dd8035',
      tint: '#fb9d50',
    });
    expect(channelSum(color.shade)).toBeLessThan(channelSum(color.base));
    expect(channelSum(color.tint)).toBeGreaterThan(channelSum(color.base));
  });

  it("matches Ionic's default md primaries", () => {
    expect(deriveColorVariants('#0054e9')).toMatchObject({
      contrast: '#ffffff',
      shade: '#004acd',
      tint: '#1a65eb',
    });
    expect(deriveColorVariants('#4d8dff')).toMatchObject({
      contrast: '#000000',
      shade: '#447ce0',
      tint: '#5f98ff',
    });
  });

  it('rejects anything but #rrggbb', () => {
    expect(() => deriveColorVariants('#fff')).toThrow();
    expect(() => deriveColorVariants('orange')).toThrow();
  });
});

describe('primaryColorCss', () => {
  it('sets the primary variants for light and dark mode', () => {
    const css = primaryColorCss('#C2410C', '#FB923C');
    expect(css).toContain(':root { --ion-color-primary: #c2410c;');
    expect(css).toContain('--ion-color-primary-tint: #c85424;');
    expect(css).toContain(':root.ion-palette-dark { --ion-color-primary: #fb923c;');
    expect(css).not.toContain('prefers-color-scheme');
    expect(css).toContain('--ion-color-primary-shade: #dd8035;');
  });
});
