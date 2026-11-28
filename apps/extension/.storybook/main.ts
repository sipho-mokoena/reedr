import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.@(ts|tsx)"],
  framework: { name: "@storybook/react-vite", options: {} },
  core: { disableTelemetry: true },
  async viteFinal(viteConfig) {
    // The extension build plugin (crxjs) is for the real extension, not for Storybook.
    const withoutCrx = (plugins: unknown[]): unknown[] =>
      plugins.flatMap((plugin) =>
        Array.isArray(plugin)
          ? [withoutCrx(plugin)]
          : (plugin as { name?: string } | null)?.name?.startsWith("crx")
            ? []
            : [plugin],
      );
    viteConfig.plugins = withoutCrx(viteConfig.plugins ?? []) as typeof viteConfig.plugins;
    return viteConfig;
  },
};

export default config;
