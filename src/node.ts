/**
 * Node support, kept out of the main entry so browser bundles never see `ws` or
 * the WebTransport polyfill.
 *
 * Import from `@swmansion/argent-cloud-sdk/node`.
 */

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
    const wt = await import("@fails-components/webtransport");
    await wt.quicheLoaded;
    globals.WebTransport = wt.WebTransport;
    return { available: true };
  } catch (cause) {
    return { available: false, cause: quicUnavailable(cause) };
  }
}

/**
 * The addon's npm package carries no binary: its install script downloads
 * one. A package manager that runs no install scripts leaves it missing.
 */
function quicUnavailable(cause: unknown): Error {
  // A failed `require` appends its whole require stack; `cause` keeps it.
  const [reason] = (cause instanceof Error ? cause.message : String(cause)).split("\n");
  return new Error(
    `QUIC is unavailable: the native addon of ${QUIC_ADDON} did not load (${reason}). ` +
      `Its install script downloads the binary, so let that script run and reinstall: ` +
      `in pnpm allow the package's build, in bun list it in trustedDependencies, ` +
      `and in npm or yarn do not pass --ignore-scripts.`,
    { cause },
  );
}
