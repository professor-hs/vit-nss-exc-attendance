/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F7F8F5',
        surface: '#FFFFFF',
        ink: '#20251F',
        muted: '#5F665E',
        subtle: '#70766F',
        line: '#E4E7E1',
        forest: {
          DEFAULT: '#286343',
          hover: '#1F4F35',
          dark: '#193D29',
          ring: '#286343',
        },
        sage: {
          DEFAULT: '#E9F0EA',
          soft: '#F2F6F2',
          border: '#CFE0D2',
        },
        danger: {
          DEFAULT: '#B42318',
          bg: '#FEF3F2',
          border: '#FECDCA',
        },
        success: {
          DEFAULT: '#267348',
          bg: '#ECFDF3',
          border: '#ABEFC6',
        },
        warning: {
          DEFAULT: '#9A6700',
          bg: '#FFF8EB',
          border: '#F5D598',
        },
      },
      fontFamily: {
        sans: [
          'Avenir Next',
          'Helvetica Neue',
          'Arial',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(32, 37, 31, 0.04)',
        elevated: '0 8px 24px -8px rgba(32, 37, 31, 0.08), 0 2px 6px -2px rgba(32, 37, 31, 0.04)',
      },
    },
  },
  plugins: [],
};
