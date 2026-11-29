import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { toastFor } from "@/lib/toast";
import type { PlayerView } from "@/lib/view-model";
import { SettingsPanel } from "@/components/settings/settings-panel";
import { SpeedPanel } from "@/components/speed/speed-panel";
import { ToastPill } from "@/components/toast/toast-pill";
import { VoiceGrid } from "@/components/voices/voice-grid";
import { views, voices } from "../player/fixtures";
import { ReadingDock, type DockSheetKind } from "./reading-dock";

const noop = () => {};

/** A stand-in page behind the dock (light, or dark). */
function Page({ dark, children }: { dark?: boolean; children: React.ReactNode }) {
  return (
    <div
      className="min-h-screen px-16 py-10 text-[17px] leading-relaxed"
      style={{
        background: dark ? "#0d1117" : "#ffffff",
        color: dark ? "#c9d1d9" : "#222",
        fontFamily: "Georgia, serif",
      }}
    >
      <h1 className="mb-4 text-3xl font-bold">The Lighthouse Keeper</h1>
      <p className="max-w-xl">
        Dr. Mara Lind kept the light at Cape Orrin for 31 years.{" "}
        <span style={{ background: "oklch(0.696 0.149 162.5 / 30%)" }}>
          She was, by all accounts, a quiet woman who liked tea, silence and the long grey evenings
          of the northern coast.
        </span>{" "}
        Every evening she climbed 214 steps.
      </p>
      {children}
    </div>
  );
}

interface DemoProps {
  view: PlayerView;
  sheet?: DockSheetKind | null;
  collapsed?: boolean;
  dark?: boolean;
  speed?: number;
  devices?: ("cpu" | "gpu")[];
  aiAvailable?: boolean;
  toast?: Parameters<typeof toastFor>[0];
}

function Demo(props: DemoProps) {
  const [sheet, setSheet] = useState<DockSheetKind | null>(props.sheet ?? null);
  const [collapsed, setCollapsed] = useState(props.collapsed ?? false);
  const [speed, setSpeed] = useState(props.speed ?? 1.25);
  const [voice, setVoice] = useState("Diana");
  const [device, setDevice] = useState<"auto" | "cpu" | "gpu">("auto");
  const [ai, setAi] = useState(false);
  return (
    <Page dark={props.dark}>
      <ReadingDock
        view={props.view}
        speed={speed}
        voice={voice}
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        sheet={sheet}
        onSheetChange={setSheet}
        toast={
          props.toast && (
            <ToastPill
              toast={toastFor(props.toast)}
              onDismiss={props.toast.level === "error" ? noop : undefined}
            />
          )
        }
        sheets={{
          speed: <SpeedPanel value={speed} wordsLeft={props.view.wordsLeft} onChange={setSpeed} />,
          voice: <VoiceGrid value={voice} voices={voices} onChange={setVoice} className="w-72" />,
          settings: (
            <SettingsPanel
              device={device}
              devices={props.devices ?? ["cpu", "gpu"]}
              aiCleanup={ai}
              aiAvailable={props.aiAvailable ?? true}
              onDevice={setDevice}
              onAiCleanup={setAi}
              selectionButton={{ on: true, onChange: noop }}
            />
          ),
        }}
        onPause={noop}
        onResume={noop}
        onRetry={noop}
        onPrev={noop}
        onNext={noop}
        onStop={noop}
      />
    </Page>
  );
}

const meta = {
  title: "Dock/ReadingDock",
  component: Demo,
  parameters: { layout: "fullscreen" },
  args: { view: views.playing },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playing: Story = {};
export const Buffering: Story = { args: { view: views.buffering } };
export const Paused: Story = { args: { view: views.paused } };
export const AtTheFirstSentence: Story = {
  args: {
    view: {
      ...views.playing,
      progress: { current: 0, total: 12 },
      can: { ...views.playing.can, prev: false },
    },
  },
};
export const Error: Story = {
  args: {
    view: views.error,
    toast: {
      level: "error",
      message: "The server rejected the token. Check it in the reedr options.",
    },
  },
};
export const Collapsed: Story = { args: { collapsed: true } };
export const OnADarkPage: Story = { args: { dark: true } };
export const SpeedSheet: Story = { args: { sheet: "speed" } };
export const SpeedSheetFast: Story = { args: { sheet: "speed", speed: 2.5 } };
export const VoiceSheet: Story = { args: { sheet: "voice" } };
export const SettingsSheet: Story = { args: { sheet: "settings" } };
export const GpuUnavailable: Story = {
  args: {
    sheet: "settings",
    devices: ["cpu"],
    toast: { level: "notice", message: "GPU unavailable, using the CPU" },
  },
};
export const AiCleanupUnavailable: Story = {
  args: {
    aiAvailable: false,
    toast: {
      level: "notice",
      message: "AI cleanup unavailable, reading the rule-based text instead.",
    },
  },
};
export const Idle: Story = { args: { view: views.idle } };
