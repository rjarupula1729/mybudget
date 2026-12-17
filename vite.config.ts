import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(String(Date.now())),
  },
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'My Budget',
        short_name: 'Budget',
        description:
          'Personal budget tracker — expenses, EMIs, savings goals and spending insights.',
        theme_color: '#0d9488',
        background_color: '#f4f6f8',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        share_target: {
          action: '.',
          method: 'GET',
          params: {
            title: 'title',
            text: 'shared_text',
            url: 'url',
          },
        },
        shortcuts: [
          {
            name: 'Add expense',
            short_name: 'Expense',
            url: './?add=expense',
            icons: [
              {
                src: 'icons/icon-192.png',
                sizes: '192x192',
                type: 'image/png',
              },
            ],
          },
        ],
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
});
