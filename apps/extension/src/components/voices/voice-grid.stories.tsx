import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { VoiceGrid } from "./voice-grid";
import { voices } from "../player/fixtures";

const meta = {
  title: "Voices/VoiceGrid",
  component: VoiceGrid,
  args: { value: "Diana", voices, onChange() {} },
  decorators: [
    (Story) => (
      <div
        className="w-72 rounded-3xl bg-card p-4"
        style={{ boxShadow: "0 12px 40px rgba(0,0,0,.35)" }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof VoiceGrid>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Otis: Story = { args: { value: "Otis" } };
export const ServerListNotLoaded: Story = { args: { voices: [] } };
export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return <VoiceGrid {...args} value={value} onChange={setValue} />;
  },
};
