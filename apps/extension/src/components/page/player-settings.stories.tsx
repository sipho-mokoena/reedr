import type { Meta, StoryObj } from "@storybook/react-vite";
import { PlayerSettings } from "./player-settings";
import { voices } from "../player/fixtures";

const noop = () => {};
const meta = {
  title: "Page/PlayerSettings",
  component: PlayerSettings,
  args: {
    voice: "Diana",
    voices,
    device: "auto",
    devices: ["cpu", "gpu"],
    speed: 1.25,
    aiCleanup: false,
    aiAvailable: true,
    onVoice: noop,
    onDevice: noop,
    onSpeed: noop,
    onAiCleanup: noop,
  },
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PlayerSettings>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const GpuUnavailable: Story = { args: { devices: ["cpu"], device: "cpu" } };
export const GpuNotBitExact: Story = { args: { device: "gpu", exact: { cpu: true, gpu: false } } };
export const AiCleanupOn: Story = { args: { aiCleanup: true } };
export const AiCleanupUnavailable: Story = { args: { aiCleanup: true, aiAvailable: false } };
