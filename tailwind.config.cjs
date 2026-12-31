/** Tailwind em build (antes vinha do CDN de desenvolvimento, que trava a 1ª pintura da página). */
module.exports = {
  content: ['./index.html', './index.tsx', './App.tsx', './types.ts', './components/**/*.{ts,tsx}', './services/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        lyvo: {
          primary: '#0D9488', light: '#5EE3C1', mid: '#12C2B4', dark: '#00877E',
          secondary: '#10B981', accent: '#5EE3C1', ink: '#050A14',
          text: '#0B1426', subtext: '#64748B', bg: '#F5F7FA',
        },
      },
      fontFamily: { poppins: ['Poppins', 'Inter', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
};
