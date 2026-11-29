import type { Preview } from "@storybook/react-vite";
import "../src/styles.css";

// reedr's UI is dark everywhere (popup, options, and on pages), so the stories are too.
document.documentElement.classList.add("dark");

const preview: Preview = {
  parameters: {
    layout: "centered",
    controls: { expanded: true },
    backgrounds: { disable: true },
  },
  decorators: [
    (Story) => {
      document.body.style.background = "var(--background)";
      return Story();
    },
  ],
};

export default preview;
