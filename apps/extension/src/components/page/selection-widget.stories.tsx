import type { Meta, StoryObj } from "@storybook/react-vite";
import { SelectionWidget } from "./selection-widget";

const meta = {
  title: "Page/SelectionWidget",
  component: SelectionWidget,
  parameters: { layout: "fullscreen" },
  args: { x: 40, y: 40, onListen() {} },
  decorators: [
    (Story) => (
      <div className="relative h-40 w-full bg-background p-6 text-sm">
        <p>
          Some <mark>selected text on a page</mark> with the widget next to it.
        </p>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SelectionWidget>;
export default meta;
type Story = StoryObj<typeof meta>;

export const NextToASelection: Story = { args: { x: 150, y: 70 } };
