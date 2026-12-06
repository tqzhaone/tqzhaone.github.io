#!/usr/bin/env node
/*
 * Builds ZTQ.exe, the Windows program for this site.
 *
 *   node tools/build-exe.js
 *
 * The exe is written to the repository root, beside site/ and tools/.
 * It stays on this computer and is not committed.
 */
"use strict";

const { spawnSync } = require("child_process");
const path = require("path");

const root = path.join(__dirname, "..");
const result = spawnSync(
  "npx",
  ["--yes", "@yao-pkg/pkg@6.14.1", path.join(__dirname, "ztq.js"), "--targets", "node22-win-x64", "--output", path.join(root, "ZTQ.exe")],
  { cwd: root, stdio: "inherit" }
);
process.exit(result.status == null ? 1 : result.status);
