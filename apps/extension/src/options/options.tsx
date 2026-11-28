import { useState } from "react";
import {
  ServerSettingsForm,
  type ConnectionStatus,
  type ServerSettingsValue,
} from "@/components/settings/server-settings-form";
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
    <main className="mx-auto grid max-w-xl gap-6 p-8">
      <h1 className="text-2xl font-semibold">reedr</h1>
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
    </main>
  );
}
