import type { Meta, StoryObj } from "@storybook/react-vite";
import { SettingsPanel } from "./settings-panel";

const noop = () => {};
const meta = {
  title: "Settings/SettingsPanel",
  component: SettingsPanel,
  args: {
    device: "auto",
    devices: ["cpu", "gpu"],
    aiCleanup: false,
    aiAvailable: true,
    onDevice: noop,
    onAiCleanup: noop,
    selectionButton: { on: true, onChange: noop },
  },
  decorators: [
    (Story) => (
      <div className="rounded-3xl bg-card p-4" style={{ boxShadow: "0 12px 40px rgba(0,0,0,.35)" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SettingsPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const GpuUnavailable: Story = { args: { devices: ["cpu"], device: "cpu" } };
export const GpuNotBitExact: Story = { args: { device: "gpu", exact: { cpu: true, gpu: false } } };
export const AiCleanupOn: Story = { args: { aiCleanup: true } };
export const AiCleanupUnavailable: Story = { args: { aiCleanup: true, aiAvailable: false } };
export const WithoutSelectionButton: Story = { args: { selectionButton: undefined } };
