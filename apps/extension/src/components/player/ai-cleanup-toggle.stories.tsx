import type { Meta, StoryObj } from "@storybook/react-vite";
import { AiCleanupToggle } from "./ai-cleanup-toggle";

const meta = {
  title: "Player/AiCleanupToggle",
  component: AiCleanupToggle,
  args: { checked: false, available: true, onChange() {} },
  decorators: [
    (Story) => (
      <div className="w-64">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AiCleanupToggle>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};
export const On: Story = { args: { checked: true } };
export const AiCleanupUnavailable: Story = { args: { available: false } };
