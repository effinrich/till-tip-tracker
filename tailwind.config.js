/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  // class, not media: NativeWind throws on web if dark mode is media and the runtime sets a color scheme.
  darkMode: "class",
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        paper: "#F4EFE6",
        "paper-deep": "#E7DFD2",
        ink: "#1C1712",
        mute: "#74695C",
        line: "#E3D8C8",
        card: "#FFFCF7",
        copper: "#C65D32",
        "copper-dark": "#9A4322",
        "copper-soft": "#F8E6DC",
        sage: "#1F6A48",
        "sage-soft": "#E4F2EA",
        danger: "#9C3B32",
        "danger-soft": "#F8E4E1",
      },
      fontFamily: {
        fraunces: ["Fraunces_600SemiBold"],
        "fraunces-medium": ["Fraunces_500Medium"],
        outfit: ["Outfit_400Regular"],
        "outfit-medium": ["Outfit_500Medium"],
        "outfit-semibold": ["Outfit_600SemiBold"],
      },
    },
  },
  plugins: [],
};
