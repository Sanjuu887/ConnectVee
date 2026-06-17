/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ['"DM Sans"', "sans-serif"],
        navbar: ['"Bitcount Single"', "sans-serif"],
        hero: ['"Press Start 2P"', "monospace"],
      },
    },
  },
  plugins: [],
};
