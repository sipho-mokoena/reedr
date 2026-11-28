import type { Meta, StoryObj } from "@storybook/react-vite";
import { StatusBadge } from "./status-badge";

const meta = { title: "Player/StatusBadge", component: StatusBadge } satisfies Meta<
  typeof StatusBadge
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = { args: { status: "idle" } };
export const Buffering: Story = { args: { status: "buffering" } };
export const Playing: Story = { args: { status: "playing" } };
export const Paused: Story = { args: { status: "paused" } };
export const Error: Story = { args: { status: "error" } };
