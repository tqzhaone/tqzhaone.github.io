/*
 * Where the website folder is. The source checkout and ece.exe both use this.
 * ece.exe sits in that folder; the pages it edits stay on disk beside it.
 */
"use strict";

const fs = require("fs");
const path = require("path");

function looksLikeRoot(dir) {
  return fs.existsSync(path.join(dir, "site", "index.html")) && fs.existsSync(path.join(dir, "tools", "build-site.js"));
}

function findRoot() {
  const seeds = [path.dirname(process.execPath), process.cwd()];
  // Inside the packaged exe, __dirname points at the bundle, not the website.
  if (!process.pkg) seeds.push(path.join(__dirname, ".."));
  const seen = new Set();
  for (const seed of seeds) {
    let dir = path.resolve(seed);
    for (let i = 0; i < 8; i++) {
      if (seen.has(dir)) break;
      seen.add(dir);
      if (looksLikeRoot(dir)) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  throw new Error("找不到网站文件夹。请把 ece.exe 放在网站仓库里再打开，旁边要有 site 和 tools。");
}

module.exports = { findRoot };
