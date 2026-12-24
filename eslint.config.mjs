import next from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...next,
  ...nextTs,
  // Signing in and out reloads the page on purpose, to drop everything held in memory.
  { rules: { "@next/next/no-location-assign-relative-destination": "off" } },
  { ignores: [".next/**", "src/generated/**", "next-env.d.ts", "playwright-report/**", "test-results/**"] },
];

export default config;
