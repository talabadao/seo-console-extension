export interface DevicePreset {
  name: string;
  w: number;
  h: number;
  kind: 'phone' | 'tablet' | 'laptop' | 'desktop';
}

export const DEVICE_PRESETS: DevicePreset[] = [
  { name: 'Mobile S', w: 360, h: 640, kind: 'phone' },
  { name: 'iPhone SE', w: 375, h: 667, kind: 'phone' },
  { name: 'iPhone 15', w: 393, h: 852, kind: 'phone' },
  { name: 'Pixel 7', w: 412, h: 915, kind: 'phone' },
  { name: 'iPad mini', w: 768, h: 1024, kind: 'tablet' },
  { name: 'iPad Pro 11"', w: 834, h: 1194, kind: 'tablet' },
  { name: 'Surface', w: 912, h: 1368, kind: 'tablet' },
  { name: 'Laptop', w: 1280, h: 800, kind: 'laptop' },
  { name: 'Desktop', w: 1440, h: 900, kind: 'desktop' },
  { name: 'Full HD', w: 1920, h: 1080, kind: 'desktop' },
];

export const DEFAULT_DEVICES = ['iPhone 15', 'iPad mini', 'Laptop'];
