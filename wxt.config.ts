import { defineConfig } from 'wxt';

// https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  imports: false, // explicit imports everywhere: easier to read and grep
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    // Neither shows an install warning. "alarms" times the automatic backups.
    permissions: ['storage', 'alarms'],
    // Asked for only when the user turns on automatic backups. Never make it required: Chrome
    // would disable the extension for every existing user until they accept.
    optional_permissions: ['downloads'],
    // Same origin as the content scripts; declared so Firefox can re-request it from the popup.
    host_permissions: ['*://www.youtube.com/*'],
    icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
    action: { default_title: 'Better YT Playlists' },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: '{2d571678-e563-4f90-94be-d465562d1a4a}', // permanent: AMO ties the listing to it
              // 140 = current ESR, and the first version that knows data_collection_permissions.
              strict_min_version: '140.0',
              // Required by AMO for new add-ons: nothing is collected or transmitted.
              data_collection_permissions: { required: ['none'] },
            },
            gecko_android: { strict_min_version: '142.0' }, // same key, added later on Android
          },
        }
      : { minimum_chrome_version: '111' }),
  }),
  zip: {
    // AMO sources zip: never ship test screenshots (real account pages), the signed-in test
    // profiles, or store API keys.
    excludeSources: ['test-results/**', '.e2e/**', '.env.submit', '.env*.local'],
  },
  vite: () => ({
    oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  }),
});
