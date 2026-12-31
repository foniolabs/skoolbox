/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Design system: see docs/DESIGN-SYSTEM.md. Ink for actions, blue for emphasis, gold for the mark, quiet neutrals.
      colors: {
        primary: {
          DEFAULT: '#1F4E8C',
          light: '#3D6FB0',
          dark: '#14284B', // ink: filled buttons and hover
        },
        accent: {
          DEFAULT: '#8A6420', // gold, readable on white
          light: '#E7EDF6',
        },
        // Blue is the only accent. Pale blue marks quiet areas.
        sky: { DEFAULT: '#A9CBF1', soft: '#EDF2F9' },
        success: '#1E6B45',
        error: '#B42318',
        warning: '#9A4B06',
        'bg-app': '#F7F8FA',
        'bg-card': '#FFFFFF',
        'bg-primary': '#FFFFFF',
        'bg-secondary': '#F3F4F6',
        'bg-dark': '#14284B',
        // Stat cards carry white text, so all clear 4.5:1.
        'card-green': '#1E6B45',
        'card-orange': '#8F4A0B',
        'card-coral': '#B42318',
        'card-blue': '#1F5A96',
        'progress-green': '#2F8F5B',
        'progress-yellow': '#C8920A',
        'progress-orange': '#C9660F',
        'progress-red': '#C4342B',
        'text-primary': '#14284B',
        'text-secondary': '#46536B',
        'text-muted': '#5F6B84',
        border: '#E4E7EC',
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans Variable', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        'sm': '6px',
        'md': '10px',
        'lg': '10px',
        'xl': '16px',
        '2xl': '20px',
        '3xl': '24px',
      },
      boxShadow: {
        'sm': '0 1px 2px rgba(0,0,0,0.05)',
        'card': '0 0 0 1px rgba(20,40,75,0.06), 0 1px 3px rgba(20,20,40,0.04)',
        'md': '0 4px 6px -1px rgba(0,0,0,0.1)',
        'lg': '0 10px 15px -3px rgba(0,0,0,0.1)',
        'xl': '0 20px 25px -5px rgba(0,0,0,0.1)',
        'sheet': '0 1px 2px rgba(20,40,75,0.08), 0 24px 48px -24px rgba(20,40,75,0.35)',
      },
    },
  },
  plugins: [],
}
