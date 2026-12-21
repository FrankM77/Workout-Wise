/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#171720',
        surface: '#242430',
        'surface-elevated': '#2b2b39',
        'surface-subtle': '#1e1e29',
        'surface-warm': '#292723',
        coral: {
          DEFAULT: '#e74770',
          hover: '#f0547c',
          active: '#d13a61',
          muted: 'rgba(231, 71, 112, 0.16)',
        },
        lavender: {
          DEFAULT: '#9a99aa',
          dim: '#757487',
          bright: '#c6c5d4',
        },
        sun: {
          DEFAULT: '#e8db7d',
          soft: 'rgba(232, 219, 125, 0.14)',
        },
        recovery: {
          rested: '#5cc976',
          ready: '#a5d460',
          moderate: '#e8db7d',
          recovering: '#f0944d',
          fatigued: '#e85858',
        },
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          'Inter',
          'system-ui',
          'sans-serif',
        ],
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.35rem',
      },
      boxShadow: {
        card: '0 8px 24px -8px rgba(0, 0, 0, 0.45)',
        sheet: '0 -12px 40px rgba(0, 0, 0, 0.6)',
        coral: '0 8px 24px -6px rgba(231, 71, 112, 0.45)',
      },
    },
  },
  plugins: [],
};
