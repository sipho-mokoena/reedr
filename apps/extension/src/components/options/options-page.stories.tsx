import type { Meta, StoryObj } from "@storybook/react-vite";
import { OptionsPage } from "@/options/options";
import { ServerSettingsForm } from "./server-settings-form";
import { voices } from "../player/fixtures";

const meta = {
  title: "Options/OptionsPage",
  component: ServerSettingsForm,
  parameters: { layout: "fullscreen" },
  args: {
    value: { serverUrl: "ws://127.0.0.1:18026/ws", token: "0123456789abcdef", voice: "Diana" },
    voices: [],
    status: { state: "untested" },
    onSave() {},
    onTest() {},
  },
  render: (args) => (
    <OptionsPage>
      <ServerSettingsForm {...args} />
    </OptionsPage>
  ),
} satisfies Meta<typeof ServerSettingsForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FirstVisit: Story = { args: { value: { serverUrl: "", token: "", voice: "Diana" } } };
export const Connected: Story = {
  args: { voices, status: { state: "ok", engine: "kitten-tts-2-mini@8e89ae2" }, saved: true },
};
export const WrongToken: Story = {
  args: { status: { state: "failed", message: "The server rejected the token." } },
};
