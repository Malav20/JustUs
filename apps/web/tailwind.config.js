/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#090A0F",
        card: "#12141F",
        cardBorder: "#1E2235",
        brand: {
          50: "#EEF2FF",
          500: "#6366F1",
          600: "#4F46E5",
          700: "#4338CA",
        },
        netflix: "#E50914",
        prime: "#00A8E1",
      },
      fontFamily: {
        sans: ["Inter", "sans-serif"],
      },
    },
  },
  plugins: [
    // Paw Island on a phone: played sideways, and covered while it is held upright. ":root" makes
    // these win over sm: and landscape:
    ({ addVariant }) => {
      addVariant("phone", "@media (orientation: landscape) and (max-height: 499px) { :root & }");
      addVariant("upright", "@media (orientation: portrait) and (max-width: 499px) { :root & }");
    },
  ],
};
