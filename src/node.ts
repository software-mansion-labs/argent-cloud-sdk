/**
 * Node support, kept out of the main entry so browser bundles never see `ws` or
 * the WebTransport polyfill.
 *
 * Import from `@swmansion/argent-cloud-sdk/node`.
 */

const POLYFILL = "@fails-components/webtransport";
const QUIC_ADDON = "@fails-components/webtransport-transport-http3-quiche";

/**
 * Whether this process can speak QUIC. Without it `connectMoq` reaches only
 * an endpoint that offers `websocket_url`.
 */
export type NodeQuic = { available: true } | { available: false; cause: Error };

let ready: Promise<NodeQuic> | null = null;

/**
 * Installs the WebSocket and WebTransport globals `connectMoq` needs under
 * Node. Call it once before the first connect; repeat calls reuse the same
 * initialization.
 *
 * WebTransport is installed only when the native QUIC addon loads. The
 * polyfill without it speaks WebTransport over HTTP/2, which no Argent Cloud
 * endpoint serves, so installing it would turn a missing addon into a failed
 * handshake on every connect.
 *
 * The answer holds for the life of the process. Node keeps a failed load of
 * the addon, so QUIC that is missing now stays missing until a restart, also
 * after the installation is fixed.
 *
 * Requires the optional `ws` peer, and for QUIC the optional
 * `@fails-components/webtransport` and
 * `@fails-components/webtransport-transport-http3-quiche` peers.
 */
export function installNodeWebTransport(): Promise<NodeQuic> {
  ready ??= install();
  return ready;
}

async function install(): Promise<NodeQuic> {
  const globals = globalThis as Record<string, unknown>;
  if (typeof globals.WebSocket === "undefined") {
    const ws = await import("ws");
    globals.WebSocket = ws.default;
  }
  if (typeof globals.WebTransport !== "undefined") return { available: true };
  try {
    // The polyfill swallows a failed load of the addon, so load it here first.
    await import("@fails-components/webtransport-transport-http3-quiche");
  } catch (cause) {
    const missing = isNotInstalled(cause);
    return { available: false, cause: missing ? notInstalled(QUIC_ADDON, cause) : addonNotBuilt(cause) };
  }
  try {
    const wt = await import("@fails-components/webtransport");
    await wt.quicheLoaded;
    globals.WebTransport = wt.WebTransport;
    return { available: true };
  } catch (cause) {
    const missing = isNotInstalled(cause);
    return { available: false, cause: missing ? notInstalled(POLYFILL, cause) : didNotLoad(POLYFILL, cause) };
  }
}

/** A missing binary fails inside the addon's own `require`, with another code. */
function isNotInstalled(cause: unknown): boolean {
  return (cause as { code?: unknown } | null)?.code === "ERR_MODULE_NOT_FOUND";
}

function notInstalled(peer: string, cause: unknown): Error {
  return new Error(
    `QUIC is unavailable: ${peer} is not installed. QUIC needs both ${POLYFILL} and ${QUIC_ADDON}.`,
    { cause },
  );
}

function didNotLoad(peer: string, cause: unknown): Error {
  return new Error(`QUIC is unavailable: ${peer} did not load (${firstLine(cause)}).`, { cause });
}

/**
 * The addon's npm package carries no binary: its install script downloads
 * one. A package manager that runs no install scripts leaves it missing.
 */
function addonNotBuilt(cause: unknown): Error {
  return new Error(
    `QUIC is unavailable: the native addon of ${QUIC_ADDON} did not load (${firstLine(cause)}). ` +
      `Its install script downloads the binary, and the package manager did not run it. ` +
      `Allow that script and run it with the package manager's own command; a second install ` +
      `alone does not run it. Then restart this process: Node does not retry a failed load.`,
    { cause },
  );
}

/** A failed `require` appends its whole require stack; `cause` keeps it. */
function firstLine(cause: unknown): string {
  const [line = ""] = (cause instanceof Error ? cause.message : String(cause)).split("\n");
  return line;
}
