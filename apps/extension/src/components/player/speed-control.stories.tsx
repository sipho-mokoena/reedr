import type { Meta, StoryObj } from "@storybook/react-vite";
import { SpeedControl } from "./speed-control";

const meta = {
  title: "Player/SpeedControl",
  component: SpeedControl,
  args: { value: 1, onChange() {} },
  decorators: [
    (Story) => (
      <div className="w-64">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SpeedControl>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Slowest: Story = { args: { value: 0.75 } };
export const Fastest: Story = { args: { value: 3 } };
