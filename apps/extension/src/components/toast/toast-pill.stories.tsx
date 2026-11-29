import type { Meta, StoryObj } from "@storybook/react-vite";
import { toastFor } from "@/lib/toast";
import { ToastPill } from "./toast-pill";

const meta = {
  title: "Toast/ToastPill",
  component: ToastPill,
  args: { toast: toastFor({ level: "notice", message: "GPU unavailable, using the CPU" }) },
} satisfies Meta<typeof ToastPill>;
export default meta;
type Story = StoryObj<typeof meta>;

export const GpuUnavailable: Story = {};
export const AiCleanupUnavailable: Story = {
  args: {
    toast: toastFor({
      level: "notice",
      message: "AI cleanup unavailable, reading the rule-based text instead.",
    }),
  },
};
export const SentenceSkipped: Story = {
  args: {
    toast: toastFor({
      level: "notice",
      message: "Skipped a sentence: the model produced no audio.",
    }),
  },
};
export const NothingToRead: Story = {
  args: { toast: toastFor({ level: "notice", message: "There is nothing to read here." }) },
};
export const WrongToken: Story = {
  args: {
    toast: toastFor({
      level: "error",
      message: "The server rejected the token. Check it in the reedr options.",
    }),
    onDismiss() {},
  },
};
export const CannotReachServer: Story = {
  args: {
    toast: toastFor({ level: "error", message: "Could not reach the server." }),
    onDismiss() {},
  },
};
export const ServerError: Story = {
  args: {
    toast: toastFor({ level: "error", message: "worker crashed: CUDA OOM" }),
    onDismiss() {},
  },
};
