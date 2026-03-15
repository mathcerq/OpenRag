import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "#f8fafc",
        card: "#ffffff",
        foreground: "#0f172a",
        muted: "#64748b",
        border: "#e2e8f0",
        ring: "#0ea5e9",
        spark: "#0ea5e9",
        mint: "#10b981",
        citrus: "#f59e0b",
      },
      boxShadow: {
        soft: "0 16px 30px rgba(15, 23, 42, 0.08)",
      },
      fontFamily: {
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        heading: ["var(--font-heading)", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};

export default config;
