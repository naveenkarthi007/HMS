import defaultTheme from 'tailwindcss/defaultTheme';
import colors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', ...defaultTheme.fontFamily.sans],
      },
      colors: {
        primary: colors.purple,
      },
      boxShadow: {
        soft: '0 1px 2px 0 rgb(15 23 42 / 0.04), 0 4px 10px -2px rgb(15 23 42 / 0.06), inset 0 1px 0 0 rgb(255 255 255 / 0.9)',
        'soft-md':
          '0 4px 8px -2px rgb(15 23 42 / 0.06), 0 12px 24px -6px rgb(88 28 135 / 0.12), inset 0 1px 0 0 rgb(255 255 255 / 0.95)',
        'soft-lg':
          '0 10px 20px -6px rgb(15 23 42 / 0.14), 0 24px 48px -12px rgb(88 28 135 / 0.22), inset 0 1px 0 0 rgb(255 255 255 / 0.9)',
        'glow-primary':
          '0 4px 12px -2px rgb(147 51 234 / 0.38), inset 0 1px 1px 0 rgb(255 255 255 / 0.45), inset 0 -2px 4px 0 rgb(88 28 135 / 0.28)',
        '3d-card':
          '0 1px 2px rgb(15 23 42 / 0.05), 0 6px 14px -3px rgb(15 23 42 / 0.07), 0 14px 28px -8px rgb(88 28 135 / 0.08), inset 0 1px 0 0 rgb(255 255 255 / 0.95)',
        '3d-card-hover':
          '0 4px 8px rgb(15 23 42 / 0.06), 0 14px 26px -6px rgb(15 23 42 / 0.1), 0 24px 40px -10px rgb(124 58 237 / 0.16), inset 0 1px 0 0 rgb(255 255 255 / 1)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(8px) scale(0.99)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.2s ease-out',
        'slide-up': 'slide-up 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
};
