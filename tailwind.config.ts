import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  darkMode: "media",
  theme: { extend: { boxShadow: { soft: "0 4px 20px -4px rgba(79,70,229,0.12)" } } },
  plugins: [],
};
export default config;
