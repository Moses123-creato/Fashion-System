// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  // DevTools took 24s+ to set up and blocked the dev server from binding.
  // Disabled for now; re-enable with Shift+Alt+D once the UI work is done.
  devtools: { enabled: false },

  modules: [
    '@nuxthub/core',
    '@nuxt/fonts',
    '@nuxt/icon',
    '@nuxtjs/tailwindcss',
    'nuxt-auth-utils',
    '@pinia/nuxt',
  ],

  // Point the module at our stylesheet. Without this it injects its own default
  // CSS and everything in app/assets/css/main.css (base layer, .micro-label,
  // .hairline-card, .scrollbar-hide) is silently dropped.
  tailwindcss: {
    cssPath: '~/assets/css/main.css',
  },

  fonts: {
    provider: 'none',
  },

  hub: {
    database: true,
    kv: true,
  },

  // Runtime config for admin operations
  runtimeConfig: {
    // Server-only (not exposed to client)
    adminSecretKey: '', // Set via NUXT_ADMIN_SECRET_KEY env var
    session: {
      cookie: {
        secure: process.env.NODE_ENV === 'production',
      },
    },
    // Public config (exposed to client)
    public: {
      demo: false, // Set via NUXT_PUBLIC_DEMO env var
    },
  },

  // Pinia configuration
  pinia: {
    storesDirs: ['./app/stores/**'],
  },
});
