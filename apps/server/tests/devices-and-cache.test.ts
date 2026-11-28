import { afterEach, describe, expect, test } from "vite-plus/test";
import { startServer, type RunningServer, type ServerOptions } from "./support/server.ts";
import { TestClient } from "./support/client.ts";

const speak = (job: string, texts: string[], extra: Record<string, unknown> = {}) => ({
  type: "speak",
  job,
  voice: "Diana",
  device: "cpu",
  preprocess: false,
  from: 0,
  sentences: texts.map((text, i) => ({ i, text })),
  ...extra,
});

let server: RunningServer | undefined;
const clients: TestClient[] = [];

async function start(options: ServerOptions = {}) {
  server = await startServer(options);
  return server;
}
async function connect() {
  const client = await TestClient.connect(server!.url, server!.token);
  clients.push(client);
  return client;
}

afterEach(async () => {
  for (const client of clients.splice(0)) client.close();
  await server?.stop();
  server = undefined;
});

describe("audio cache", () => {
  test("a sentence is generated once; replaying it is served from the cache, byte for byte", async () => {
    await start();
    const client = await connect();
    client.send(speak("a", ["Cache me if you can."]));
    await client.waitFor(() => client.audio.length === 1);
    client.send(speak("b", ["Cache me if you can."]));
    await client.waitFor(() => client.audio.length === 2);
    expect(client.audio[1]!.wav).toEqual(client.audio[0]!.wav);
    expect(client.audio[1]!.header.ms).toBe(client.audio[0]!.header.ms);
    expect(await server!.calls()).toHaveLength(1);
  });

  test("the cache survives a server restart", async () => {
    await start();
    const first = await connect();
    first.send(speak("a", ["Persistent sentence."]));
    await first.waitFor(() => first.audio.length === 1);
    const configDir = server!.configDir;
    first.close();
    await server!.stop({ keepConfig: true });

    server = await startServer({ configDir });
    const second = await connect();
    second.send(speak("b", ["Persistent sentence."]));
    await second.waitFor(() => second.audio.length === 1);
    expect(second.audio[0]!.wav).toEqual(first.audio[0]!.wav);
    expect(await server.calls()).toHaveLength(0);
    await server.stop();
    const { rmSync } = await import("node:fs");
    rmSync(configDir, { recursive: true, force: true });
    server = undefined;
  });

  test("the device is not part of the key by default: CPU audio is reused for the GPU", async () => {
    await start();
    const client = await connect();
    client.send(speak("a", ["Same on both."], { device: "cpu" }));
    await client.waitFor(() => client.audio.length === 1);
    client.send(speak("b", ["Same on both."], { device: "gpu" }));
    await client.waitFor(() => client.audio.length === 2);
    expect((await server!.calls()).map((c) => c.device)).toEqual(["cpu"]);
  });

  test("with cacheIncludeDevice the CPU and the GPU keep separate entries", async () => {
    await start({ cacheIncludeDevice: true });
    const client = await connect();
    client.send(speak("a", ["Same on both."], { device: "cpu" }));
    await client.waitFor(() => client.audio.length === 1);
    client.send(speak("b", ["Same on both."], { device: "gpu" }));
    await client.waitFor(() => client.audio.length === 2);
    expect((await server!.calls()).map((c) => c.device)).toEqual(["cpu", "gpu"]);
  });

  test("with the cache switched off every request is generated", async () => {
    await start({ cacheEnabled: false });
    const client = await connect();
    client.send(speak("a", ["No cache."]));
    await client.waitFor(() => client.audio.length === 1);
    client.send(speak("b", ["No cache."]));
    await client.waitFor(() => client.audio.length === 2);
    expect(await server!.calls()).toHaveLength(2);
    expect(client.audio[1]!.wav).toEqual(client.audio[0]!.wav);
  });

  test("a different voice is a different entry", async () => {
    await start();
    const client = await connect();
    client.send(speak("a", ["Voices differ."], { voice: "Diana" }));
    client.send(speak("b", ["Voices differ."], { voice: "Otis" }));
    await client.waitFor(() => client.audio.length === 2);
    expect(await server!.calls()).toHaveLength(2);
  });
});

