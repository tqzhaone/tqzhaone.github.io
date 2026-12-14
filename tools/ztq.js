#!/usr/bin/env node
/*
 * ZTQ — local manager for tqzhaone.github.io.
 *
 * On Windows, double-click ZTQ.exe in this folder. It opens the manager.
 * From a terminal: node tools/ztq.js
 *
 * The program listens on this computer only. It writes the site's content
 * files (home page copy, blog, news, photos, videos, playground catalog,
 * publications) and rebuilds the generated pages. It does not commit or push:
 * the public site updates when those files reach the main branch.
 */
"use strict";

const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { findRoot } = require("./root");
const R = require("../site/assets/js/blog-render.js");
const papersLib = require("./papers");
const siteBuild = require("./build-site");

let ROOT;
try {
  ROOT = findRoot();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const SITE = path.join(ROOT, "site");
const BLOG = path.join(SITE, "blog");
const PORT = Number(process.env.ZTQ_PORT || 8787);
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const RESERVED = new Set(["write", "tag", "tags", "feed", "page", "assets", "posts", "admin"]);
const KINDS = new Set(["paper", "talk", "award", "other"]);

function fail(message, status) {
  const error = new Error(message);
  error.status = status || 400;
  throw error;
}

function today() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 1)}\n`);
}

function plain(value, label, max) {
  const text = String(value == null ? "" : value).replace(/\r\n/g, "\n").trim();
  if (text.length > max) fail(`${label}太长了`);
  if (/[<>]/.test(text)) fail(`${label}里不要写 HTML`);
  return text;
}

function uid(prefix) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

let chain = Promise.resolve();
function exclusive(fn) {
  const run = chain.then(() => fn());
  chain = run.then(
    () => {},
    () => {}
  );
  return run;
}

/* Home -------------------------------------------------------------------------------------------- */

const HOME = path.join(SITE, "index.html");

function takeInner(html, start, tag) {
  const open = new RegExp(`<${tag}\\b`, "gi");
  const close = new RegExp(`</${tag}>`, "gi");
  let depth = 1;
  let i = start;
  while (i < html.length) {
    open.lastIndex = i;
    close.lastIndex = i;
    const nextOpen = open.exec(html);
    const nextClose = close.exec(html);
    if (!nextClose) return null;
    if (nextOpen && nextOpen.index < nextClose.index) {
      depth += 1;
      i = nextOpen.index + nextOpen[0].length;
    } else {
      depth -= 1;
      if (depth === 0) return { inner: html.slice(start, nextClose.index), close: nextClose.index };
      i = nextClose.index + nextClose[0].length;
    }
  }
  return null;
}

function decodeText(inner) {
  const withBreaks = inner.replace(/<br\s*\/?>/gi, "\n");
  return withBreaks.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code) => {
    if (code[0] === "#") {
      const point = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) ? String.fromCodePoint(point) : all;
    }
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[code.toLowerCase()] || all;
  });
}

function escapeText(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function homeFields(html) {
  const fields = [];
  const re = /<([a-z0-9]+)\b[^>]*\bdata-ztq="([a-z0-9.]+)"[^>]*>/gi;
  let match;
  while ((match = re.exec(html))) {
    const found = takeInner(html, match.index + match[0].length, match[1]);
    if (!found) continue;
    const rich = /<(?!br\s*\/?>)/i.test(found.inner);
    fields.push({
      key: match[2],
      br: /<br\s*\/?>/i.test(found.inner),
      rich,
      text: rich ? "" : decodeText(found.inner),
    });
  }
  const email = html.match(/<a\b[^>]*\bdata-email\b[^>]*\bdata-user="([^"]*)"[^>]*\bdata-domain="([^"]*)"/);
  return { fields, email: email ? { user: email[1], domain: email[2] } : null };
}

function replaceField(html, key, text) {
  const re = new RegExp(`<([a-z0-9]+)\\b[^>]*\\bdata-ztq="${key}"[^>]*>`, "i");
  const match = re.exec(html);
  if (!match) fail(`首页上没有「${key}」`);
  const start = match.index + match[0].length;
  const found = takeInner(html, start, match[1]);
  if (!found) fail(`首页上的「${key}」读不出来`);
  if (/<(?!br\s*\/?>)/i.test(found.inner)) fail(`「${key}」里有链接或排版，请直接改 site/index.html`);
  const br = /<br\s*\/?>/i.test(found.inner);
  const normalized = String(text).replace(/\r\n/g, "\n");
  if (decodeText(found.inner) === normalized) return html;
  if (!br && normalized.includes("\n")) fail(`「${key}」是一行`);
  const inner = br ? escapeText(normalized).split("\n").join("<br>") : escapeText(normalized);
  return html.slice(0, start) + inner + html.slice(found.close);
}

function setEmail(html, user, domain) {
  if (!/^[A-Za-z0-9._+-]{1,64}$/.test(user || "")) fail("邮箱名只能用字母、数字、点、下划线和加号");
  if (!/^[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/.test(domain || "")) fail("邮箱域名不对");
  return html.replace(/<a\b[^>]*\bdata-email\b[^>]*>[\s\S]*?<\/a>/g, (tag) =>
    tag
      .replace(/data-user="[^"]*"/, `data-user="${user}"`)
      .replace(/data-domain="[^"]*"/, `data-domain="${domain}"`)
      .replace(/(<span data-email-text>)[\s\S]*?(<\/span>)/, `$1${user} [at] ${domain}$2`)
  );
}

function readHome() {
  return homeFields(fs.readFileSync(HOME, "utf8"));
}

function saveHome(body) {
  let html = fs.readFileSync(HOME, "utf8");
  const fields = body && body.fields;
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) fail("首页数据不对");
  for (const [key, text] of Object.entries(fields)) {
    if (!/^[a-z0-9.]+$/.test(key)) fail("字段名不对");
    if (typeof text !== "string") fail("内容不对");
    if (text.length > 4000) fail("这段太长了");
    html = replaceField(html, key, text);
  }
  if (body.email) html = setEmail(html, String(body.email.user || "").trim(), String(body.email.domain || "").trim());
  fs.writeFileSync(HOME, html);
  return readHome();
}

/* Blog -------------------------------------------------------------------------------------------- */

function postFile(slug) {
  if (!SLUG.test(slug) || RESERVED.has(slug)) fail("网址只能用小写字母、数字和连字符");
  return path.join(BLOG, slug, "index.md");
}

function listPosts() {
  if (!fs.existsSync(BLOG)) return [];
  const posts = [];
  for (const entry of fs.readdirSync(BLOG, { withFileTypes: true })) {
    if (!entry.isDirectory() || !SLUG.test(entry.name) || RESERVED.has(entry.name)) continue;
    const file = path.join(BLOG, entry.name, "index.md");
    if (!fs.existsSync(file)) continue;
    const { meta } = R.parseFrontMatter(fs.readFileSync(file, "utf8"));
    posts.push({
      slug: entry.name,
      title: String(meta.title || entry.name),
      date: String(meta.date || "").slice(0, 10),
      tags: R.normalizeTags(meta.tags),
      pinned: meta.pinned === true,
      draft: meta.draft === true,
      lang: meta.lang === "en" ? "en" : "zh",
    });
  }
  posts.sort((a, b) => String(b.date).localeCompare(String(a.date)) || (a.slug < b.slug ? 1 : -1));
  return posts;
}

function readPost(slug) {
  const file = postFile(slug);
  if (!fs.existsSync(file)) fail("找不到这篇文章", 404);
  const { meta, body } = R.parseFrontMatter(fs.readFileSync(file, "utf8"));
  const dir = path.dirname(file);
  const images = fs
    .readdirSync(dir)
    .filter((name) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.(webp|jpe?g|png|gif|svg|avif)$/i.test(name));
  return {
    slug,
    title: String(meta.title || ""),
    date: String(meta.date || "").slice(0, 10),
    updated: meta.updated ? String(meta.updated).slice(0, 10) : "",
    tags: R.normalizeTags(meta.tags),
    summary: String(meta.summary || ""),
    cover: String(meta.cover || ""),
    pinned: meta.pinned === true,
    draft: meta.draft === true,
    lang: meta.lang === "en" ? "en" : "zh",
    body: body.replace(/^\n+/, ""),
    images,
  };
}

function imageName(name) {
  const base = path.basename(String(name || ""));
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.(webp|jpe?g|png|gif|svg|avif)$/i.test(base)) fail("图片文件名只能用字母、数字、点、下划线和连字符");
  return base;
}

function writePost(slug, input, isNew) {
  const file = postFile(slug);
  if (isNew && fs.existsSync(file)) fail("这个网址已经有文章了");
  if (!isNew && !fs.existsSync(file)) fail("找不到这篇文章", 404);
  const title = plain(input.title, "标题", 200);
  if (!title) fail("先写个标题");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date || "")) fail("日期写成 YYYY-MM-DD");
  const body = String(input.body || "").replace(/\r\n/g, "\n");
  if (!body.trim()) fail("正文还是空的");
  if (body.length > 200000) fail("正文太长了");
  const summary = plain(input.summary, "摘要", 500);
  let cover = String(input.cover || "").trim();
  if (cover) cover = imageName(cover);
  const meta = {
    title,
    date: input.date,
    updated: !isNew && input.date !== today() ? today() : undefined,
    tags: R.normalizeTags(input.tags),
    summary: summary || undefined,
    cover: cover || undefined,
    pinned: input.pinned === true || undefined,
    lang: input.lang === "en" ? "en" : undefined,
    draft: input.draft === true || undefined,
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, R.stringifyFrontMatter(meta, body.replace(/\s+$/, "") + "\n"));
  return readPost(slug);
}

function deletePost(slug) {
  const file = postFile(slug);
  const dir = path.dirname(file);
  if (!fs.existsSync(file)) fail("找不到这篇文章", 404);
  const root = path.resolve(BLOG);
  const real = fs.realpathSync(dir);
  if (real !== path.join(root, slug)) fail("这篇文章的文件夹不对");
  fs.rmSync(real, { recursive: true });
  return { ok: true };
}

/* News, photos, videos ---------------------------------------------------------------------------- */

function cleanNews(item) {
  if (!item || typeof item !== "object") fail("新闻格式不对");
  const id = String(item.id || "");
  if (!/^[A-Za-z0-9-]{1,40}$/.test(id)) fail("新闻编号不对");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date || "")) fail("新闻日期写成 YYYY-MM-DD");
  const text = String(item.text || "").trim();
  const textEn = String(item.text_en || "").trim();
  if (!text && !textEn) fail("新闻要有中文或英文");
  if (text.length > 2000 || textEn.length > 2000) fail("新闻太长了");
  const link = String(item.link || "").trim();
  if (link && !/^https?:\/\/\S+$/i.test(link)) fail("链接要以 http:// 或 https:// 开头");
  const image = String(item.image || "").trim();
  if (image && !/^img\/[A-Za-z0-9-]+\.(webp|jpe?g|png)$/i.test(image)) fail("新闻配图路径不对");
  const out = { id, date: item.date, kind: KINDS.has(item.kind) ? item.kind : "other" };
  if (text) out.text = text;
  if (textEn) out.text_en = textEn;
  if (link) out.link = link;
  if (image) out.image = image;
  return out;
}

const NEWS_FILE = path.join(SITE, "news", "news.json");
const PHOTO_FILE = path.join(SITE, "photos", "photos.json");
const VIDEO_FILE = path.join(SITE, "videos", "videos.json");

function saveNews(list) {
  if (!Array.isArray(list)) fail("新闻列表不对");
  if (list.length > 500) fail("新闻太多了");
  const next = list.map(cleanNews);
  const ids = new Set(next.map((item) => item.id));
  if (ids.size !== next.length) fail("新闻编号重复了");
  const prev = readJson(NEWS_FILE, []);
  writeJson(NEWS_FILE, next);
  const used = new Set(next.map((item) => item.image).filter(Boolean));
  (Array.isArray(prev) ? prev : []).forEach((item) => {
    if (item && item.image && !used.has(item.image) && /^img\/[A-Za-z0-9-]+\.(webp|jpe?g|png)$/i.test(item.image)) {
      const file = path.join(SITE, "news", item.image);
      if (fs.existsSync(file)) fs.rmSync(file);
    }
  });
  return next;
}

function cleanPhoto(input, existing) {
  const next = { ...existing };
  for (const key of ["caption", "caption_en", "place", "album"]) {
    const value = plain(input[key], "照片说明", 200);
    if (value) next[key] = value;
    else delete next[key];
  }
  const date = String(input.date || "").trim();
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail("照片日期写成 YYYY-MM-DD");
    next.date = date;
  } else delete next.date;
  return next;
}

function savePhotos(list) {
  if (!Array.isArray(list)) fail("照片列表不对");
  const current = readJson(PHOTO_FILE, []);
  const byId = new Map((Array.isArray(current) ? current : []).map((item) => [item.id, item]));
  if (list.length !== byId.size) fail("照片列表不完整，请刷新后再保存");
  const next = list.map((item) => {
    const existing = byId.get(item && item.id);
    if (!existing) fail("找不到这张照片，请刷新");
    return cleanPhoto(item, existing);
  });
  writeJson(PHOTO_FILE, next);
  return next;
}

function deletePhoto(id) {
  if (!/^[A-Za-z0-9-]{1,40}$/.test(id)) fail("照片编号不对");
  const current = readJson(PHOTO_FILE, []);
  const item = (Array.isArray(current) ? current : []).find((photo) => photo.id === id);
  if (!item) fail("找不到这张照片", 404);
  writeJson(PHOTO_FILE, current.filter((photo) => photo.id !== id));
  for (const name of [item.file, item.thumb]) {
    if (typeof name === "string" && /^img\/[A-Za-z0-9-]+\.webp$/i.test(name)) {
      const file = path.join(SITE, "photos", name);
      if (fs.existsSync(file)) fs.rmSync(file);
    }
  }
  return readJson(PHOTO_FILE, []);
}

function cleanVideo(item) {
  if (!item || typeof item !== "object") fail("视频格式不对");
  const id = String(item.id || "");
  if (!/^[a-z0-9-]{1,40}$/.test(id)) fail("视频编号只能用小写字母、数字和连字符");
  const title = plain(item.title, "标题", 200);
  const titleEn = plain(item.titleEn, "英文标题", 200);
  const titleZh = plain(item.titleZh, "中文标题", 200);
  if (!title && !(titleEn && titleZh)) fail("视频要有标题");
  const file = String(item.file || "").trim();
  const url = String(item.url || "").trim();
  const upload = /^media\/[a-z0-9-]+\.(mp4|webm)$/i.test(file);
  if (file && !upload) fail("视频文件要放在 media/ 里，并且是 mp4 或 webm");
  if (!upload && !/^https:\/\/\S+$/i.test(url)) fail("视频要有文件，或者一个 https 地址");
  const poster = String(item.poster || "").trim();
  if (poster && !/^media\/[a-z0-9-]+\.(jpe?g|png|webp)$/i.test(poster)) fail("封面要放在 media/ 里");
  const values = { id };
  if (title) values.title = title;
  if (titleEn) values.titleEn = titleEn;
  if (titleZh) values.titleZh = titleZh;
  for (const key of ["description", "descriptionEn", "descriptionZh"]) {
    const value = String(item[key] || "").replace(/\r\n/g, "\n").trim();
    if (value.length > 4000) fail("说明太长了");
    if (/[<>]/.test(value)) fail("说明里不要写 HTML");
    if (value) values[key] = value;
  }
  if (upload) values.file = file;
  else values.url = url;
  if (poster) values.poster = poster;
  const out = {};
  for (const key of [...Object.keys(item), ...Object.keys(values)]) {
    if (values[key] != null && !Object.prototype.hasOwnProperty.call(out, key)) out[key] = values[key];
  }
  return out;
}

function saveVideos(list) {
  if (!Array.isArray(list)) fail("视频列表不对");
  if (list.length > 100) fail("视频太多了");
  const next = list.map(cleanVideo);
  const ids = new Set(next.map((item) => item.id));
  if (ids.size !== next.length) fail("视频编号重复了");
  const prev = readJson(VIDEO_FILE, []);
  writeJson(VIDEO_FILE, next);
  const used = new Set();
  next.forEach((item) => {
    if (item.file) used.add(item.file);
    if (item.poster) used.add(item.poster);
  });
  (Array.isArray(prev) ? prev : []).forEach((item) => {
    for (const name of [item && item.file, item && item.poster]) {
      if (typeof name === "string" && !used.has(name) && /^media\/[a-z0-9-]+\.(mp4|webm|jpe?g|png|webp)$/i.test(name)) {
        const file = path.join(SITE, "videos", name);
        if (fs.existsSync(file)) fs.rmSync(file);
      }
    }
  });
  return next;
}

function mediaKind(buf, filename) {
  const name = String(filename || "").toLowerCase();
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return "jpeg";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buf.length > 6 && buf.toString("ascii", 0, 4) === "GIF8") return "gif";
  if (buf.length > 12 && buf.toString("ascii", 4, 8) === "ftyp") return "mp4";
  if (buf.length > 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return "webm";
  if (name.endsWith(".mp4")) return "";
  return "";
}

function writeTemp(buf) {
  const file = path.join(os.tmpdir(), `ztq-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  fs.writeFileSync(file, buf);
  return file;
}

