#!/usr/bin/env node
// The `emerald` executable. The command itself lives in run.ts, so tests can run it in-process.
import { run } from './run.ts';

process.exitCode = await run(process.argv.slice(2));
