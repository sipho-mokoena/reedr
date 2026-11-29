import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { SpeedPanel } from "./speed-panel";

const meta = {
  title: "Speed/SpeedPanel",
  component: SpeedPanel,
  args: { value: 1, wordsLeft: 2400, onChange() {} },
  decorators: [
    (Story) => (
      <div className="rounded-3xl bg-card p-5" style={{ boxShadow: "0 12px 40px rgba(0,0,0,.35)" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SpeedPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Slowest: Story = { args: { value: 0.75 } };
export const OffPreset: Story = { args: { value: 1.35 } };
export const Fast: Story = { args: { value: 2 } };
export const Fastest: Story = { args: { value: 3 } };
export const NoTimeLeft: Story = { args: { value: 1.25, wordsLeft: 0 } };
export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return <SpeedPanel {...args} value={value} onChange={setValue} />;
  },
};
