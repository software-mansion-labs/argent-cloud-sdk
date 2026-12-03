/**
 * `@fails-components/webtransport` is an optional peer that only Node consumers
 * install, and its `exports` map offers no condition a bundler-mode resolver can
 * see. Declaring the narrow surface `src/node.ts` uses keeps this package
 * type-checkable without it, and without asserting anything about the rest of
 * its API.
 */
declare module "@fails-components/webtransport" {
  export const WebTransport: unknown;
  /** Settles once the attempt to load the libquiche binding ends; never rejects. */
  export const quicheLoaded: Promise<unknown>;
}

/** The native QUIC addon. Importing it throws when its binary is missing. */
declare module "@fails-components/webtransport-transport-http3-quiche";
