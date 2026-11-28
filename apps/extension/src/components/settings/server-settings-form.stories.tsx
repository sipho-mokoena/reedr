import type { Meta, StoryObj } from "@storybook/react-vite";
import { ServerSettingsForm } from "./server-settings-form";
import { voices } from "../player/fixtures";

const meta = {
  title: "Settings/ServerSettingsForm",
  component: ServerSettingsForm,
  args: {
    value: { serverUrl: "ws://127.0.0.1:18026/ws", token: "0123456789abcdef", voice: "Diana" },
    voices,
    status: { state: "untested" },
    onSave() {},
    onTest() {},
  },
} satisfies Meta<typeof ServerSettingsForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Untested: Story = {};
export const Testing: Story = { args: { status: { state: "testing" } } };
export const Connected: Story = {
  args: { status: { state: "ok", engine: "kitten-tts-2-mini@8e89ae2" }, saved: true },
};
export const BadToken: Story = {
  args: { status: { state: "failed", message: "The server rejected the token." } },
};
export const Unreachable: Story = {
  args: { status: { state: "failed", message: "Could not reach the server." } },
};
export const Empty: Story = {
  args: { value: { serverUrl: "", token: "", voice: "Diana" }, voices: [] },
};
