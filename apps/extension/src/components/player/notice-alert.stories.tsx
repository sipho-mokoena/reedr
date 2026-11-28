import type { Meta, StoryObj } from "@storybook/react-vite";
import { NoticeAlert } from "./notice-alert";

const meta = { title: "Player/NoticeAlert", component: NoticeAlert } satisfies Meta<
  typeof NoticeAlert
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Notice: Story = {
  args: { level: "notice", message: "Skipped a sentence: the model produced no audio." },
};
export const AiCleanupUnavailable: Story = {
  args: {
    level: "notice",
    message: "AI cleanup unavailable, reading the rule-based text instead.",
  },
};
export const GpuUnavailable: Story = {
  args: { level: "notice", message: "GPU unavailable, using the CPU." },
};
export const Error: Story = {
  args: {
    level: "error",
    message: "The server rejected the token. Check it in the reedr options.",
  },
};
