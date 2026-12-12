export type DeviceKind = 'phone' | 'tablet' | 'laptop' | 'desktop';

export interface DevicePreset {
  name: string;
  w: number;
  h: number;
  kind: DeviceKind;
}

/** Modern, sensible viewport sizes (CSS px, portrait-natural for handhelds). */
export const DEVICE_PRESETS: DevicePreset[] = [
  { name: 'iPhone SE', w: 375, h: 667, kind: 'phone' },
  { name: 'iPhone 15', w: 393, h: 852, kind: 'phone' },
  { name: 'iPhone 15 Pro Max', w: 430, h: 932, kind: 'phone' },
  { name: 'Pixel 7', w: 412, h: 915, kind: 'phone' },
  { name: 'Galaxy S23', w: 360, h: 780, kind: 'phone' },
  { name: 'iPad mini', w: 768, h: 1024, kind: 'tablet' },
  { name: 'iPad Pro 11"', w: 834, h: 1194, kind: 'tablet' },
  { name: 'iPad Pro 12.9"', w: 1024, h: 1366, kind: 'tablet' },
  { name: 'Surface Pro', w: 912, h: 1368, kind: 'tablet' },
  { name: 'Laptop', w: 1280, h: 800, kind: 'laptop' },
  { name: 'MacBook Air', w: 1440, h: 900, kind: 'laptop' },
  { name: 'Desktop', w: 1536, h: 864, kind: 'desktop' },
  { name: 'Full HD', w: 1920, h: 1080, kind: 'desktop' },
];

/** Opens with one phone, one tablet and one laptop. */
export const DEFAULT_DEVICES = ['iPhone 15', 'iPad mini', 'Laptop'];

export const KIND_LABEL: Record<DeviceKind, string> = {
  phone: 'Phones',
  tablet: 'Tablets',
  laptop: 'Laptops',
  desktop: 'Desktops',
};

/** Order used to group the "Add device" menu. */
export const KIND_ORDER: DeviceKind[] = ['phone', 'tablet', 'laptop', 'desktop'];

/** Quick one-click device sets for the toolbar group toggle. */
export const DEVICE_GROUPS: { label: string; devices: string[] }[] = [
  { label: 'Default', devices: DEFAULT_DEVICES },
  { label: 'Phones', devices: ['iPhone SE', 'iPhone 15', 'Pixel 7'] },
  { label: 'Tablets', devices: ['iPad mini', 'iPad Pro 11"'] },
  { label: 'Desktop', devices: ['Laptop', 'Desktop', 'Full HD'] },
];

/** Resolve preset names to presets, dropping any that no longer exist. */
export function presetsByName(names: string[]): DevicePreset[] {
  return names
    .map((n) => DEVICE_PRESETS.find((p) => p.name === n))
    .filter((p): p is DevicePreset => Boolean(p));
}
