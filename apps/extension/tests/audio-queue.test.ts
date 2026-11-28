import { describe, expect, test } from "vite-plus/test";
import { AudioQueue, clampRate, type AudioLike } from "../src/offscreen/audio-queue.ts";

class FakeAudio implements AudioLike {
  src = "";
  playbackRate = 1;
  defaultPlaybackRate = 1;
  preservesPitch = false;
  playing = false;
  plays: string[] = [];
  private listeners = new Map<string, Set<() => void>>();
  async play() {
    this.playing = true;
    this.plays.push(this.src);
    this.emit("playing");
  }
  pause() {
    this.playing = false;
  }
  load() {}
  removeAttribute() {
    this.src = "";
  }
  addEventListener(type: string, listener: () => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  emit(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
  finish() {
    this.playing = false;
    this.emit("ended");
  }
}

function setup() {
  const elements: FakeAudio[] = [];
  const events: string[] = [];
  const revoked: string[] = [];
  let urls = 0;
  const queue = new AudioQueue({
    createAudio: () => {
      const element = new FakeAudio();
      elements.push(element);
      return element;
    },
    urls: { create: () => `blob:${++urls}`, revoke: (url) => revoked.push(url) },
    onStarted: (i) => events.push(`started:${i}`),
    onEnded: (i) => events.push(`ended:${i}`),
    onError: (i) => events.push(`error:${i}`),
  });
  return { queue, elements, events, revoked };
}

const wav = new Uint8Array([1, 2, 3]);

describe("AudioQueue", () => {
  test("uses two audio elements that keep pitch when the speed changes", () => {
    const { elements } = setup();
    expect(elements).toHaveLength(2);
    expect(elements.every((e) => e.preservesPitch)).toBe(true);
  });

  test("a sentence reports started when its audio starts and ended when it finishes", () => {
    const { queue, elements, events } = setup();
    queue.addPart(0, 0, true, wav);
    queue.start(0);
    expect(events).toEqual(["started:0"]);
    elements[0]!.finish();
    expect(events).toEqual(["started:0", "ended:0"]);
  });

  test("parts of a sentence play back to back on alternating elements, the next preloaded", () => {
    const { queue, elements, events } = setup();
    queue.addPart(0, 0, false, wav);
    queue.addPart(0, 1, false, wav);
    queue.addPart(0, 2, true, wav);
    queue.start(0);
    expect(elements[1]!.src).not.toBe(""); // part 1 is already loaded on the other element
    expect(elements[1]!.plays).toEqual([]);
    elements[0]!.finish();
    expect(elements[1]!.plays).toHaveLength(1);
    expect(events).toEqual(["started:0"]); // still the same sentence
    elements[1]!.finish();
    expect(elements[0]!.plays).toHaveLength(2);
    elements[0]!.finish();
    expect(events).toEqual(["started:0", "ended:0"]);
  });

  test("only a complete sentence can start", () => {
    const { queue, elements, events } = setup();
    queue.addPart(0, 0, false, wav);
    queue.start(0);
    expect(elements.every((e) => e.plays.length === 0)).toBe(true);
    expect(events).toEqual([]);
    queue.addPart(0, 1, true, wav);
    queue.start(0);
    expect(events).toEqual(["started:0"]);
  });

  test("when the next sentence is already held it follows with no gap", () => {
    const { queue, elements, events } = setup();
    queue.addPart(0, 0, true, wav);
    queue.addPart(1, 0, true, wav);
    queue.start(0);
    elements[0]!.finish();
    expect(events).toEqual(["started:0", "ended:0", "started:1"]);
    expect(elements[1]!.plays).toHaveLength(1);
    queue.start(1); // the controller's command arrives late and finds it already playing
    expect(events).toEqual(["started:0", "ended:0", "started:1"]);
  });

  test("does not run ahead while paused", () => {
    const { queue, elements, events } = setup();
    queue.addPart(0, 0, true, wav);
    queue.addPart(1, 0, true, wav);
    queue.start(0);
    queue.pause();
    expect(elements[0]!.playing).toBe(false);
    elements[0]!.finish();
    expect(events).toEqual(["started:0", "ended:0"]);
    queue.resume();
    expect(events).toEqual(["started:0", "ended:0"]); // the controller decides what starts next
  });

  test("pause and resume act on the element that is playing", () => {
    const { queue, elements } = setup();
    queue.addPart(0, 0, true, wav);
    queue.start(0);
    queue.pause();
    expect(elements[0]!.playing).toBe(false);
    queue.resume();
    expect(elements[0]!.playing).toBe(true);
  });

  test("stop silences everything, ignores a stale 'ended', and keeps buffered sentences", () => {
    const { queue, elements, events, revoked } = setup();
    queue.addPart(0, 0, true, wav);
    queue.addPart(3, 0, true, wav);
    queue.start(0);
    queue.stop();
    expect(elements.every((e) => !e.playing)).toBe(true);
    elements[0]!.finish();
    expect(events).toEqual(["started:0"]);
    expect(queue.has(0) && queue.has(3)).toBe(true); // only drop removes a sentence
    expect(revoked).toEqual([]);
  });

  test("a duplicate of a complete sentence is ignored", () => {
    const { queue } = setup();
    queue.addPart(2, 0, true, new Uint8Array([1]));
    expect(queue.addPart(2, 0, true, new Uint8Array([9]))).toBe(false);
  });

  test("drop releases a sentence's audio", () => {
    const { queue, revoked } = setup();
    queue.addPart(5, 0, true, wav);
    queue.drop(5);
    expect(queue.has(5)).toBe(false);
    expect(revoked).toHaveLength(1);
  });

  test("the speed applies to both elements and to audio started later", () => {
    const { queue, elements } = setup();
    queue.setRate(1.5);
    expect(elements.map((e) => e.playbackRate)).toEqual([1.5, 1.5]);
    queue.addPart(0, 0, true, wav);
    queue.start(0);
    expect(elements[0]!.playbackRate).toBe(1.5);
  });

  test("speed is limited to 0.75–3", () => {
    expect([0.1, 0.75, 1, 3, 9].map(clampRate)).toEqual([0.75, 0.75, 1, 3, 3]);
  });

  test("an audio element that fails reports the error and the queue moves on", () => {
    const { queue, elements, events } = setup();
    queue.addPart(0, 0, true, wav);
    queue.start(0);
    elements[0]!.emit("error");
    expect(events).toEqual(["started:0", "error:0", "ended:0"]);
  });
});
