import type { Config } from 'tailwindcss';

export default {
  // Explicit scan globs. Leaving this empty disables class generation for every
  // utility that is not used inside main.css — which silently killed all
  // responsive (sm:/md:/lg:/xl:) variants across the app.
  content: [
    './app/**/*.{vue,js,ts}',
    './app.vue',
    './error.vue',
    './node_modules/@nuxtjs/tailwindcss/dist/**/*.{js,mjs}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // INVERTED neutral ramp — dark theme.
        // Values map 1:1 onto existing usage (bg-white, text-gray-900,
        // border-gray-200 …) so every page flips dark without logic changes.
        gray: {
          50: '#0E0E0E', // page background
          100: '#131313', // surface-container-low
          200: '#1F1E1E', // hairline border
          300: '#2A2929', // strong divider
          400: '#777575', // faint text / outline
          500: '#8E8C8C', // muted text
          600: '#ADAAAA', // secondary text / on-surface-variant
          700: '#D4D1D1', // strong text
          800: '#E8E6E6', // near-white text
          900: '#FFFFFF', // primary text
          950: '#FAFAFA',
        },

        // Cards use the `surface` token (#111111), NOT `bg-white`.
        // `white` stays real white so `text-white` remains primary text.
        background: '#0E0E0E',
        foreground: '#FFFFFF',
        surface: '#111111',
        'surface-raised': '#1A1919',
        'surface-container-high': '#201F1F',

        border: {
          DEFAULT: '#1F1E1E', // hairline
          dim: '#131313',
          dark: '#2A2929', // strong divider
        },

        muted: {
          DEFAULT: '#131313',
          foreground: '#8E8C8C',
        },

        accent: {
          DEFAULT: '#262626',
          foreground: '#FFFFFF',
        },

        card: {
          DEFAULT: '#111111',
          foreground: '#FFFFFF',
        },

        // Primary — blue
        primary: {
          50: '#191B2B', // dark tinted active bg
          100: '#22263C',
          200: '#1E3A8A',
          300: '#2563EB',
          400: '#3B82F6',
          500: '#3B82F6',
          600: '#2F6FEB',
          700: '#2559C4',
          800: '#1B4193',
          900: '#85ADFF',
          950: '#0D1B33',
        },

        // Semantic — dark tints for pills / icon tiles
        destructive: {
          DEFAULT: '#F43F5E',
          foreground: '#FFFFFF',
          muted: '#2A1116',
        },
        success: {
          DEFAULT: '#10B981',
          foreground: '#FFFFFF',
          muted: '#08251C',
        },
        warning: {
          DEFAULT: '#F59E0B',
          foreground: '#FFFFFF',
          muted: '#2A1D05',
        },
        info: {
          DEFAULT: '#06B6D4',
          muted: '#06232A',
        },
        violet: {
          DEFAULT: '#A855F7',
          muted: '#221030',
        },

        // Chart series
        chart: {
          in: '#10B981',
          out: '#F43F5E',
          neutral: '#3F3F46',
          primary: '#FAFAFA',
          grid: 'rgba(255,255,255,0.06)',
          tick: '#71717A',
        },

        sidebar: {
          DEFAULT: '#0E0E0E',
          foreground: '#ADAAAA',
          active: '#1A1A1A',
          'active-foreground': '#FFFFFF',
          border: '#1F1E1E',
        },
      },

      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          'sans-serif',
          'Apple Color Emoji',
          'Segoe UI Emoji',
          'Segoe UI Symbol',
          'Noto Color Emoji',
        ],
        mono: [
          'JetBrains Mono',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'Liberation Mono',
          'Courier New',
          'monospace',
        ],
      },

      fontSize: {
        xs: ['0.75rem', { lineHeight: '1rem' }],
        sm: ['0.875rem', { lineHeight: '1.25rem' }],
        base: ['1rem', { lineHeight: '1.5rem' }],
        lg: ['1.125rem', { lineHeight: '1.75rem' }],
        xl: ['1.25rem', { lineHeight: '1.75rem' }],
        '2xl': ['1.5rem', { lineHeight: '2rem' }],
        '3xl': ['1.875rem', { lineHeight: '2.25rem' }],
      },

      borderRadius: {
        DEFAULT: '0.5rem', // 8px — controls
        sm: '0.375rem', // 6px
        md: '0.5rem', // 8px
        lg: '0.5rem', // 8px
        xl: '0.75rem', // 12px — cards
        '2xl': '1rem', // 16px
      },

      // No drop shadows on near-black. Use hairline borders + a top inner
      // highlight to lift surfaces, matching the Stitch design system.
      boxShadow: {
        none: 'none',
        sm: 'inset 0 1px 0 rgba(255,255,255,0.05)',
        DEFAULT: 'inset 0 1px 0 rgba(255,255,255,0.05)',
        md: 'inset 0 1px 0 rgba(255,255,255,0.05)',
        lg: '0 12px 32px -8px rgba(0,0,0,0.7)',
        xl: '0 24px 48px -12px rgba(0,0,0,0.8)',
        'inner-sm': 'inset 0 1px 2px 0 rgba(0,0,0,0.4)',
        glow: '0 0 0 1px rgba(255,255,255,0.08)',
      },

      keyframes: {
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'slide-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(0.96)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'draw-in': {
          '0%': { strokeDashoffset: '1000' },
          '100%': { strokeDashoffset: '0' },
        },
        'grow-up': {
          '0%': { transform: 'scaleY(0)' },
          '100%': { transform: 'scaleY(1)' },
        },
      },

      animation: {
        'fade-in': 'fade-in 0.2s ease-out',
        'slide-up': 'slide-up 0.3s ease-out',
        'scale-in': 'scale-in 0.2s ease-out',
        'draw-in': 'draw-in 1.1s cubic-bezier(0.22,1,0.36,1) forwards',
        'grow-up': 'grow-up 0.7s cubic-bezier(0.22,1,0.36,1) forwards',
      },
    },
  },
  plugins: [],
} satisfies Config;