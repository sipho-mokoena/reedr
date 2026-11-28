import { defineConfig } from "vite-plus";

export default defineConfig({
  // Generated shadcn/ui files stay exactly as the CLI wrote them.
  fmt: {
    ignorePatterns: [
      "apps/extension/src/components/ui/**",
      "apps/extension/src/lib/utils.ts",
      "apps/extension/src/styles.css",
      "**/dist/**",
      "**/storybook-static/**",
    ],
  },
  lint: {
    ignorePatterns: [
      "apps/extension/src/components/ui/**",
      "apps/extension/src/lib/utils.ts",
      // tsc (the extension's build step) type-checks this one; the linter cannot see the CSS module.
      "apps/extension/.storybook/preview.ts",
      "**/dist/**",
      "**/storybook-static/**",
    ],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    projects: ["packages/*", "apps/*"],
  },
  run: {
    cache: true,
  },
});
