import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    rules: {
      // Aturan React Compiler ini terlalu agresif untuk pola yang sah:
      // guard hydration (setMounted) dan sinkronisasi EventSource.
      "react-hooks/set-state-in-effect": "off",
      // Ikon luar (CoinGecko/Supabase) dinamis, next/image butuh konfigurasi remotePatterns.
      "@next/next/no-img-element": "off",
    },
  },
]);

export default eslintConfig;
