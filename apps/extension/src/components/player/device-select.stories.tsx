import type { Meta, StoryObj } from "@storybook/react-vite";
import { DeviceSelect } from "./device-select";

const meta = {
  title: "Player/DeviceSelect",
  component: DeviceSelect,
  args: { value: "auto", available: ["cpu", "gpu"], onChange() {} },
  decorators: [
    (Story) => (
      <div className="w-64">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DeviceSelect>;
export default meta;
type Story = StoryObj<typeof meta>;

export const GpuAvailable: Story = {};
export const GpuUnavailable: Story = { args: { available: ["cpu"], value: "cpu" } };
export const GpuNotBitExact: Story = { args: { value: "gpu", exact: { cpu: true, gpu: false } } };
export const CpuSelected: Story = { args: { value: "cpu", exact: { cpu: true, gpu: true } } };
