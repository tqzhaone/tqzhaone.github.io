#!/usr/bin/env node
/*
 * Builds ece.exe, the Windows program for this site.
 *
 *   node tools/build-exe.js
 *
 * The exe is written to the repository root. It needs the site folder beside
 * it, so it stays in this repository.
 */
"use strict";

const { spawnSync } = require("child_process");
const path = require("path");

const root = path.join(__dirname, "..");
const result = spawnSync(
  "npx",
  ["--yes", "@yao-pkg/pkg@6.14.1", path.join(__dirname, "ece.js"), "--targets", "node22-win-x64", "--output", path.join(root, "ece.exe")],
  { cwd: root, stdio: "inherit" }
);
process.exit(result.status == null ? 1 : result.status);
