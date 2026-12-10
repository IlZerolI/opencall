/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#08080b',
          900: '#0b0b10',
          850: '#101017',
          800: '#14141d',
          750: '#191922',
          700: '#1f1f2b',
          600: '#2a2a38',
          500: '#3a3a4a',
        },
        accent: {
          50: '#f2f0ff',
          100: '#e5e0ff',
          200: '#cbc2ff',
          300: '#ab9cff',
          400: '#8b74fb',
          500: '#7357ef',
          600: '#6242d8',
          700: '#5234b0',
          800: '#402a8b',
          900: '#2e1f63',
        },
        success: '#3ecf8e',
        warning: '#e8b04b',
        danger: '#f0666b',
        info: '#5aa9f0',
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 0 rgba(255,255,255,0.03) inset, 0 12px 32px -24px rgba(0,0,0,0.9)',
        pop: '0 24px 80px -40px rgba(0,0,0,0.95)',
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.125rem',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in': {
          from: { opacity: '0', transform: 'translateY(8px) scale(0.99)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 180ms ease-out',
        'slide-in': 'slide-in 200ms cubic-bezier(0.16,1,0.3,1)',
        shimmer: 'shimmer 1.6s infinite',
      },
    },
  },
  plugins: [],
};
