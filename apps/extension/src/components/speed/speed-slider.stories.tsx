import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { SpeedSlider } from "./speed-slider";

const meta = {
  title: "Speed/SpeedSlider",
  component: SpeedSlider,
  args: { value: 1, onChange() {} },
  decorators: [
    (Story) => (
      <div className="h-64 rounded-3xl bg-card p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SpeedSlider>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Slowest: Story = { args: { value: 0.75 } };
export const Double: Story = { args: { value: 2 } };
export const Fastest: Story = { args: { value: 3 } };
export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return <SpeedSlider {...args} value={value} onChange={setValue} />;
  },
};
