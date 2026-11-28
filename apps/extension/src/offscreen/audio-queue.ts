/** The slice of HTMLAudioElement this module uses. */
export interface AudioLike {
  src: string;
  playbackRate: number;
  defaultPlaybackRate: number;
  preservesPitch: boolean;
  play(): Promise<void>;
  pause(): void;
  load(): void;
  removeAttribute(name: string): void;
  addEventListener(type: "ended" | "playing" | "error", listener: () => void): void;
}

export interface AudioQueueOptions {
  createAudio(): AudioLike;
  urls: { create(wav: Uint8Array): string; revoke(url: string): void };
  onStarted(i: number): void;
  onEnded(i: number): void;
  onError(i: number): void;
}

export const MIN_RATE = 0.75;
export const MAX_RATE = 3;
export const clampRate = (rate: number): number => Math.min(MAX_RATE, Math.max(MIN_RATE, rate));

interface Held {
  urls: string[];
  complete: boolean;
}

/**
 * Plays sentences through two alternating audio elements: while one plays a part, the other has the
 * next part loaded, so parts (and consecutive sentences) join without a gap. Speed uses
 * `playbackRate` with `preservesPitch`, so it never changes the voice.
 */
export class AudioQueue {
  private readonly elements: [AudioLike, AudioLike];
  private readonly held = new Map<number, Held>();
  private rate = 1;
  private paused = false;
  /** The sentence being played, the part index playing now, and which element is active. */
  private playing: { i: number; part: number; element: 0 | 1; announced: boolean } | null = null;

  constructor(private readonly options: AudioQueueOptions) {
    this.elements = [options.createAudio(), options.createAudio()];
    this.elements.forEach((element, index) => {
      element.preservesPitch = true;
      element.addEventListener("playing", () => this.onElementPlaying(index as 0 | 1));
      element.addEventListener("ended", () => this.onElementEnded(index as 0 | 1));
      element.addEventListener("error", () => this.onElementError(index as 0 | 1));
    });
  }

  has(i: number): boolean {
    return this.held.has(i);
  }

  /** Stores one part. Returns false when the sentence is already complete here (a re-sent duplicate). */
  addPart(i: number, part: number, last: boolean, wav: Uint8Array): boolean {
    let entry = this.held.get(i);
    if (entry?.complete) return false;
    if (!entry) this.held.set(i, (entry = { urls: [], complete: false }));
    entry.urls[part] = this.options.urls.create(wav);
    if (last) entry.complete = true;
    if (this.playing?.i === i) this.preloadNextPart();
    return true;
  }

  /** Starts sentence `i` if it is complete and not already playing. */
  start(i: number): void {
    const entry = this.held.get(i);
    if (!entry?.complete || this.playing?.i === i) return;
    this.silence();
    this.paused = false;
    this.begin(i, 0, 0);
  }

  pause(): void {
    this.paused = true;
    if (this.playing) this.elements[this.playing.element].pause();
  }

  resume(): void {
    this.paused = false;
    if (this.playing) void this.elements[this.playing.element].play();
  }

  /** Silences playback and forgets the current position; buffered sentences stay. */
  stop(): void {
    this.silence();
    this.paused = false;
  }

  drop(i: number): void {
    const entry = this.held.get(i);
    if (!entry) return;
    for (const url of entry.urls) if (url) this.options.urls.revoke(url);
    this.held.delete(i);
  }

  setRate(rate: number): void {
    this.rate = clampRate(rate);
    for (const element of this.elements) this.applyRate(element);
  }

  private applyRate(element: AudioLike): void {
    element.defaultPlaybackRate = this.rate;
    element.playbackRate = this.rate;
  }

  private silence(): void {
    this.playing = null;
    for (const element of this.elements) {
      element.pause();
      element.removeAttribute("src");
    }
  }

  private load(element: AudioLike, url: string): void {
    element.src = url;
    this.applyRate(element);
    element.load();
  }

  private begin(i: number, part: number, element: 0 | 1): void {
    const entry = this.held.get(i);
    const url = entry?.urls[part];
    if (!entry || !url) return;
    const audio = this.elements[element];
    if (audio.src !== url) this.load(audio, url);
    this.playing = { i, part, element, announced: part !== 0 };
    void audio.play();
    this.preloadNextPart();
  }

  private preloadNextPart(): void {
    if (!this.playing) return;
    const { i, part, element } = this.playing;
    const url = this.held.get(i)?.urls[part + 1];
    if (url) {
      const other = this.elements[element === 0 ? 1 : 0];
      if (other.src !== url) this.load(other, url);
    }
  }

  /** `playing` fires when audible output begins: that is the moment a sentence "started". */
  private onElementPlaying(index: 0 | 1): void {
    const current = this.playing;
    if (!current || current.element !== index || current.announced) return;
    current.announced = true;
    this.options.onStarted(current.i);
  }

  private onElementEnded(index: 0 | 1): void {
    const current = this.playing;
    if (!current || current.element !== index) return;
    const entry = this.held.get(current.i);
    const nextPart = entry?.urls[current.part + 1];
    if (nextPart) {
      const next: 0 | 1 = index === 0 ? 1 : 0;
      this.playing = { i: current.i, part: current.part + 1, element: next, announced: true };
      void this.elements[next].play();
      this.preloadNextPart();
      return;
    }
    if (entry && !entry.complete) return; // the rest of the sentence has not arrived yet
    this.playing = null;
    this.options.onEnded(current.i);
    // Run on into the next sentence if we already hold it, so there is no gap.
    const following = this.held.get(current.i + 1);
    if (!this.paused && following?.complete) this.begin(current.i + 1, 0, index === 0 ? 1 : 0);
  }

  private onElementError(index: 0 | 1): void {
    const current = this.playing;
    if (!current || current.element !== index) return;
    this.options.onError(current.i);
    this.playing = null;
    this.options.onEnded(current.i);
  }
}
