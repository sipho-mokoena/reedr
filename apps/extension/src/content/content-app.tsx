import { useEffect, useState } from "react";
import { FloatingPlayer } from "@/components/page/floating-player";
import { SelectionWidget } from "@/components/page/selection-widget";
import { PlayerSettings } from "@/components/page/player-settings";
import { deviceFor, rememberDevice, type Settings } from "@/lib/settings";
import { sendAction, useSession, useSettings } from "@/lib/use-extension";
import { describePlayer } from "@/lib/view-model";
import { widgetPosition } from "./widget-position";

const WIDGET_SIZE = { width: 92, height: 32 };
const MIN_SELECTED_CHARS = 3;

/** Where the "Listen" widget should sit for the current selection, or null when there is none worth reading. */
function useSelectionPosition(host: HTMLElement): { x: number; y: number } | null {
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    let dragging = false;
    const update = () => {
      const selection = window.getSelection();
      const active = document.activeElement;
      const editing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
      if (
        dragging ||
        editing ||
        !selection ||
        selection.isCollapsed ||
        selection.rangeCount === 0 ||
        selection.toString().trim().length < MIN_SELECTED_CHARS ||
        host.contains(selection.anchorNode)
      ) {
        setPosition(null);
        return;
      }
      const rects = selection.getRangeAt(0).getClientRects();
      const last = rects[rects.length - 1];
      if (!last) return setPosition(null);
      setPosition(
        widgetPosition(last, { width: window.innerWidth, height: window.innerHeight }, WIDGET_SIZE),
      );
    };
    // Presses on the widget itself are not a new selection: hiding it then would swallow its own click.
    const own = (event: Event) => event.composedPath().includes(host);
    const down = (event: MouseEvent) => {
      if (own(event)) return;
      dragging = true;
      setPosition(null);
    };
    const up = (event: MouseEvent) => {
      if (own(event)) return;
      dragging = false;
      setTimeout(update, 0); // after the browser has settled the selection
    };
    document.addEventListener("mousedown", down, true);
    document.addEventListener("mouseup", up, true);
    document.addEventListener("keyup", update, true);
    document.addEventListener("selectionchange", update);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      document.removeEventListener("mousedown", down, true);
      document.removeEventListener("mouseup", up, true);
      document.removeEventListener("keyup", update, true);
      document.removeEventListener("selectionchange", update);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [host]);
  return position;
}

/** The UI reedr puts on a page: the Listen widget next to a selection, and the floating player while reading. */
/** The page's fonts are not ours: give the widgets a neutral system font. */
const FONT = {
  fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
};

export function ContentApp({ tabId, host }: { tabId: number; host: HTMLElement }) {
  const session = useSession();
  const [settings, update] = useSettings();
  const position = useSelectionPosition(host);
  const view = describePlayer(session);
  const reading = session?.tabId === tabId && view.status !== "idle";
  const server = session?.server;
  /** Save a setting that changes the audio, then carry on from the current sentence with it. */
  const change = async (next: Settings) => {
    await update(next);
    await sendAction({ type: "settingsChanged" });
  };

  return (
    <div style={FONT}>
      {settings.showSelectionWidget && position && (
        <SelectionWidget
          x={position.x}
          y={position.y}
          onListen={() => void sendAction({ type: "readTab", tabId, mode: "selection" })}
        />
      )}
      {reading && (
        <div className="fixed bottom-4 left-1/2 z-[2147483647] -translate-x-1/2">
          <FloatingPlayer
            view={view}
            onRead={() => void sendAction({ type: "readTab", tabId, mode: "auto" })}
            onPause={() => void sendAction({ type: "pause" })}
            onResume={() => void sendAction({ type: "resume" })}
            onStop={() => void sendAction({ type: "stop" })}
            onPrev={() => void sendAction({ type: "prev" })}
            onNext={() => void sendAction({ type: "next" })}
          >
            <PlayerSettings
              voice={settings.voice}
              voices={server?.voices ?? []}
              device={deviceFor(settings, settings.serverUrl)}
              devices={server?.devices ?? ["cpu"]}
              exact={server?.exact}
              speed={settings.speed}
              aiCleanup={settings.aiCleanup}
              aiAvailable={server?.llm ?? false}
              onVoice={(voice) => void change({ ...settings, voice })}
              onDevice={(device) =>
                void change(rememberDevice(settings, settings.serverUrl, device))
              }
              onSpeed={(speed) => {
                void update({ ...settings, speed });
                void sendAction({ type: "setSpeed", rate: speed });
              }}
              onAiCleanup={(aiCleanup) => void change({ ...settings, aiCleanup })}
            />
          </FloatingPlayer>
        </div>
      )}
    </div>
  );
}
