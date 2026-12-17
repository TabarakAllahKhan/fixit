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
        'warning-soft': '#FBF1DD',
        error: '#D85C52',
        'error-soft': '#FDF0EF',
        // Blue auth screens (theme.ts `authColors`), approved mockup 2026-12-15.
        auth: {
          brand: '#0B5CF0',
          'brand-pressed': '#0848C4',
          'brand-deep': '#0638B5',
          'brand-soft': '#EAF1FF',
          'brand-tint': '#E5EEFF',
          'brand-off': '#C9D6F0',
          accent: '#3FB8FF',
          online: '#5CF2A0',
          surface: '#FFFFFF',
          background: '#F2F5FB',
          border: '#E1E7F2',
          text: '#0B1B3F',
          'text-secondary': '#45536F',
          'text-muted': '#5E6B88',
          success: '#0E7A3E',
          'success-soft': '#E3F6EA',
          'success-border': '#9CD8B3',
          'success-wash': '#F6FCF8',
          warning: '#9A5806',
          'warning-bright': '#E28A08',
          'warning-soft': '#FFF3DD',
          'warning-border': '#F0C27A',
          'warning-wash': '#FFFAF1',
          neutral: '#9AA6BD',
          error: '#C42A1E',
          'error-soft': '#FDE8E6',
          'error-wash': '#FFF8F7',
        },
        // Sticker scanner camera (theme.ts `scanColors`).
        scan: {
          camera: '#05091A',
          pill: 'rgba(5, 18, 52, 0.55)',
          glass: 'rgba(255, 255, 255, 0.16)',
          'glass-soft': 'rgba(255, 255, 255, 0.12)',
          'glass-border': 'rgba(255, 255, 255, 0.25)',
          'step-track': 'rgba(255, 255, 255, 0.25)',
          'step-text': 'rgba(255, 255, 255, 0.75)',
          'hotspot-halo': 'rgba(63, 184, 255, 0.35)',
          thumb: '#22355E',
          'photo-shade': 'rgba(5, 18, 52, 0.35)',
        },
        // Notifications screen (theme.ts `notificationColors`).
        notify: {
          'tech-bg': '#FFF8F7',
          'tech-border': '#F6C9C4',
          'read-bg': '#FBFCFE',
          glass: 'rgba(255, 255, 255, 0.16)',
          'glass-border': 'rgba(255, 255, 255, 0.25)',
          badge: '#C42A1E',
        },
        // Blue Appliance details (theme.ts `detailsColors`).
        details: {
          art: 'rgba(255, 255, 255, 0.96)',
          'tag-border': 'rgba(255, 255, 255, 0.24)',
          'neutral-soft': '#ECEFF5',
          'warning-soft': '#FFF3DD',
          'error-border': '#F6C9C4',
          outline: '#CDD7E8',
          scrim: 'rgba(5, 14, 40, 0.48)',
        },
        // Blue Appliances tab (theme.ts `appliancesColors`).
        appliances: {
          ring: 'rgba(255, 255, 255, 0.07)',
          glass: 'rgba(255, 255, 255, 0.14)',
          'glass-border': 'rgba(255, 255, 255, 0.22)',
          pill: 'rgba(255, 255, 255, 0.18)',
          'pill-border': 'rgba(255, 255, 255, 0.3)',
        },
        // Blue Profile screen (theme.ts `profileBlueColors`).
        profile: {
          skeleton: '#E6ECF6',
          ring: 'rgba(255, 255, 255, 0.07)',
          eyebrow: 'rgba(255, 255, 255, 0.16)',
          'eyebrow-border': 'rgba(255, 255, 255, 0.28)',
          scrim: 'rgba(5, 18, 52, 0.5)',
        },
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
        // Home roles (approved Penpot Home 01–03); mirrored in theme.ts `homeType`.
        'tab-label': ['11px', { lineHeight: '14px' }],
        eyebrow: ['11px', { lineHeight: '14px', letterSpacing: '1.2px' }],
        status: ['11px', { lineHeight: '13px', letterSpacing: '0.4px' }],
        'body-sm': ['13px', { lineHeight: '18px' }],
        'card-title': ['15px', { lineHeight: '20px' }],
        // Diagnosis chat message text; mirrored in theme.ts `chatType`.
        chat: ['15px', { lineHeight: '22px' }],
        'section-title': ['17px', { lineHeight: '22px' }],
        username: ['20px', { lineHeight: '25px' }],
        'hero-title': ['22px', { lineHeight: '28px' }],
        'hero-title-compact': ['20px', { lineHeight: '24px' }],
      },
      borderRadius: {
        field: '16px',
        card: '16px',
        hero: '24px',
        dock: '24px',
        badge: '10px',
        bubble: '20px',
        composer: '24px',
        sheet: '32px',
        pill: '999px',
      },
      boxShadow: {
        // Blue auth elevations (theme.ts `authShadows`).
        'auth-cta': '0px 12px 28px 0px rgba(11, 92, 240, 0.35)',
        'auth-action-bar': '0px 16px 36px 0px rgba(3, 20, 80, 0.3)',
        'auth-sheet': '0px -18px 40px 0px rgba(3, 20, 80, 0.18)',
        'auth-tile': '0px 10px 22px 0px rgba(3, 20, 80, 0.3)',
        'auth-card': '0px 24px 50px 0px rgba(0, 10, 40, 0.45)',
        // Blue Home (theme.ts `homeBlueShadows`).
        'home-card': '0px 8px 24px 0px rgba(11, 40, 110, 0.07)',
        'home-logo-tile': '0px 6px 16px 0px rgba(3, 20, 80, 0.3)',
        'home-dial-icon': '0px 6px 12px 0px rgba(6, 56, 181, 0.3)',
        // Notifications (theme.ts `notificationShadows`).
        'notify-act-live': '0px 6px 14px 0px rgba(11, 92, 240, 0.25)',
        'notify-act-tech': '0px 6px 14px 0px rgba(196, 42, 30, 0.22)',
        // Blue Profile (theme.ts `profileBlueShadows`).
        'profile-avatar': '0px 16px 32px 0px rgba(3, 20, 80, 0.35)',
        'profile-badge': '0px 8px 16px 0px rgba(3, 20, 80, 0.3)',
        'profile-sheet': '0px -16px 40px 0px rgba(5, 18, 52, 0.2)',
        'profile-danger': '0px 12px 24px 0px rgba(196, 42, 30, 0.3)',
        // Blue Appliance details (theme.ts `detailsShadows`).
        'details-art': '0px 0px 0px 10px rgba(255, 255, 255, 0.12), 0px 20px 40px 0px rgba(3, 20, 80, 0.35)',
        'details-current': '0px 0px 0px 2px #0B5CF0, 0px 8px 24px 0px rgba(11, 40, 110, 0.07)',
        'details-dialog': '0px 24px 60px 0px rgba(5, 14, 40, 0.35)',
        'details-app-icon': '0px 10px 22px 0px rgba(11, 92, 240, 0.25)',
        // Blue Appliances tab (theme.ts `appliancesShadows`).
        'appliances-spot': '0px 14px 24px 0px rgba(6, 56, 181, 0.3)',
        'appliances-spot-cta': '0px 10px 24px 0px rgba(3, 20, 80, 0.25)',
        sheet: '0px -8px 32px 0px rgba(25, 39, 34, 0.05)',
        cta: '0px 8px 16px 0px rgba(23, 107, 91, 0.18)',
        'action-bar': '0px 12px 32px 0px rgba(25, 39, 34, 0.08)',
        segment: '0px 4px 12px 0px rgba(25, 39, 34, 0.08)',
        'focus-ring': '0px 0px 0px 4px #E8F2EF',
        // Home elevations (approved Penpot Home 01); mirrored in theme.ts `shadows`.
        card: '0px 2px 8px 0px rgba(25, 39, 34, 0.06)',
        'hero-cta': '0px 6px 14px 0px rgba(11, 63, 52, 0.45)',
        menu: '0px 8px 24px 0px rgba(25, 39, 34, 0.16)',
        dock: '0px 1px 2px 0px rgba(25, 39, 34, 0.08), 0px 6px 16px 0px rgba(25, 39, 34, 0.12)',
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
