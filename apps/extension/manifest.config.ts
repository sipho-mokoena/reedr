import { defineManifest } from "@crxjs/vite-plugin";

export default defineManifest({
  manifest_version: 3,
  name: "reedr",
  version: "0.1.0",
  description: "Reads web pages aloud with a self-hosted KittenTTS server.",
  minimum_chrome_version: "116",
  permissions: ["contextMenus", "storage", "offscreen", "activeTab", "scripting"],
  background: { service_worker: "src/background/index.ts", type: "module" },
  action: { default_title: "reedr", default_popup: "src/popup/index.html" },
  options_ui: { page: "src/options/index.html", open_in_tab: true },
  content_scripts: [
    {
      matches: ["http://*/*", "https://*/*"],
      // crxjs infers the entry points it knows about from the other fields; the content script is one more.
      js: ["src/content/index.ts" as never],
      run_at: "document_idle",
    },
  ],
  commands: {
    "read-selection": {
      suggested_key: { default: "Alt+Shift+R" },
      description: "Read the selection (or the page) aloud",
    },
    "toggle-playback": {
      suggested_key: { default: "Alt+Shift+P" },
      description: "Pause or resume reading",
    },
    stop: { suggested_key: { default: "Alt+Shift+S" }, description: "Stop reading" },
  },
});
