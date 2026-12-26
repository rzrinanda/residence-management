/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          pine: 'rgb(var(--brand-pine) / <alpha-value>)',
          ink: 'rgb(var(--brand-ink) / <alpha-value>)',
          forest: 'rgb(var(--brand-forest) / <alpha-value>)',
          gevi: 'rgb(var(--brand-gevi) / <alpha-value>)',
          lecis: 'rgb(var(--brand-lecis) / <alpha-value>)',
          cream: 'rgb(var(--brand-cream) / <alpha-value>)',
          sky: 'rgb(var(--brand-sky) / <alpha-value>)',
          skyDeep: 'rgb(var(--brand-sky-deep) / <alpha-value>)',
          terracotta: 'rgb(var(--brand-terracotta) / <alpha-value>)',
          alert: 'rgb(var(--brand-alert) / <alpha-value>)',
          gold: 'rgb(var(--brand-gold) / <alpha-value>)',
          stone: 'rgb(var(--brand-stone) / <alpha-value>)',
          muted: 'rgb(var(--brand-muted) / <alpha-value>)',
        },
        pillar: {
          air: '#1F75B0',
          airBright: '#2C8FD3',
          keamanan: '#234269',
          sampah: '#257739',
        },
      },
      fontFamily: {
        sans: [
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          'sans-serif',
        ],
      },
      borderRadius: {
        card: '14px',
        control: '10px',
      },
    },
  },
  plugins: [],
};
