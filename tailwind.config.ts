import type { Config } from 'tailwindcss';

const config: Config = {
  // Resolved from this file, not the working directory, so any start folder finds the classes.
  content: { relative: true, files: ['./src/**/*.{ts,tsx}'] },
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: '#1C1917',
          soft: '#44403C',
          muted: '#78716C',
          faint: '#A8A29E',
        },
        cream: { soft: '#F5F1EA', line: '#EAE4DA' },
        brand: { DEFAULT: '#EA5A2A', hover: '#D64C1F' },
        green: { DEFAULT: '#168A4C', tint: '#E8F3EA' },
        // Only for validation errors, destructive actions and below-pass marks.
        danger: { DEFAULT: '#B42318', tint: '#FBEAE8' },
      },
      fontFamily: {
        display: ['var(--font-sora)', 'system-ui', 'sans-serif'],
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
      },
      maxWidth: { content: '1280px' },
      boxShadow: {
        soft: '0 1px 2px rgba(28,25,23,0.04), 0 8px 24px -12px rgba(28,25,23,0.12)',
        lift: '0 2px 4px rgba(28,25,23,0.04), 0 16px 32px -16px rgba(28,25,23,0.22)',
      },
    },
  },
  plugins: [],
};

export default config;