function ffmpeg(args) {
  const result = spawnSync("ffmpeg", args, { encoding: "utf8" });
  if (result.error && result.error.code === "ENOENT") fail("这台电脑没有 ffmpeg，处理不了图片", 500);
  if (result.status !== 0) fail(`图片没有转好：${(result.stderr || "").split("\n").slice(-4).join(" ").slice(0, 300)}`, 500);
}

function probeSize(file) {
  const result = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", file], { encoding: "utf8" });
  const match = /^(\d+)x(\d+)/.exec((result.stdout || "").trim());
  return match ? { w: Number(match[1]), h: Number(match[2]) } : { w: 0, h: 0 };
}

function storeImage(buf, filename) {
  const kind = mediaKind(buf, filename);
  if (!["png", "jpeg", "webp", "gif"].includes(kind)) fail("请上传 png、jpg、webp 或 gif");
  if (buf.length > 20 * 1024 * 1024) fail("图片超过 20 MB");
  const temp = writeTemp(buf);
  try {
    const id = uid("p-").toLowerCase();
    const dir = path.join(SITE, "photos", "img");
    fs.mkdirSync(dir, { recursive: true });
    const full = path.join(dir, `${id}.webp`);
    const thumb = path.join(dir, `${id}-s.webp`);
    ffmpeg(["-y", "-i", temp, "-vf", "scale='min(2000,iw)':-2", "-c:v", "libwebp", "-quality", "80", full]);
    ffmpeg(["-y", "-i", full, "-vf", "scale='min(640,iw)':-2", "-c:v", "libwebp", "-quality", "75", thumb]);
    const size = probeSize(full);
    const item = { id, file: `img/${id}.webp`, thumb: `img/${id}-s.webp`, w: size.w, h: size.h, date: today() };
    const list = readJson(PHOTO_FILE, []);
    list.unshift(item);
    writeJson(PHOTO_FILE, list);
    return item;
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function storeNewsImage(buf, filename) {
  const kind = mediaKind(buf, filename);
  if (!["png", "jpeg", "webp", "gif"].includes(kind)) fail("请上传 png、jpg、webp 或 gif");
  if (buf.length > 12 * 1024 * 1024) fail("图片超过 12 MB");
  const temp = writeTemp(buf);
  try {
    const id = uid("n-").toLowerCase();
    const dir = path.join(SITE, "news", "img");
    fs.mkdirSync(dir, { recursive: true });
    const full = path.join(dir, `${id}.webp`);
    ffmpeg(["-y", "-i", temp, "-vf", "scale='min(1400,iw)':-2", "-c:v", "libwebp", "-quality", "80", full]);
    return { image: `img/${id}.webp` };
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function storeVideo(buf, filename) {
  const kind = mediaKind(buf, filename);
  if (kind !== "mp4" && kind !== "webm") fail("请上传 mp4 或 webm");
  if (buf.length > 100 * 1024 * 1024) fail("视频超过 100 MB");
  const id = uid("v-").toLowerCase();
  const ext = kind === "webm" ? "webm" : "mp4";
  const dir = path.join(SITE, "videos", "media");
  fs.mkdirSync(dir, { recursive: true });
  const file = `media/${id}.${ext}`;
  fs.writeFileSync(path.join(SITE, "videos", file), buf);
  const list = readJson(VIDEO_FILE, []);
  const item = { id, title: "未命名视频", file };
  list.unshift(item);
  writeJson(VIDEO_FILE, Array.isArray(list) ? list : [item]);
  return item;
}

function storePoster(id, buf, filename) {
  if (!/^[a-z0-9-]{1,40}$/.test(id)) fail("视频编号不对");
  const list = readJson(VIDEO_FILE, []);
  const item = (Array.isArray(list) ? list : []).find((video) => video.id === id);
  if (!item) fail("找不到这个视频", 404);
  const kind = mediaKind(buf, filename);
  if (!["png", "jpeg", "webp"].includes(kind)) fail("封面请用 png、jpg 或 webp");
  if (buf.length > 8 * 1024 * 1024) fail("封面超过 8 MB");
  const ext = kind === "png" ? "png" : kind === "webp" ? "webp" : "jpg";
  const poster = `media/${id}.${ext}`;
  const dir = path.join(SITE, "videos", "media");
  fs.mkdirSync(dir, { recursive: true });
  if (item.poster && item.poster !== poster && /^media\/[a-z0-9-]+\.(jpe?g|png|webp)$/i.test(item.poster)) {
    const old = path.join(SITE, "videos", item.poster);
    if (fs.existsSync(old)) fs.rmSync(old);
  }
  fs.writeFileSync(path.join(SITE, "videos", poster), buf);
  item.poster = poster;
  writeJson(VIDEO_FILE, list);
  return item;
}

/* Playground and papers --------------------------------------------------------------------------- */

function cleanCatalog(data) {
  if (!data || !Array.isArray(data.groups)) fail("趣味目录格式不对");
  if (data.groups.length > 8) fail("分组太多了");
  const seen = new Set();
  const groups = data.groups.map((group) => {
    const id = String((group && group.id) || "");
    if (!/^[a-z][a-z0-9-]{0,30}$/.test(id)) fail("分组编号只能用小写字母、数字和连字符");
    const cards = (group.cards || []).map((card) => {
      const key = String((card && card.key) || "");
      if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(key)) fail(`卡片编号不对：${key || "（空的）"}`);
      if (seen.has(key)) fail(`卡片重复了：${key}`);
      seen.add(key);
      if (!fs.existsSync(path.join(SITE, "playground", key, "index.html"))) fail(`还没有页面 /playground/${key}/ ，先把那一页做好再加卡片`);
      const item = {
        key,
        kickerEn: plain(card.kickerEn, "角标", 80),
        kickerZh: plain(card.kickerZh, "角标", 80),
        en: plain(card.en, "标题", 80),
        zh: plain(card.zh, "标题", 80),
        textEn: plain(card.textEn, "说明", 500),
        textZh: plain(card.textZh, "说明", 500),
      };
      if (!item.en || !item.zh) fail(`「${key}」要有中英文标题`);
      if (card.hidden === true) item.hidden = true;
      return item;
    });
    if (!cards.length) fail("每个分组至少留一张卡片");
    if (cards.length > 24) fail("一个分组里卡片太多了");
    return {
      id,
      en: plain(group.en, "分组标题", 80),
      zh: plain(group.zh, "分组标题", 80),
      leadEn: plain(group.leadEn, "分组导语", 300),
      leadZh: plain(group.leadZh, "分组导语", 300),
      cards,
    };
  });
  const ids = new Set(groups.map((group) => group.id));
  if (ids.size !== groups.length) fail("分组编号重复了");
  return {
    titleEn: plain(data.titleEn || "Playground", "页标题", 40) || "Playground",
    titleZh: plain(data.titleZh || "趣味", "页标题", 40) || "趣味",
    leadEn: plain(data.leadEn, "页导语", 400),
    leadZh: plain(data.leadZh, "页导语", 400),
    groups,
  };
}

function readPlay() {
  const catalog = readJson(path.join(SITE, "playground", "catalog.json"), { groups: [] });
  const pages = fs
    .readdirSync(path.join(SITE, "playground"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^[a-z0-9-]+$/.test(entry.name) && fs.existsSync(path.join(SITE, "playground", entry.name, "index.html")))
    .map((entry) => entry.name)
    .sort();
  return { catalog, pages };
}

function savePlay(data) {
  const catalog = cleanCatalog(data);
  writeJson(path.join(SITE, "playground", "catalog.json"), catalog);
  return readPlay();
}

function bibFields(src) {
  const text = String(src || "").trim();
  const open = text.indexOf("{");
  if (open < 0 || !/^@/i.test(text)) fail("这不像 BibTeX，要以 @article{ 这样开头");
  const body = text.slice(open + 1);
  const id = (body.split(",")[0] || "").trim();
  const fields = {};
  const re = /([A-Za-z]\w*)\s*=\s*([{"])/g;
  let match;
  while ((match = re.exec(body))) {
    const key = match[1].toLowerCase();
    let i = match.index + match[0].length;
    if (match[2] === "{") {
      let depth = 1;
      const start = i;
      while (i < body.length && depth) {
        if (body[i] === "{") depth += 1;
        else if (body[i] === "}") depth -= 1;
        i += 1;
      }
      fields[key] = body.slice(start, i - 1).replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
    } else {
      const start = i;
      while (i < body.length && body[i] !== '"') i += 1;
      fields[key] = body.slice(start, i).replace(/\s+/g, " ").trim();
    }
  }
  const authors = String(fields.author || "")
    .split(/\s+and\s+/i)
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => {
      const me = /zhao,\s*tian-?qi|tian-?qi zhao/i.test(name);
      return me ? { name, me: true } : { name };
    });
  const volume = fields.volume || "";
  const number = fields.number || "";
  const pages = fields.pages || "";
  const cite = [volume && number ? `${volume} (${number})` : volume, pages].filter(Boolean).join(", ");
  return {
    id: id.replace(/[^a-z0-9]/gi, "").toLowerCase(),
    year: Number(fields.year) || "",
    venue: fields.journal || "",
    venueShort: fields.journal || "",
    titleHtml: fields.title || "",
    authors,
    cite,
    doi: String(fields.doi || "").replace(/^https?:\/\/doi\.org\//i, ""),
    bibtex: text,
  };
}

function defaultBib(paper) {
  const authors = paper.authors.map((author) => author.name).join(" and ");
  const title = String(paper.titleHtml || "").replace(/<[^>]+>/g, "");
  return `@article{${paper.id},\n  title = {${title}},\n  author = {${authors}},\n  journal = {${paper.venue}},\n  year = {${paper.year}},\n  doi = {${paper.doi}},\n  url = {https://doi.org/${paper.doi}},\n}`;
}

function cleanPaper(item) {
  if (!item || typeof item !== "object") fail("论文格式不对");
  const id = String(item.id || "").toLowerCase();
  if (!/^[a-z][a-z0-9]{1,40}$/.test(id)) fail("论文编号用小写字母和数字，例如 zhao2024spinel");
  const doi = String(item.doi || "").trim().replace(/^https?:\/\/doi\.org\//i, "");
  if (!/^10\.\d{4,9}\/\S+$/.test(doi) || /[<>\s]/.test(doi)) fail("DOI 要像 10.1021/xxxx");
  const year = Number(item.year);
  if (!Number.isInteger(year) || year < 1950 || year > 2100) fail("年份不对");
  if (!Array.isArray(item.authors) || !item.authors.length) fail("至少写一位作者");
  if (item.authors.length > 40) fail("作者太多了");
  const authors = item.authors.map((author) => {
    const name = plain(author && author.name, "作者", 80);
    if (!name) fail("作者姓名是空的");
    return author.me === true ? { name, me: true } : { name };
  });
  const paper = {
    id,
    year,
    first: item.first === true,
    review: item.review === true,
    venue: plain(item.venue, "期刊", 160),
    venueShort: plain(item.venueShort, "期刊缩写", 40),
    titleHtml: (() => {
      try {
        return papersLib.titleHtml(String(item.titleHtml || "").trim());
      } catch (error) {
        fail(error.message);
      }
    })(),
    authors,
    cite: plain(item.cite, "卷期页", 80),
    doi,
    bibtex: String(item.bibtex || "").trim(),
  };
  if (!paper.venue || !paper.venueShort || !paper.titleHtml) fail("期刊和题名都要写");
  if (paper.bibtex && !/^@\w+\s*\{/.test(paper.bibtex)) fail("BibTeX 要以 @article{ 这样开头");
  if (!paper.bibtex) paper.bibtex = defaultBib(paper);
  return paper;
}

function readPapers() {
  return papersLib.load(SITE);
}

function savePapers(list) {
  if (!Array.isArray(list)) fail("论文列表不对");
  if (list.length > 200) fail("论文太多了");
  const papers = list.map(cleanPaper);
  const ids = new Set(papers.map((paper) => paper.id));
  if (ids.size !== papers.length) fail("论文编号重复了");
  const dois = new Set(papers.map((paper) => paper.doi.toLowerCase()));
  if (dois.size !== papers.length) fail("DOI 重复了");
  writeJson(path.join(SITE, "publications", "papers.json"), papers);
  papersLib.writeDerived(SITE, papers);
  return papers;
}

/* Build and git ----------------------------------------------------------------------------------- */

function rebuild() {
  const sitemap = path.join(SITE, "sitemap.xml");
  const before = fs.existsSync(sitemap) ? fs.readFileSync(sitemap) : null;
  const logs = [];
  const write = console.log;
  console.log = (...args) => logs.push(args.map(String).join(" "));
  try {
    siteBuild.build();
    return { ok: true, log: logs.join("\n").trim() };
  } catch (error) {
    fail(String(error && error.message ? error.message : error).slice(0, 800), 500);
  } finally {
    console.log = write;
    if (before) fs.writeFileSync(sitemap, before);
  }
}

function gitStatus() {
  const result = spawnSync("git", ["status", "--short"], { cwd: ROOT, encoding: "utf8" });
  const branch = spawnSync("git", ["branch", "--show-current"], { cwd: ROOT, encoding: "utf8" });
  return { branch: (branch.stdout || "").trim(), short: (result.stdout || "").trim() };
}

function overview() {
  const posts = listPosts();
  const news = readJson(NEWS_FILE, []);
  const photos = readJson(PHOTO_FILE, []);
  const videos = readJson(VIDEO_FILE, []);
  const play = readPlay();
  const papers = readPapers();
  const cards = play.catalog.groups.reduce((sum, group) => sum + group.cards.filter((card) => !card.hidden).length, 0);
  return {
    posts: posts.length,
    drafts: posts.filter((post) => post.draft).length,
    news: Array.isArray(news) ? news.length : 0,
    photos: Array.isArray(photos) ? photos.length : 0,
    videos: Array.isArray(videos) ? videos.length : 0,
    cards,
    papers: papers.length,
    git: gitStatus(),
  };
}

/* HTTP -------------------------------------------------------------------------------------------- */

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        req.destroy();
        reject(Object.assign(new Error("内容太大了"), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJsonBody(req) {
  const buf = await readBody(req, 2 * 1024 * 1024);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString("utf8"));
  } catch (error) {
    fail("这份数据不是 JSON");
  }
}

function sendJson(res, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function localOnly(req) {
  const remote = req.socket.remoteAddress;
  return remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
}

async function route(req, pathName) {
  const method = req.method || "GET";
  if (method === "GET" && pathName === "/api/overview") return overview();
  if (method === "GET" && pathName === "/api/git") return gitStatus();
  if (method === "POST" && pathName === "/api/build") return rebuild();

  if (method === "GET" && pathName === "/api/home") return readHome();
  if (method === "PUT" && pathName === "/api/home") return saveHome(await readJsonBody(req));

  if (method === "GET" && pathName === "/api/blog") return listPosts();
  const blogOne = pathName.match(/^\/api\/blog\/([a-z0-9-]+)$/);
  if (blogOne && method === "GET") return readPost(blogOne[1]);
  if (blogOne && method === "PUT") {
    const saved = writePost(blogOne[1], await readJsonBody(req), false);
    const built = rebuild();
    return { post: saved, ...built };
  }
  if (blogOne && method === "DELETE") {
    deletePost(blogOne[1]);
    return rebuild();
  }
  if (method === "POST" && pathName === "/api/blog") {
    const body = await readJsonBody(req);
    const saved = writePost(String(body.slug || ""), body, true);
    const built = rebuild();
    return { post: saved, ...built };
  }
  const blogImage = pathName.match(/^\/api\/blog\/([a-z0-9-]+)\/image$/);
  if (blogImage && method === "POST") {
    const file = postFile(blogImage[1]);
    if (!fs.existsSync(file)) fail("先保存文章，再加图片", 404);
    const name = imageName(req.headers["x-filename"]);
    const buf = await readBody(req, 12 * 1024 * 1024);
    if (!mediaKind(buf, name)) fail("这不像一张图片");
    fs.writeFileSync(path.join(path.dirname(file), name), buf);
    return { name };
  }
  const blogImageOne = pathName.match(/^\/api\/blog\/([a-z0-9-]+)\/image\/([^/]+)$/);
  if (blogImageOne && method === "DELETE") {
    const file = postFile(blogImageOne[1]);
    if (!fs.existsSync(file)) fail("找不到这篇文章", 404);
    const name = imageName(decodeURIComponent(blogImageOne[2]));
    const target = path.join(path.dirname(file), name);
    if (fs.existsSync(target)) fs.rmSync(target);
    return { ok: true };
  }

  if (method === "GET" && pathName === "/api/news") return readJson(NEWS_FILE, []);
  if (method === "PUT" && pathName === "/api/news") {
    const saved = saveNews(await readJsonBody(req));
    return { items: saved, ...rebuild() };
  }
  if (method === "POST" && pathName === "/api/news/image") {
    const buf = await readBody(req, 12 * 1024 * 1024);
    return storeNewsImage(buf, req.headers["x-filename"]);
  }

  if (method === "GET" && pathName === "/api/photos") return readJson(PHOTO_FILE, []);
  if (method === "PUT" && pathName === "/api/photos") {
    const saved = savePhotos(await readJsonBody(req));
    return { items: saved, ...rebuild() };
  }
  const photoOne = pathName.match(/^\/api\/photos\/([A-Za-z0-9-]+)$/);
  if (photoOne && method === "DELETE") {
    const items = deletePhoto(photoOne[1]);
    return { items, ...rebuild() };
  }
  if (method === "POST" && pathName === "/api/photos/upload") {
    const buf = await readBody(req, 20 * 1024 * 1024);
    const item = storeImage(buf, req.headers["x-filename"]);
    const built = rebuild();
    return { item, ...built };
  }

  if (method === "GET" && pathName === "/api/videos") return readJson(VIDEO_FILE, []);
  if (method === "PUT" && pathName === "/api/videos") {
    const saved = saveVideos(await readJsonBody(req));
    return { items: saved, ...rebuild() };
  }
  if (method === "POST" && pathName === "/api/videos/upload") {
    const buf = await readBody(req, 100 * 1024 * 1024);
    const item = storeVideo(buf, req.headers["x-filename"]);
    const built = rebuild();
    return { item, ...built };
  }
  const poster = pathName.match(/^\/api\/videos\/([a-z0-9-]+)\/poster$/);
  if (poster && method === "POST") {
    const buf = await readBody(req, 8 * 1024 * 1024);
    const item = storePoster(poster[1], buf, req.headers["x-filename"]);
    const built = rebuild();
    return { item, ...built };
  }

  if (method === "GET" && pathName === "/api/play") return readPlay();
  if (method === "PUT" && pathName === "/api/play") {
    const saved = savePlay(await readJsonBody(req));
    return { ...saved, ...rebuild() };
  }

  if (method === "GET" && pathName === "/api/papers") return readPapers();
  if (method === "PUT" && pathName === "/api/papers") {
    const saved = savePapers(await readJsonBody(req));
    return { items: saved, ...rebuild() };
  }
  if (method === "POST" && pathName === "/api/papers/bib") return bibFields((await readJsonBody(req)).bibtex);

  fail("没有这个地址", 404);
}

function serveSiteFile(res, rel, headOnly) {
  if (!/^(photos|videos)\/[A-Za-z0-9./_-]+$/.test(rel) || rel.includes("..")) {
    sendJson(res, 404, { error: "没有这个文件" });
    return;
  }
  const file = path.resolve(SITE, rel);
  const root = path.resolve(SITE) + path.sep;
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    sendJson(res, 404, { error: "没有这个文件" });
    return;
  }
  const types = { ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".mp4": "video/mp4", ".webm": "video/webm" };
  const type = types[path.extname(file).toLowerCase()];
  if (!type) {
    sendJson(res, 404, { error: "没有这个文件" });
    return;
  }
  const body = fs.readFileSync(file);
  res.writeHead(200, { "Content-Type": type, "Content-Length": body.length, "Cache-Control": "no-store" });
  res.end(headOnly ? undefined : body);
}

function openBrowser(url) {
  if (process.env.ZTQ_NO_BROWSER === "1") return;
  let child;
  if (process.platform === "win32") child = spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true });
  else if (process.platform === "darwin") child = spawn("open", [url], { detached: true, stdio: "ignore" });
  else child = spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
}

function serveApp(res) {
  const file = path.join(ROOT, "tools", "ztq", "app.html");
  const body = fs.readFileSync(file);
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function start() {
  const server = http.createServer((req, res) => {
    if (!localOnly(req)) {
      sendJson(res, 403, { error: "ZTQ 只在这台电脑上打开" });
      return;
    }
    const pathName = decodeURIComponent(new URL(req.url || "/", "http://127.0.0.1").pathname);
    if ((req.method === "GET" || req.method === "HEAD") && pathName.startsWith("/files/")) {
      serveSiteFile(res, pathName.slice("/files/".length), req.method === "HEAD");
      return;
    }
    if ((req.method === "GET" || req.method === "HEAD") && (pathName === "/" || pathName === "/index.html")) {
      if (req.method === "HEAD") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        res.end();
        return;
      }
      serveApp(res);
      return;
    }
    exclusive(() => route(req, pathName))
      .then((data) => sendJson(res, 200, data === undefined ? { ok: true } : data))
      .catch((error) => sendJson(res, error.status || 500, { error: error.message || "出错了" }));
  });
  const url = `http://127.0.0.1:${PORT}`;
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`ZTQ  ${url}`);
    console.log("管理页面已打开。关掉这个窗口，程序就停止。");
    openBrowser(url);
  });
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") console.error(`端口 ${PORT} 已经有 ZTQ 在运行。关掉那个窗口，或换一个端口后再打开。`);
    else console.error(error.message);
    process.exit(1);
  });
}

if (process.argv.includes("--help")) {
  console.log("Windows：双击网站文件夹里的 ZTQ.exe。\n终端：node tools/ztq.js");
} else {
  start();
}
