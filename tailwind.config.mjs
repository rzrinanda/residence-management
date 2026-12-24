/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          pine: '#14341B',
          ink: '#1F5829',
          forest: '#2E7635',
          gevi: '#4CAC54',
          lecis: '#95D46E',
          cream: '#FCFCF3',
          sky: '#EDF7FD',
          skyDeep: '#9FD6F4',
          terracotta: '#AF3C08',
          alert: '#B91C1C',
          gold: '#FDC926',
          stone: '#C6C2B6',
          muted: '#435A47',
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
