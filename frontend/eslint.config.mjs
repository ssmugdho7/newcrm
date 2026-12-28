import { defineConfig, globalIgnores } from "eslint/config";
import a11y from "eslint-plugin-jsx-a11y";
import hooks from "eslint-plugin-react-hooks";
import ts from "typescript-eslint";

export default defineConfig([
  ...ts.configs.recommended,
  hooks.configs.flat.recommended,
  {
    plugins: { "jsx-a11y": a11y },
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "jsx-a11y/alt-text": ["warn", { elements: ["img"], img: ["AppearanceImage"] }],
      "jsx-a11y/aria-props": "warn",
      "jsx-a11y/aria-proptypes": "warn",
      "jsx-a11y/aria-unsupported-elements": "warn",
      "jsx-a11y/role-has-required-aria-props": "warn",
      "jsx-a11y/role-supports-aria-props": "warn",
      // Pages of the CRM link to each other with platform/link, never by loading the whole CRM again without a reason.
      "no-restricted-imports": ["error", { paths: [{ name: "react", importNames: ["cache"], message: "Use cache from @/platform/cache." }] }],
    },
  },
  globalIgnores(["node_modules/**"]),
]);
