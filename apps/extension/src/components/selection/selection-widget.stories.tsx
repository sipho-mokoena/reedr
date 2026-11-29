import type { Meta, StoryObj } from "@storybook/react-vite";
import { SelectionWidget } from "./selection-widget";

const page = (dark: boolean) => (Story: () => React.ReactNode) => (
  <div
    className="relative h-44 w-[560px] p-6 text-[17px] leading-relaxed"
    style={{
      background: dark ? "#0d1117" : "#ffffff",
      color: dark ? "#c9d1d9" : "#222",
      fontFamily: "Georgia, serif",
    }}
  >
    <p>
      Every evening she climbed 214 steps.{" "}
      <span style={{ background: dark ? "#264f78" : "#b4d5fe" }}>
        Then she lit the lamp and watched the ships go by
      </span>
      , counting each one in a small blue notebook.
    </p>
    <Story />
  </div>
);

const meta = {
  title: "Selection widget/SelectionWidget",
  component: SelectionWidget,
  parameters: { layout: "centered" },
  args: { x: 0, y: 0, onListen() {} },
} satisfies Meta<typeof SelectionWidget>;
export default meta;
type Story = StoryObj<typeof meta>;

// The widget is position: fixed, so in a story the transform on the frame makes it relative to the page.
export const OnALightPage: Story = {
  args: { x: 208, y: 48 },
  decorators: [(Story) => <div style={{ transform: "translateZ(0)" }}>{page(false)(Story)}</div>],
};
export const OnADarkPage: Story = {
  args: { x: 208, y: 48 },
  decorators: [(Story) => <div style={{ transform: "translateZ(0)" }}>{page(true)(Story)}</div>],
};
