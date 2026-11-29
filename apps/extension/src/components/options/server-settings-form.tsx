import { Check, KeyRound, Loader2, PlugZap, Server } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToastPill } from "@/components/toast/toast-pill";
import { VoiceGrid } from "@/components/voices/voice-grid";
import { normalizeServerUrl } from "@/lib/settings";
import { toastFor } from "@/lib/toast";

export interface ServerSettingsValue {
  serverUrl: string;
  token: string;
  voice: string;
}

/** The result of the last connection test. */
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

function Field({
  id,
  label,
  icon: Icon,
  children,
}: {
  id: string;
  label: string;
  icon: typeof Server;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id} className="flex items-center gap-2 text-muted-foreground">
        <Icon aria-hidden className="size-4" />
        {label}
      </Label>
      {children}
    </div>
  );
}

/** Where the server is, its token and the default voice. Test checks them; Save keeps them. */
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
  const input = "h-11 rounded-xl bg-secondary px-3.5 text-[15px] border-transparent";
  return (
    <div className="grid gap-6">
      <Field id="reedr-url" label="Server" icon={Server}>
        <Input
          id="reedr-url"
          className={input}
          spellCheck={false}
          placeholder="127.0.0.1:18026"
          title={normalized ?? undefined}
          value={draft.serverUrl}
          onChange={(e) => setDraft({ ...draft, serverUrl: e.target.value })}
          aria-invalid={draft.serverUrl.trim() !== "" && normalized === null}
        />
      </Field>
      <Field id="reedr-token" label="Token" icon={KeyRound}>
        <Input
          id="reedr-token"
          className={input}
          type="password"
          autoComplete="off"
          value={draft.token}
          onChange={(e) => setDraft({ ...draft, token: e.target.value })}
        />
      </Field>
      {voices.length > 0 && (
        <div className="grid gap-2">
          <span className="text-sm font-medium text-muted-foreground">Voice</span>
          <VoiceGrid
            value={draft.voice}
            voices={voices}
            size={44}
            onChange={(voice) => setDraft({ ...draft, voice })}
            columns={4}
            className="max-h-none"
          />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className="h-11 rounded-full px-5 text-[15px]"
          disabled={normalized === null}
          onClick={() => onSave(next)}
        >
          {saved && <Check data-icon="inline-start" />}
          {saved ? "Saved" : "Save"}
        </Button>
        <Button
          variant="secondary"
          className="h-11 rounded-full px-5 text-[15px]"
          disabled={normalized === null || status.state === "testing"}
          onClick={() => onTest(next)}
        >
          {status.state === "testing" ? (
            <Loader2 data-icon="inline-start" className="motion-safe:animate-spin" />
          ) : (
            <PlugZap data-icon="inline-start" />
          )}
          Test
        </Button>
        <span className="ml-auto">
          {status.state === "ok" && (
            <span
              role="status"
              title={status.engine}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-primary-track pr-3.5 pl-3 text-sm font-medium text-primary"
            >
              <Check aria-hidden className="size-4" />
              Connected
            </span>
          )}
          {status.state === "failed" && (
            <ToastPill toast={toastFor({ level: "error", message: status.message })} />
          )}
        </span>
      </div>
    </div>
  );
}
