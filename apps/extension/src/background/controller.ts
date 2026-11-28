import {
  initialPlayerState,
  reducePlayer,
  windowOf,
  type PlayerCommand,
  type PlayerEvent,
  type PlayerState,
} from "@reedr/core";
import type { ServerInfo } from "../lib/server-info.ts";
import { deviceFor, type Settings } from "../lib/settings.ts";
import type {
  ContentMessage,
  Extracted,
  OffscreenCommand,
  OffscreenReport,
  UiAction,
} from "../lib/messages.ts";
import { buildDocument, wireBlocks, wireSentences, type ReadingDocument } from "./document.ts";

/** Everything that must survive the service worker being killed. Persisted in chrome.storage.session. */
export interface Session {
  player: PlayerState;
  document: ReadingDocument | null;
  /** The tab being read, which receives highlight messages. */
  tabId: number | null;
  /** What the server said it offers (voices, devices, AI cleanup), from its last `ready`. */
  server: ServerInfo | null;
  /** The latest thing the user should know about (shown in the popup and the page). */
  notice: { level: "notice" | "error"; message: string } | null;
}

export const emptySession = (): Session => ({
  player: initialPlayerState(),
  document: null,
  tabId: null,
  server: null,
  notice: null,
});

/** The Chrome APIs the controller needs, behind an interface so it can be tested without a browser. */
export interface Platform {
  loadSession(): Promise<Session>;
  saveSession(session: Session): Promise<void>;
  loadSettings(): Promise<Settings>;
  /** Creates the offscreen document; "existing" if one was already there. */
  ensureOffscreen(): Promise<"created" | "existing">;
  /** Asks a tab's content script for its selection or readable page (null if it has nothing or is not reachable). */
  extract(
    tabId: number,
    mode: "auto" | "selection" | "page",
  ): Promise<Pick<Extracted, "text" | "blocks"> | null>;
  /** Whether an offscreen document currently exists (Chrome may have closed ours without telling anyone). */
  hasOffscreen(): Promise<boolean>;
  closeOffscreen(): Promise<void>;
  toOffscreen(command: OffscreenCommand): Promise<void>;
  toTab(tabId: number, message: ContentMessage): Promise<void>;
}

/**
 * Feeds events to the player state machine and carries out the commands it returns.
 * Events are applied strictly one at a time, and state is stored after each, so a service worker that
 * is killed and restarted resumes exactly where it was.
 */
