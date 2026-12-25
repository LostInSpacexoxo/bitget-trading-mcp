import { run } from "../dist/run.js";
await run(process.argv.slice(3), new URL(process.argv[2]));
