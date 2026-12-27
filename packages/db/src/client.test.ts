import { afterEach, describe, expect, it, vi } from "vitest";

describe("@64places/db client Node 20 WebSocket setup", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("configures neonConfig.webSocketConstructor from ws when globalThis.WebSocket is undefined", async () => {
    vi.resetModules();
    vi.stubGlobal("WebSocket", undefined);

    const { neonConfig } = await import("@neondatabase/serverless");
    neonConfig.webSocketConstructor = undefined;

    await import("./client.js");
    const wsModule = await import("ws");

    expect(neonConfig.webSocketConstructor).toBe(wsModule.default);
  });
});
