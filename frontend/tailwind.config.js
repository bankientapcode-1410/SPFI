/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        smart: {
          navy: '#111827',
          blue: '#1A44D8',
          'blue-hover': '#1536B0',
          cyan: '#0E7490',
          red: '#DC2626',
          bg: '#F5F7FA',
          raised: '#ECEFF4',
          border: '#E2E7EE',
        },
        ink: {
          bg: '#F5F7FA',
          card: '#FFFFFF',
          raised: '#ECEFF4',
          primary: '#111827',
          secondary: '#4B5565',
          muted: '#6B7487',
        }
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      transitionTimingFunction: {
        smooth: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      boxShadow: {
        'ink-xs': '0 1px 2px rgba(17, 24, 39, 0.05)',
        'ink-float': '0 8px 24px rgba(17, 24, 39, 0.06)',
      }
    },
  },
  plugins: [],
}
