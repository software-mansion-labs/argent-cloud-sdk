import { afterEach, describe, expect, it, vi } from "vitest";

const ADDON = "@fails-components/webtransport-transport-http3-quiche";
const POLYFILL = "@fails-components/webtransport";

class PolyfillWebTransport {}

/** A fresh copy of the module, so each test installs from scratch. */
async function install() {
  vi.resetModules();
  const { installNodeWebTransport } = await import("../src/node.js");
  return installNodeWebTransport();
}

afterEach(() => {
  vi.doUnmock(ADDON);
  vi.doUnmock(POLYFILL);
  delete (globalThis as Record<string, unknown>).WebTransport;
});

describe("installNodeWebTransport", () => {
  it("installs WebTransport when the QUIC addon loads", async () => {
    vi.doMock(ADDON, () => ({}));
    vi.doMock(POLYFILL, () => ({ WebTransport: PolyfillWebTransport, quicheLoaded: Promise.resolve() }));

    expect(await install()).toEqual({ available: true });
    expect(globalThis.WebTransport).toBe(PolyfillWebTransport);
  });

  it("installs no WebTransport when the addon's binary is missing, and says how to get it", async () => {
    vi.doMock(ADDON, () => {
      throw new Error("no binary");
    });
    // As the real polyfill does: the load failure is swallowed.
    vi.doMock(POLYFILL, () => ({ WebTransport: PolyfillWebTransport, quicheLoaded: Promise.resolve() }));

    const quic = await install();

    expect(globalThis.WebTransport).toBeUndefined();
    if (quic.available) throw new Error("expected QUIC to be unavailable");
    expect(quic.cause.message).toContain("install script");
  });

  it("leaves a WebTransport the runtime already has", async () => {
    class Native {}
    (globalThis as Record<string, unknown>).WebTransport = Native;

    expect(await install()).toEqual({ available: true });
    expect(globalThis.WebTransport).toBe(Native);
  });
});
