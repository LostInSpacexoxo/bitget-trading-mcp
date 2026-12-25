import type { Config } from "./config.js";
import { Trading } from "./trading.js";
export { createServer } from "./server.js";
export { config, type Config } from "./config.js";
export declare function createTrading(settings: Config, loopbackFixture?: URL): Promise<Trading>;
