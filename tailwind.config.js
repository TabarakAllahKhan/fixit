/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{js,jsx,ts,tsx}',
    './components/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [require('nativewind/preset')],
  // The app is light-only. NativeWind's default 'media' mode throws
  // "Cannot manually set color scheme" in its web runtime, so use 'class'.
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Approved Fixit tokens (Penpot "Brand Assets" + "Auth" library colors).
        // Mirrored in src/constants/theme.ts under the same semantic names.
        // The brand color is `brand` (never `primary`): `text-primary` is the
        // primary *text* role, defined under textColor below.
        brand: '#176B5B',
        'brand-pressed': '#12574A',
        'brand-soft': '#E8F2EF',
        background: '#F6F8F5',
        accent: '#D6ED83',
        border: { DEFAULT: '#E7ECE8', input: '#8A9590' },
        'error-strong': '#B23F36',
        ivory: '#F6F8F5',
        surface: '#FFFFFF',
        'surface-alt': '#FBFCFA',
        heading: '#192722',
        secondary: '#68756E',
        muted: '#8A9590',
        line: '#E7ECE8',
        'line-strong': '#D3DDD7',
        lime: '#D6ED83',
        'lime-soft': '#F3F9DD',
        success: '#27845B',
        warning: '#E6A23C',
        error: '#D85C52',
        'error-soft': '#FDF0EF',
      },
      // Text roles (theme.ts colors.textPrimary / textSecondary / textMuted / textOnBrand).
      textColor: {
        primary: '#192722',
        secondary: '#68756E',
        muted: '#8A9590',
        'on-brand': '#FFFFFF',
      },
      // Type scale from the approved Auth boards (size / line height / tracking).
      fontSize: {
        display: ['32px', { lineHeight: '40px', letterSpacing: '-0.8px' }],
        headline: ['28px', { lineHeight: '36px', letterSpacing: '-0.6px' }],
        'title-compact': ['24px', { lineHeight: '32px', letterSpacing: '-0.6px' }],
        'body-lg': ['16px', { lineHeight: '24px' }],
        body: ['14px', { lineHeight: '20px' }],
        label: ['13px', { lineHeight: '16px' }],
        caption: ['12px', { lineHeight: '16px' }],
      },
      borderRadius: {
        field: '16px',
        sheet: '32px',
        pill: '999px',
      },
      boxShadow: {
        sheet: '0px -8px 32px 0px rgba(25, 39, 34, 0.05)',
        cta: '0px 8px 16px 0px rgba(23, 107, 91, 0.18)',
        'action-bar': '0px 12px 32px 0px rgba(25, 39, 34, 0.08)',
        segment: '0px 4px 12px 0px rgba(25, 39, 34, 0.08)',
        'focus-ring': '0px 0px 0px 4px #E8F2EF',
      },
      fontFamily: {
        manrope: ['Manrope_400Regular'],
        'manrope-medium': ['Manrope_500Medium'],
        'manrope-semibold': ['Manrope_600SemiBold'],
        'manrope-bold': ['Manrope_700Bold'],
      },
    },
  },
  plugins: [],
};