export class Controller {
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly platform: Platform) {}

  /** A user action from the popup, the page or a keyboard shortcut. */
  action(action: UiAction): Promise<void> {
    return this.enqueue(async (session) => {
      if (action.type !== "stop") await this.reconcile(session);
      switch (action.type) {
        case "read":
          return this.startReading(session, action.text, action.tabId, action.blocks);
        case "readTab": {
          const extracted = await this.platform.extract(action.tabId, action.mode);
          return this.startReading(session, extracted?.text ?? "", action.tabId, extracted?.blocks);
        }
        case "settingsChanged":
          return this.dispatch(session, { type: "restart" });
        case "jumpSource": {
          const sentences = session.document?.sentences ?? [];
          const target = sentences.find((s) => s.source >= action.source);
          return target ? this.dispatch(session, { type: "jump", i: target.i }) : undefined;
        }
        case "pause":
          return this.dispatch(session, { type: "pause" });
        case "resume":
          return this.dispatch(session, { type: "resume" });
        case "stop":
          return this.dispatch(session, { type: "stop" });
        case "next":
          return this.dispatch(session, { type: "next" });
        case "prev":
          return this.dispatch(session, { type: "prev" });
        case "jump":
          return this.dispatch(session, { type: "jump", i: action.i });
        case "setSpeed":
          return this.platform.toOffscreen({ type: "setSpeed", rate: action.rate });
      }
    });
  }

  /** A report from the offscreen document. */
  report(report: OffscreenReport): Promise<void> {
    if (report.type === "server") {
      return this.enqueue(async (session) => {
        session.server = report.info;
      });
    }
    return this.enqueue((session) =>
      this.dispatch(
        session,
        report.type === "ready"
          ? { type: "offscreenReady" }
          : report.type === "closed"
            ? { type: "offscreenClosed" }
            : report.event,
      ),
    );
  }

  private enqueue(work: (session: Session) => Promise<void>): Promise<void> {
    const run = this.queue.then(async () => {
      const session = await this.platform.loadSession();
      await work(session);
      await this.platform.saveSession(session);
    });
    // Keep the chain alive after a failure; the caller still sees the rejection.
    this.queue = run.catch(() => undefined);
    return run;
  }

  /**
   * Chrome closes an AUDIO_PLAYBACK offscreen document after about 30 seconds of silence, and does not
   * reliably say so. Before acting, check the document the state believes in is still there.
   */
  private async reconcile(session: Session): Promise<void> {
    const { player } = session;
    if (player.phase === "idle" || player.offscreen !== "open") return;
    if (!(await this.platform.hasOffscreen()))
      await this.dispatch(session, { type: "offscreenClosed" });
  }

  private async startReading(
    session: Session,
    text: string,
    tabId: number | null,
    blocks?: Extracted["blocks"],
  ): Promise<void> {
    const document = buildDocument(text, blocks);
    if (document.sentences.length === 0) {
      session.notice = { level: "notice", message: "There is nothing to read here." };
      return;
    }
    session.document = document; // frozen here: later changes to the page never reach this reading
    session.tabId = tabId;
    session.notice = null;
    await this.dispatch(session, { type: "play", total: document.sentences.length });
  }

  private async dispatch(session: Session, event: PlayerEvent): Promise<void> {
    const queue: PlayerEvent[] = [event];
    // Some commands produce further events (a document that already exists is "ready" at once).
    for (let next = queue.shift(); next; next = queue.shift()) {
      const result = reducePlayer(session.player, next);
      session.player = result.state;
      for (const command of result.commands) {
        const produced = await this.execute(session, command);
        if (produced) queue.push(produced);
      }
    }
  }

  private async execute(session: Session, command: PlayerCommand): Promise<PlayerEvent | void> {
    const { platform } = this;
    switch (command.type) {
      case "ensureOffscreen":
        if ((await platform.ensureOffscreen()) === "existing") return { type: "offscreenReady" };
        return;
      case "closeOffscreen":
        return platform.closeOffscreen();
      case "connect": {
        const settings = await platform.loadSettings();
        await platform.toOffscreen({ type: "setSpeed", rate: settings.speed });
        return platform.toOffscreen({
          type: "connect",
          url: settings.serverUrl,
          token: settings.token,
        });
      }
      case "speak": {
        const settings = await platform.loadSettings();
        const document = session.document;
        if (!document) return;
        // With AI cleanup the server needs the whole window the reading starts in (see wireSentences).
        const first = settings.aiCleanup ? windowOf(command.from).start : command.from;
        const blocks = wireBlocks(document, first);
        return platform.toOffscreen({
          type: "send",
          message: {
            type: "speak",
            job: command.job,
            voice: settings.voice,
            device: deviceFor(settings, settings.serverUrl),
            preprocess: settings.aiCleanup,
            from: command.from,
            sentences: wireSentences(document, command.from, { context: settings.aiCleanup }),
            ...(blocks.length > 0 ? { blocks } : {}),
          },
        });
      }
      case "seek":
      case "played":
      case "cancel":
        return platform.toOffscreen({ type: "send", message: command });
      case "startSentence":
      case "dropAudio":
        return platform.toOffscreen(command);
      case "pauseAudio":
      case "resumeAudio":
      case "stopAudio":
        return platform.toOffscreen({ type: command.type });
      case "highlight": {
        const source = session.document?.sentences[command.i]?.source;
        if (session.tabId !== null && source !== undefined) {
          return platform.toTab(session.tabId, { type: "highlight", source });
        }
        return;
      }
      case "clearHighlight":
        if (session.tabId !== null)
          return platform.toTab(session.tabId, { type: "clearHighlight" });
        return;
      case "surface":
        session.notice = { level: command.level, message: command.message };
        if (session.tabId !== null) {
          return platform.toTab(session.tabId, {
            type: "notice",
            level: command.level,
            message: command.message,
          });
        }
        return;
    }
  }
}
