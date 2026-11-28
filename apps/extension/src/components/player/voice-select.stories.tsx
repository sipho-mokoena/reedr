import type { Meta, StoryObj } from "@storybook/react-vite";
import { VoiceSelect } from "./voice-select";
import { voices } from "./fixtures";

const meta = {
  title: "Player/VoiceSelect",
  component: VoiceSelect,
  args: { value: "Diana", voices, onChange() {} },
  decorators: [
    (Story) => (
      <div className="w-64">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof VoiceSelect>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const ServerListNotLoaded: Story = { args: { voices: [] } };
