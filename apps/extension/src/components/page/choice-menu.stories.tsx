import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChoiceMenu } from "./choice-menu";
import { deviceOptions } from "@/lib/device-options";

const meta = {
  title: "Page/ChoiceMenu",
  component: ChoiceMenu,
  args: { label: "Device", value: "auto", options: deviceOptions(["cpu", "gpu"]), onChange() {} },
  decorators: [
    (Story) => (
      <div className="w-56 pt-48">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ChoiceMenu>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};
export const GpuUnavailable: Story = { args: { value: "cpu", options: deviceOptions(["cpu"]) } };
export const GpuNotBitExact: Story = {
  args: { value: "gpu", options: deviceOptions(["cpu", "gpu"], { cpu: true, gpu: false }) },
};
