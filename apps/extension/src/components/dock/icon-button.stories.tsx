import type { Meta, StoryObj } from "@storybook/react-vite";
import { SkipForward, X } from "lucide-react";
import { IconButton } from "./icon-button";

const meta = {
  title: "Dock/IconButton",
  component: IconButton,
  args: { label: "Next sentence", children: <SkipForward />, onClick() {} },
  decorators: [
    (Story) => (
      <div className="rounded-full bg-card p-1.5 pl-40">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof IconButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Disabled: Story = { args: { disabled: true } };
export const Close: Story = { args: { label: "Stop reading", children: <X /> } };
