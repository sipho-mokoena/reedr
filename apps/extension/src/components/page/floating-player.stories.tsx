import type { Meta, StoryObj } from "@storybook/react-vite";
import { FloatingPlayer } from "./floating-player";
import { views } from "../player/fixtures";

const noop = () => {};
const meta = {
  title: "Page/FloatingPlayer",
  component: FloatingPlayer,
  args: {
    onRead: noop,
    onPause: noop,
    onResume: noop,
    onStop: noop,
    onPrev: noop,
    onNext: noop,
    view: views.playing,
  },
} satisfies Meta<typeof FloatingPlayer>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = { args: { view: views.idle } };
export const Buffering: Story = { args: { view: views.buffering } };
export const Playing: Story = {};
export const Paused: Story = { args: { view: views.paused } };
export const Error: Story = { args: { view: views.error } };
export const GpuUnavailable: Story = {
  args: {
    view: {
      ...views.playing,
      notice: { level: "notice", message: "GPU unavailable, using the CPU." },
    },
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
  },
};
