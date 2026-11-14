#!/usr/bin/env node
// The CLI's entry, the `emerald` executable. It only hands its arguments to the command table
// in run.ts, so tests can run the command in-process.
import { run } from './run.ts';

process.exitCode = await run(process.argv.slice(2));
