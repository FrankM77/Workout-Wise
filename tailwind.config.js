/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--raw-canvas) / <alpha-value>)',
        surface: 'rgb(var(--raw-surface) / <alpha-value>)',
        'surface-elevated': 'rgb(var(--raw-surface-elevated) / <alpha-value>)',
        'surface-subtle': 'rgb(var(--raw-surface-subtle) / <alpha-value>)',
        'surface-warm': 'rgb(var(--raw-surface-warm) / <alpha-value>)',
        coral: {
          DEFAULT: 'rgb(var(--raw-accent-primary) / <alpha-value>)',
          hover: 'rgb(var(--raw-accent-primary-hover) / <alpha-value>)',
          active: 'rgb(var(--raw-accent-primary-active) / <alpha-value>)',
          muted: 'var(--color-accent-soft)',
        },
        lavender: {
          DEFAULT: 'rgb(var(--raw-text-secondary) / <alpha-value>)',
          dim: 'rgb(var(--raw-text-muted) / <alpha-value>)',
          bright: 'rgb(var(--raw-text-bright) / <alpha-value>)',
        },
        sun: {
          DEFAULT: 'rgb(var(--raw-accent-warm) / <alpha-value>)',
          soft: 'var(--color-accent-warm-soft)',
        },
        readiness: {
          fresh: 'rgb(var(--raw-readiness-fresh) / <alpha-value>)',
          ready: 'rgb(var(--raw-readiness-ready) / <alpha-value>)',
          moderate: 'rgb(var(--raw-readiness-moderate) / <alpha-value>)',
          recovering: 'rgb(var(--raw-readiness-recovering) / <alpha-value>)',
          fatigued: 'rgb(var(--raw-readiness-fatigued) / <alpha-value>)',
        },
        recovery: {
          rested: 'rgb(var(--raw-recovery-rested) / <alpha-value>)',
          ready: 'rgb(var(--raw-recovery-ready) / <alpha-value>)',
          moderate: 'rgb(var(--raw-recovery-moderate) / <alpha-value>)',
          recovering: 'rgb(var(--raw-recovery-recovering) / <alpha-value>)',
          fatigued: 'rgb(var(--raw-recovery-fatigued) / <alpha-value>)',
        },
      },
      borderColor: {
        subtle: 'var(--color-border-subtle)',
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        mono: ['var(--font-mono)'],
      },
      borderRadius: {
        '2xl': 'var(--radius-control)',
        '3xl': '1.35rem',
        card: 'var(--radius-card)',
        'card-compact': 'var(--radius-card-compact)',
        input: 'var(--radius-input)',
        sheet: 'var(--radius-sheet)',
        button: 'var(--radius-button)',
        pill: 'var(--radius-pill)',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        sheet: 'var(--shadow-sheet)',
        coral: 'var(--shadow-coral)',
      },
    },
  },
  plugins: [],
};