describe("devices", () => {
  test("auto picks the GPU when there is one", async () => {
    await start();
    const client = await connect();
    client.send(speak("a", ["Auto device."], { device: "auto" }));
    await client.waitFor(() => client.audio.length === 1);
    expect((await server!.calls())[0]!.device).toBe("gpu");
  });

  test("auto falls back to the CPU when there is no GPU, and ready says so", async () => {
    await start({ fake: { devices: ["cpu"] } });
    const client = await connect();
    expect(client.messages[0]).toMatchObject({ type: "ready", devices: ["cpu"] });
    client.send(speak("a", ["No gpu here."], { device: "auto" }));
    await client.waitFor(() => client.audio.length === 1);
    expect((await server!.calls())[0]!.device).toBe("cpu");
  });

  test("asking for a missing GPU sends a notice and uses the CPU", async () => {
    await start({ fake: { devices: ["cpu"] } });
    const client = await connect();
    client.send(speak("a", ["Wanted a gpu."], { device: "gpu" }));
    await client.waitFor(() => client.audio.length === 1);
    expect(client.messages.find((m) => m.type === "notice")).toMatchObject({ job: "a" });
    expect((await server!.calls())[0]!.device).toBe("cpu");
  });

  test("a device only ever runs one generation at a time, even across connections", async () => {
    await start({ fake: { delayMs: 30 } });
    const [one, two] = [await connect(), await connect()];
    one.send(speak("a", ["a1", "a2", "a3"], { voice: "Diana" }));
    two.send(speak("b", ["b1", "b2", "b3"], { voice: "Otis" }));
    await one.waitFor(() => one.audio.length === 3);
    await two.waitFor(() => two.audio.length === 3);
    expect((await server!.state()).maxConcurrent.cpu).toBe(1);
  });

  test("the CPU and the GPU run at the same time", async () => {
    await start({ fake: { delayMs: 60 } });
    const [one, two] = [await connect(), await connect()];
    const started = Date.now();
    one.send(speak("a", ["a1", "a2", "a3", "a4"], { device: "cpu" }));
    two.send(speak("b", ["b1", "b2", "b3", "b4"], { device: "gpu" }));
    await one.waitFor(() => one.audio.length === 4);
    await two.waitFor(() => two.audio.length === 4);
    // Serial would take 8 * 60ms; parallel is about 4 * 60ms.
    expect(Date.now() - started).toBeLessThan(8 * 60);
  });

  test("workers load on first use and unload after the idle timeout", async () => {
    await start({ idleUnloadMs: 150 });
    const client = await connect();
    expect((await server!.state()).loaded).toEqual([]);
    client.send(speak("a", ["Wake the cpu."], { device: "cpu" }));
    await client.waitFor(() => client.audio.length === 1);
    expect((await server!.state()).loaded).toEqual(["cpu"]);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect((await server!.state()).loaded).toEqual([]);
    client.send(speak("b", ["Wake it again."], { device: "cpu" }));
    await client.waitFor(() => client.audio.length === 2);
    expect((await server!.state()).loaded).toEqual(["cpu"]);
  });

  test("ready reports whether a loaded device is bit-exact", async () => {
    await start({ fake: { exact: { gpu: false } } });
    const first = await connect();
    expect(first.messages[0]).toMatchObject({ exact: { cpu: null, gpu: null } });
    first.send(speak("a", ["Load the gpu."], { device: "gpu" }));
    await first.waitFor(() => first.audio.length === 1);
    const second = await connect();
    expect(second.messages[0]).toMatchObject({ exact: { cpu: null, gpu: false } });
  });
});

describe("config", () => {
  test("a token is generated into the config file on first start and reused afterwards", async () => {
    await start();
    const { token, configDir } = server!;
    expect(token).toMatch(/^[0-9a-f]{48}$/);
    await server!.stop({ keepConfig: true });
    server = await startServer({ configDir });
    expect(server.token).toBe(token);
    await server.stop();
    const { rmSync } = await import("node:fs");
    rmSync(configDir, { recursive: true, force: true });
    server = undefined;
  });
});
