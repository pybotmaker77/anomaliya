// Корневой ESLint: архитектурные конвои Ф0 (АРХ-раздел 3 документа 04)
// NO_HEX_COLORS — цвета только в packages/tokens; @supabase только в packages/data-access; tamagui только в packages/ui-kit.
module.exports = {
  root: true,
  parser: "@typescript-eslint/parser",
  plugins: ["@typescript-eslint", "react-hooks"],
  extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended"],
  rules: {
    "react-hooks/exhaustive-deps": "warn",
    "no-restricted-syntax": [
      "error",
      {
        selector: "Literal[value=/^#[0-9A-Fa-f]{6}$/]",
        message: "NO_HEX_COLORS: используйте токены @anomaliya/tokens (см. 04 §3.4).",
      },
    ],
    "no-restricted-imports": [
      "error",
      { patterns: ["@supabase/*"] },
    ],
  },
  overrides: [
    {
      files: ["packages/tokens/**/*.ts"],
      rules: { "no-restricted-syntax": "off" },
    },
    {
      files: ["packages/data-access/**/*.ts"],
      rules: { "no-restricted-imports": "off" },
    },
    {
      files: ["packages/ui-kit/**/*.{ts,tsx}"],
      rules: { "no-restricted-imports": ["error", { patterns: ["@supabase/*"] }] },
    },
    {
      // данные сида (цвета аватаров и т.п.) — не UI-код
      files: ["scripts/seed/**/*.{ts,py}"],
      rules: { "no-restricted-syntax": "off", "no-restricted-imports": "off" },
    },
  ],
};
