import type { Meta, StoryObj } from "@storybook/react-vite";
import { PopupView } from "./popup-view";
import { views, voices } from "../player/fixtures";

const noop = () => {};
const meta = {
  title: "Popup/PopupView",
  component: PopupView,
  parameters: { layout: "centered" },
  args: {
    view: views.idle,
    voice: "Diana",
    voices,
    device: "auto",
    devices: ["cpu", "gpu"],
    speed: 1,
    aiCleanup: false,
    aiAvailable: true,
    showWidget: true,
    onShowWidget: noop,
    onRead: noop,
    onPause: noop,
    onResume: noop,
    onStop: noop,
    onPrev: noop,
    onNext: noop,
    onVoice: noop,
    onDevice: noop,
    onSpeed: noop,
    onAiCleanup: noop,
    onOpenOptions: noop,
  },
} satisfies Meta<typeof PopupView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};
export const Buffering: Story = { args: { view: views.buffering } };
export const Playing: Story = { args: { view: views.playing, speed: 1.5 } };
export const Paused: Story = { args: { view: views.paused } };
export const Error: Story = { args: { view: views.error } };
export const CannotReachServer: Story = {
  args: {
    view: { ...views.idle, notice: { level: "error", message: "Could not reach the server." } },
  },
};
export const SpeedPanel: Story = {
  args: { view: views.playing, speed: 1.25, initialPanel: "speed" },
};
export const VoicePanel: Story = { args: { view: views.playing, initialPanel: "voice" } };
export const SettingsPanel: Story = { args: { initialPanel: "settings" } };
export const GpuUnavailable: Story = {
  args: {
    view: {
      ...views.playing,
      notice: { level: "notice", message: "GPU unavailable, using the CPU" },
    },
    devices: ["cpu"],
    device: "cpu",
    initialPanel: "settings",
  },
};
export const AiCleanupUnavailable: Story = {
  args: {
    view: {
      ...views.playing,
      notice: {
        level: "notice",
        message: "AI cleanup unavailable, reading the rule-based text instead.",
      },
    },
    aiCleanup: true,
    aiAvailable: false,
    initialPanel: "settings",
  },
};
export const GpuNotBitExact: Story = {
  args: {
    view: views.playing,
    device: "gpu",
    exact: { cpu: true, gpu: false },
    initialPanel: "settings",
  },
};
