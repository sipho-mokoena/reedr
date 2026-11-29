import { useState } from "react";
import {
  ServerSettingsForm,
  type ConnectionStatus,
  type ServerSettingsValue,
} from "@/components/options/server-settings-form";
import { fetchServerInfo } from "@/lib/server-info";
import { useSettings } from "@/lib/use-extension";

export function Options() {
  const [settings, update, loaded] = useSettings();
  const [status, setStatus] = useState<ConnectionStatus>({ state: "untested" });
  const [voices, setVoices] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  if (!loaded) return null;

  const test = async (value: ServerSettingsValue) => {
    setStatus({ state: "testing" });
    const result = await fetchServerInfo(value.serverUrl, value.token);
    if (result.ok) {
      setVoices(result.info.voices);
      setStatus({ state: "ok", engine: result.info.engine });
    } else {
      setStatus({ state: "failed", message: result.message });
    }
  };

  return (
    <OptionsPage>
      <ServerSettingsForm
        value={{ serverUrl: settings.serverUrl, token: settings.token, voice: settings.voice }}
        voices={voices}
        status={status}
        saved={saved}
        onSave={async (value) => {
          await update({ ...settings, ...value });
          setSaved(true);
        }}
        onTest={test}
      />
    </OptionsPage>
  );
}

/** The options page's frame: the wordmark and one narrow column. */
export function OptionsPage({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto grid max-w-md gap-10 px-6 py-16">
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight">
          <span aria-hidden className="size-3 rounded-full bg-primary" />
          reedr
        </h1>
        <section className="rounded-[28px] border border-white/[0.06] bg-card p-7">
          {children}
        </section>
      </div>
    </main>
  );
}
