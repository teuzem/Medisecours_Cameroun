import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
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
      // Avatars and uploaded media are served by the runtime-configured API
      // host (and blob previews), which next/image cannot whitelist at build
      // time. Those tags already carry explicit dimensions, lazy loading and
      // object-fit; only the Next optimisation pipeline is bypassed.
      "@next/next/no-img-element": "off",
    },
  },
]);

export default eslintConfig;
