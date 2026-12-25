#!/usr/bin/env node
import { run } from "./run.js";
run(process.argv.slice(2)).catch(() => {
  process.stderr.write(
    "Unable to start bitget-trading-mcp. Check options, tracing settings and bind address. See --help.\n",
  );
  process.exitCode = 1;
});
