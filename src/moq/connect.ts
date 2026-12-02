import { Connection } from "@moq/net";

import type { MoqInfo } from "../types.js";
import { decodeHexFingerprint } from "./fingerprint.js";

export interface ConnectOptions {
  /**
   * Passed through to WebTransport. The certificate pin is always set from
   * `info.fingerprint`; these are merged on top for callers that want to tune
   * congestion control or pooling.
   */
  webtransport?: Omit<WebTransportOptions, "serverCertificateHashes">;
  /** Gives up on the connect when it aborts, on top of the built-in deadline. */
  signal?: AbortSignal;
}

/**
 * How long a connect may take. Neither transport is sure to give up on its
 * own: a proxy can accept the WebSocket's TCP connection and never answer.
 */
const CONNECT_TIMEOUT_MS = 20_000;

/**
 * Opens a MoQ session to the simulator-server described by `info`.
 *
 * In Node, call `installNodeWebTransport()` from `@swmansion/argent-cloud-sdk/node`
 * first — there is no built-in WebTransport there. Where it reports no QUIC,
 * only an endpoint with `websocket_url` connects.
 */
export async function connectMoq(info: MoqInfo, options: ConnectOptions = {}) {
  const url = withToken(info.url, info.token);
  const fingerprint = decodeHexFingerprint(info.fingerprint);

  const overdue = new AbortController();
  const timer = setTimeout(
    () => overdue.abort(new Error(`no connection after ${CONNECT_TIMEOUT_MS} ms`)),
    CONNECT_TIMEOUT_MS,
  );
  try {
    return await Connection.connect(url, {
      webtransport: {
        // Every endpoint is QUIC or the WebSocket below. A client that
        // retries over HTTP/2 only delays the real error.
        requireUnreliable: true,
        ...options.webtransport,
        serverCertificateHashes: [{ algorithm: "sha-256", value: fingerprint }],
      },
      websocket: websocketFallback(info),
      signal: options.signal ? AbortSignal.any([overdue.signal, options.signal]) : overdue.signal,
    });
  } catch (err) {
    throw unwrapMoqConnectError(err, info.url);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * simulator-server rejects sessions without the lease token; whatever relays
 * the session forwards it end-to-end from the `?token=` query param.
 */
function withToken(endpoint: string, token: string): URL {
  const url = new URL(endpoint);
  if (token) url.searchParams.set("token", token);
  return url;
}

/**
 * `@moq/net` gives WebTransport a head start and falls back to the WebSocket
 * when QUIC does not connect, as on a network that lets no UDP out. An
 * endpoint without `websocket_url` is QUIC only, and racing a WebSocket
 * against it would cost that head start on every reconnect for nothing.
 */
function websocketFallback(info: MoqInfo): { enabled: false } | { enabled: true; url: URL } {
  if (!info.websocket_url) return { enabled: false };
  return { enabled: true, url: withToken(info.websocket_url, info.token) };
}

/**
 * `connect()` races WebTransport against WebSocket with `Promise.any`, so a
 * failure surfaces as an `AggregateError` whose message is the useless "All
 * promises were rejected". Pull out the real causes — cert pin mismatch,
 * handshake timeout, missing polyfill.
 */
export function unwrapMoqConnectError(err: unknown, url: string): Error {
  if (err instanceof AggregateError) {
    const parts = err.errors.map((e) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e)));
    return new Error(`MoQ connect to ${url} failed: ${parts.join(" | ")}`);
  }
  if (err instanceof Error) {
    return new Error(`MoQ connect to ${url} failed: ${err.message}`);
  }
  return new Error(`MoQ connect to ${url} failed: ${String(err)}`);
}
