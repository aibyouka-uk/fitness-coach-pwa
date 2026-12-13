/** @type {import('tailwindcss').Config} */
const v = (n) => 'var(--' + n + ')';
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: Object.fromEntries(['bg','card','ink','muted','line','accent','accent-soft','warn','warn-soft','bad','gym','bike','pool','other','commute','cardio'].map((n) => [n, v(n)])),
      fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
      borderRadius: { card: '16px', tile: '12px', btn: '12px', input: '10px' },
      maxWidth: { app: '560px' }
    }
  },
  plugins: []
};
