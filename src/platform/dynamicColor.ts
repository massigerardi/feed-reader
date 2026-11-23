import { registerPlugin, WebPlugin } from '@capacitor/core';

// Material You accent colours as #RRGGBB, from the app-local Android plugin (API 31+).
export type DynamicColors = { available: true; light: string; dark: string } | { available: false };

interface DynamicColorPlugin {
  getColors(): Promise<DynamicColors>;
}

class DynamicColorWeb extends WebPlugin implements DynamicColorPlugin {
  async getColors(): Promise<DynamicColors> {
    return { available: false };
  }
}

const DynamicColor = registerPlugin<DynamicColorPlugin>('DynamicColor', {
  web: () => new DynamicColorWeb(),
});

export function getDynamicColors(): Promise<DynamicColors> {
  return DynamicColor.getColors();
}
