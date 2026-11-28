import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { PROTOCOL_CLOSE } from "@reedr/core";
import { startServer, type RunningServer } from "./support/server.ts";
import { TestClient } from "./support/client.ts";

describe("connection", () => {
  let server: RunningServer;
  beforeAll(async () => {
    server = await startServer();
  });
  afterAll(() => server.stop());

  test("/health answers without authentication", async () => {
    const response = await fetch(`${server.httpUrl}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true });
  });

  test("a good token is answered with ready, listing voices and devices", async () => {
    const client = await TestClient.connect(server.url, server.token);
    expect(client.messages[0]).toMatchObject({
      type: "ready",
      devices: ["cpu", "gpu"],
      llm: false,
    });
    const ready = client.messages[0] as Extract<
      (typeof client.messages)[number],
      { type: "ready" }
    >;
    expect(ready.voices).toContain("Diana");
    expect(ready.engine).toMatch(/kitten-tts-2-mini/);
    client.close();
  });

  test("a bad token closes the socket with 4401", async () => {
    const client = await TestClient.open(server.url);
    client.send({ type: "hello", token: "wrong", client: "test" });
    await client.waitFor(() => client.closed !== null);
    expect(client.closed?.code).toBe(PROTOCOL_CLOSE.badToken);
    expect(client.messages).toEqual([]);
  });

  test("a first message that is not hello closes the socket with 4401", async () => {
    const client = await TestClient.open(server.url);
    client.send({ type: "cancel", job: "j" });
    await client.waitFor(() => client.closed !== null);
    expect(client.closed?.code).toBe(PROTOCOL_CLOSE.badToken);
  });

  test("a message that is not protocol JSON closes the socket with 4400", async () => {
    const client = await TestClient.connect(server.url, server.token);
    client.sendRaw("{not json");
    await client.waitFor(() => client.closed !== null);
    expect(client.closed?.code).toBe(PROTOCOL_CLOSE.badMessage);
  });
});
