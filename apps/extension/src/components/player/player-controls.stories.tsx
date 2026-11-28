import type { Meta, StoryObj } from "@storybook/react-vite";
import { PlayerControls } from "./player-controls";
import { views } from "./fixtures";

const handlers = {
  onRead() {},
  onPause() {},
  onResume() {},
  onStop() {},
  onPrev() {},
  onNext() {},
};
const meta = {
  title: "Player/PlayerControls",
  component: PlayerControls,
  args: handlers,
} satisfies Meta<typeof PlayerControls>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = { args: { view: views.idle } };
export const Buffering: Story = { args: { view: views.buffering } };
export const Playing: Story = { args: { view: views.playing } };
export const Paused: Story = { args: { view: views.paused } };
export const Error: Story = { args: { view: views.error } };
