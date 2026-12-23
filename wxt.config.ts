import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

// WXT config: https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'SEO Console',
    description:
      'On-page SEO inspector: status codes, redirects, meta tags, headings, images, links, indexability, Core Web Vitals and technology detection, plus an element inspector, colour eyedropper, screenshot studio and responsive viewer.',
    version: '2.4.0',
    permissions: [
      'activeTab',
      'storage',
      'sidePanel',
      'webRequest',
      'webNavigation',
      'tabs',
      'contentSettings',
      'declarativeNetRequest',
      'clipboardWrite',
    ],
    // webRequest needs host access to read status codes / response headers and for
    // the background worker to check cross-origin links. For a later release this can
    // be narrowed to optional_host_permissions (see README). Kept broad so the tool
    // works out of the box.
    host_permissions: ['<all_urls>'],
    // The bare "S" mark on transparent. icons = the ink mark (fallback); icon_variants
    // swaps to a white mark on dark toolbars (Chrome 128+) so it stays legible either
    // way. No action.default_icon, so the toolbar icon inherits these variants.
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    icon_variants: [
      { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png', 128: 'icon/128.png', color_schemes: ['light'] },
      { 16: 'icon/16-dark.png', 32: 'icon/32-dark.png', 48: 'icon/48-dark.png', 128: 'icon/128-dark.png', color_schemes: ['dark'] },
    ],
    action: {
      default_title: 'Open SEO Console',
    },
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
