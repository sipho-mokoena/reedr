import { PopupView } from "@/components/player/popup-view";
import { TooltipProvider } from "@/components/ui/tooltip";
import { rememberDevice, deviceFor } from "@/lib/settings";
import { sendAction, useServerInfo, useSession, useSettings } from "@/lib/use-extension";
import { describePlayer } from "@/lib/view-model";

async function readFromActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return;
  const [result] = await chrome.scripting
    .executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: () => window.getSelection()?.toString() ?? "",
    })
    .catch(() => []);
  await sendAction({
    type: "read",
    text: (result?.result as string | undefined) ?? "",
    tabId: tab.id,
  });
}

export function Popup() {
  const session = useSession();
  const [settings, update, loaded] = useSettings();
  const server = useServerInfo(settings.serverUrl, settings.token, loaded);
  const info = server?.ok ? server.info : null;
  const view = describePlayer(session);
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
        onVoice={(voice) => void update({ ...settings, voice })}
        onDevice={(device) => void update(rememberDevice(settings, settings.serverUrl, device))}
        onSpeed={(speed) => {
          void update({ ...settings, speed });
          void sendAction({ type: "setSpeed", rate: speed });
        }}
        onAiCleanup={(aiCleanup) => void update({ ...settings, aiCleanup })}
        onOpenOptions={() => void chrome.runtime.openOptionsPage()}
      />
    </TooltipProvider>
  );
}
