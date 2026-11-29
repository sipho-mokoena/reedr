import type { Meta, StoryObj } from "@storybook/react-vite";
import { PlayButton } from "./play-button";

const meta = {
  title: "Dock/PlayButton",
  component: PlayButton,
  args: { kind: "pause", progress: 0.35, onClick() {} },
  decorators: [
    (Story) => (
      <div className="rounded-full bg-card p-2">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PlayButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playing: Story = {};
export const Buffering: Story = { args: { busy: true } };
export const Paused: Story = { args: { kind: "resume", progress: 0.6 } };
export const AlmostDone: Story = { args: { progress: 0.95 } };
export const Retry: Story = { args: { kind: "retry", progress: null } };
export const IdleLarge: Story = { args: { kind: "play", progress: null, size: "lg" } };
export const PlayingLarge: Story = { args: { size: "lg", progress: 0.4 } };
