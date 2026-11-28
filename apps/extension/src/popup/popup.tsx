import { PopupView } from "@/components/player/popup-view";
import { TooltipProvider } from "@/components/ui/tooltip";
import { rememberDevice, deviceFor, type Settings } from "@/lib/settings";
import { sendAction, useServerInfo, useSession, useSettings } from "@/lib/use-extension";
import { describePlayer } from "@/lib/view-model";

async function readFromActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== undefined) await sendAction({ type: "readTab", tabId: tab.id, mode: "auto" });
}

export function Popup() {
  const session = useSession();
  const [settings, update, loaded] = useSettings();
  const server = useServerInfo(settings.serverUrl, settings.token, loaded);
  const info = server?.ok ? server.info : null;
  const view = describePlayer(session);
  /** Save a setting that changes the audio, then carry on from the current sentence with it. */
  const change = async (next: Settings) => {
    await update(next);
    await sendAction({ type: "settingsChanged" });
  };
  // A failed connection test is worth showing even when the player itself is idle.
  if (server && !server.ok && !view.notice)
    view.notice = { level: "error", message: server.message };

  return (
    <TooltipProvider>
      <PopupView
        view={view}
        voice={settings.voice}
        voices={info?.voices ?? []}
        device={deviceFor(settings, settings.serverUrl)}
        devices={info?.devices ?? ["cpu"]}
        exact={info?.exact}
        speed={settings.speed}
        aiCleanup={settings.aiCleanup}
        aiAvailable={info?.llm ?? false}
        onRead={() => void readFromActiveTab()}
        onPause={() => void sendAction({ type: "pause" })}
        onResume={() => void sendAction({ type: "resume" })}
        onStop={() => void sendAction({ type: "stop" })}
        onPrev={() => void sendAction({ type: "prev" })}
        onNext={() => void sendAction({ type: "next" })}
        onVoice={(voice) => void change({ ...settings, voice })}
        onDevice={(device) => void change(rememberDevice(settings, settings.serverUrl, device))}
        onSpeed={(speed) => {
          void update({ ...settings, speed });
          void sendAction({ type: "setSpeed", rate: speed });
        }}
        showWidget={settings.showSelectionWidget}
        onShowWidget={(showSelectionWidget) => void update({ ...settings, showSelectionWidget })}
        onAiCleanup={(aiCleanup) => void change({ ...settings, aiCleanup })}
        onOpenOptions={() => void chrome.runtime.openOptionsPage()}
      />
    </TooltipProvider>
  );
}
