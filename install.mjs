#!/usr/bin/env node
import { main } from './dist/install.mjs';
main().catch(error => { console.error(error.message); process.exitCode = 1; });
