export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#090B0E",
        surface: "#12151B",
        elevated: "#181C24",
        border: "#232936",
        ink: "#E6EAF2",
        muted: "#8B95A7",
        accent: "#4F8CFF",
      },
      borderRadius: {
        "2xl": "1rem",
        "3xl": "1.5rem",
      },
      transitionTimingFunction: {
        "latch-out": "cubic-bezier(0.22, 1, 0.36, 1)",
        "latch-spring": "cubic-bezier(0.16, 1, 0.3, 1)",
      },
      fontFamily: {
        sans: [
          '"Segoe UI Variable"',
          '"Segoe UI"',
          "Inter",
          "system-ui",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};
