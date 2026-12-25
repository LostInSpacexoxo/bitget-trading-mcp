import { once } from "node:events";
import { createHash, timingSafeEqual } from "node:crypto";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { createTrading, createServer, config } from "./index.js";
import { help } from "./config.js";
const digest = (s) => createHash("sha256").update(s).digest();
export async function run(args, fixture) {
    const settings = config(args);
    if (settings.help) {
        process.stdout.write(help + "\n");
        return;
    }
    const trading = await createTrading(settings, fixture);
    let stop;
    if (settings.http) {
        const app = createMcpExpressApp({ host: settings.host });
        app.disable("x-powered-by");
        app.get("/health", (_req, res) => {
            res.json({ status: "ok" });
        });
        const bearer = settings.token
            ? digest("Bearer " + settings.token)
            : undefined;
        app.use("/mcp", (req, res, next) => {
            if (req.headers.origin &&
                req.headers.origin !== "http://" + req.headers.host) {
                res.sendStatus(403);
                return;
            }
            if (bearer &&
                !timingSafeEqual(bearer, digest(req.headers.authorization ?? ""))) {
                res.setHeader("WWW-Authenticate", "Bearer");
                res.sendStatus(401);
                return;
            }
            next();
        });
        app.post("/mcp", async (req, res) => {
            const server = createServer(trading);
            const transport = new StreamableHTTPServerTransport({
                sessionIdGenerator: undefined,
                enableJsonResponse: true,
            });
            res.once("close", () => {
                void server.close();
            });
            await server.connect(transport);
            await transport.handleRequest(req, res, req.body);
        });
        app.all("/mcp", (_req, res) => {
            res.setHeader("Allow", "POST");
            res.sendStatus(405);
        });
        const fail = (err, _req, res, _next) => {
            if (!res.headersSent)
                res.sendStatus(err?.status === 413 ? 413 : 400);
        };
        app.use(fail);
        const http = app.listen(settings.port, settings.host);
        await once(http, "listening");
        const addr = http.address();
        if (addr && typeof addr === "object")
            process.stderr.write("Bitget MCP listening on port " + addr.port + "\n");
        stop = async () => {
            const closed = once(http, "close");
            http.close();
            await closed;
        };
    }
    else {
        const server = createServer(trading);
        stop = () => server.close();
        process.stdin.once("end", () => {
            void shutdown();
        });
        await server.connect(new StdioServerTransport());
    }
    let closing = false;
    async function shutdown() {
        if (closing)
            return;
        closing = true;
        try {
            await stop();
        }
        catch {
            process.exitCode = 1;
        }
    }
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
}
