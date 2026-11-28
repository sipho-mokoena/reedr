import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NoticeAlert } from "@/components/player/notice-alert";
import { VoiceSelect } from "@/components/player/voice-select";
import { normalizeServerUrl } from "@/lib/settings";

export interface ServerSettingsValue {
  serverUrl: string;
  token: string;
  voice: string;
}

/** The result of the last "Test connection", shown under the form. */
export type ConnectionStatus =
  | { state: "untested" }
  | { state: "testing" }
  | { state: "ok"; engine: string }
  | { state: "failed"; message: string };

export interface ServerSettingsFormProps {
  value: ServerSettingsValue;
  voices: string[];
  status: ConnectionStatus;
  saved?: boolean;
  onSave: (value: ServerSettingsValue) => void;
  onTest: (value: ServerSettingsValue) => void;
}

export function ServerSettingsForm({
  value,
  voices,
  status,
  saved,
  onSave,
  onTest,
}: ServerSettingsFormProps) {
  const [draft, setDraft] = useState(value);
  const normalized = normalizeServerUrl(draft.serverUrl);
  const next = { ...draft, serverUrl: normalized ?? draft.serverUrl };
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Server</CardTitle>
        <CardDescription>
          The reedr server that speaks for you. Locally that is <code>ws://127.0.0.1:18026/ws</code>
          ; remotely, your Tailscale address.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="reedr-url">Server address</Label>
          <Input
            id="reedr-url"
            value={draft.serverUrl}
            onChange={(e) => setDraft({ ...draft, serverUrl: e.target.value })}
            aria-invalid={normalized === null}
          />
          {normalized === null ? (
            <p className="text-xs text-destructive">
              Enter an address like 127.0.0.1:18026 or wss://box.tailnet.ts.net.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Will connect to {normalized}</p>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="reedr-token">Token</Label>
          <Input
            id="reedr-token"
            type="password"
            autoComplete="off"
            value={draft.token}
            onChange={(e) => setDraft({ ...draft, token: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            Found in .reedr/config.json on the server machine.
          </p>
        </div>
        <VoiceSelect
          value={draft.voice}
          voices={voices}
          onChange={(voice) => setDraft({ ...draft, voice })}
        />
        {status.state === "ok" && (
          <NoticeAlert level="notice" message={`Connected to ${status.engine}.`} />
        )}
        {status.state === "failed" && <NoticeAlert level="error" message={status.message} />}
        <div className="flex items-center gap-2">
          <Button disabled={normalized === null} onClick={() => onSave(next)}>
            Save
          </Button>
          <Button
            variant="outline"
            disabled={normalized === null || status.state === "testing"}
            onClick={() => onTest(next)}
          >
            {status.state === "testing" ? "Testing…" : "Test connection"}
          </Button>
          {saved && <span className="text-sm text-muted-foreground">Saved</span>}
        </div>
      </CardContent>
    </Card>
  );
}
