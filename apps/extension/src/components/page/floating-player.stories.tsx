import type { Meta, StoryObj } from "@storybook/react-vite";
import { FloatingPlayer } from "./floating-player";
import { PlayerSettings } from "./player-settings";
import { views, voices } from "../player/fixtures";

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

const noop2 = () => {};
export const WithSettings: Story = {
  render: (args) => (
    <FloatingPlayer {...args}>
      <PlayerSettings
        voice="Diana"
        voices={voices}
        device="auto"
        devices={["cpu", "gpu"]}
        speed={1.5}
        aiCleanup={false}
        aiAvailable
        onVoice={noop2}
        onDevice={noop2}
        onSpeed={noop2}
        onAiCleanup={noop2}
      />
    </FloatingPlayer>
  ),
};
export const WithSettingsGpuUnavailable: Story = {
  render: (args) => (
    <FloatingPlayer
      {...{
        ...args,
        view: {
          ...views.playing,
          notice: { level: "notice", message: "GPU unavailable, using the CPU." },
        },
      }}
    >
      <PlayerSettings
        voice="Diana"
        voices={voices}
        device="cpu"
        devices={["cpu"]}
        speed={1}
        aiCleanup={false}
        aiAvailable={false}
        onVoice={noop2}
        onDevice={noop2}
        onSpeed={noop2}
        onAiCleanup={noop2}
      />
    </FloatingPlayer>
  ),
};
