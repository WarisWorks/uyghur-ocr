/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        uyghur: ['UKIJ Tuz Tom', 'UKIJ Tuz', 'Alkatip', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
