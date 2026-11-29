import type { Meta, StoryObj } from "@storybook/react-vite";
import { VoiceAvatar } from "./voice-avatar";
import { voices } from "../player/fixtures";

const meta = {
  title: "Voices/VoiceAvatar",
  component: VoiceAvatar,
  args: { name: "Diana", size: 52 },
} satisfies Meta<typeof VoiceAvatar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Diana: Story = {};
export const Small: Story = { args: { size: 26 } };
export const AllVoices: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      {voices.map((v) => (
        <VoiceAvatar key={v} name={v} />
      ))}
    </div>
  ),
};
