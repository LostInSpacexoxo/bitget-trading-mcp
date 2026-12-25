import { debuglog } from "node:util";
import type { Config } from "./config.js";
import { Trading } from "./trading.js";
import { ToolError } from "./schema.js";
export { createServer } from "./server.js";
export { config, type Config } from "./config.js";
export async function createTrading(settings: Config, loopbackFixture?: URL) {
  if (
    process.env.BITGETTRACE ||
    ["http", "http2", "https", "tls"].some((name) => debuglog(name).enabled)
  )
    throw new ToolError(
      "UNSAFE_TRACE",
      "Disable SDK and HTTP tracing before starting the server.",
    );
  if (
    loopbackFixture &&
    (loopbackFixture.protocol !== "http:" ||
      loopbackFixture.hostname !== "127.0.0.1")
  )
    throw new Error("Expected a loopback fixture.");
  const { RestClientV2 } = await import("bitget-api");
  const sdk = new RestClientV2(
    {
      ...settings.credentials,
      ...(loopbackFixture ? { baseUrl: loopbackFixture.origin } : {}),
    },
    {
      timeout: 12000,
      maxRedirects: 0,
      ...(loopbackFixture ? { proxy: false } : {}),
    },
  );
  return new Trading(sdk, settings);
}
