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
    permissions: ['storage'],
    // Same origin as the content scripts; declared so Firefox can re-request it from the popup.
    host_permissions: ['*://www.youtube.com/*'],
    icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
    action: { default_title: 'Better YT Playlists' },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: '{2d571678-e563-4f90-94be-d465562d1a4a}', // permanent: AMO ties the listing to it
              strict_min_version: '128.0',
            },
          },
        }
      : { minimum_chrome_version: '111' }),
  }),
  vite: () => ({
    oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  }),
});
