#!/usr/bin/env node
/*
 * Builds the News, Blog and Photos pages of tqzhaone.github.io from their content:
 *
 *   site/blog/<post>/index.md   one folder per post, its pictures next to it
 *   site/news/news.json         the news items
 *   site/photos/photos.json     the photos (the files are in site/photos/img/)
 *   site/videos/videos.json     videos with optional tags and an uploaded file or a media URL
 *
 * and writes, inside site/:
 *
 *   blog/index.html, blog/<post>/index.html, blog/posts.json, blog/feed.xml
 *   talks/index.html, reading/index.html (posts with the corresponding section tag)
 *   news/index.html
 *   photos/index.html
 *   videos/index.html, videos/feed.xml
 *   publications/index.html (from papers.html and bibtex.json, which tools/build.py writes)
 *   playground/index.html (the Playground page, last in the top bar)
 *   sitemap.xml (the new pages are added)
 *
 * The deploy workflow runs it before publishing site/, so the generated pages are never kept in the
 * repository (see .gitignore). Nothing needs installing: it uses Node's own modules and
 * site/assets/js/blog-render.js, the same Markdown code as the preview on the admin page.
 *
 *   node tools/build-site.js
 */
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const R = require("../site/assets/js/blog-render.js");

const ROOT = path.join(__dirname, "..");
const SITE = path.join(ROOT, "site");
const BLOG = path.join(SITE, "blog");
const NEWS = path.join(SITE, "news");
const PHOTOS = path.join(SITE, "photos");
const ORIGIN = "https://tqzhaone.github.io";
const AUTHOR = "Tianqi Zhao";
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const RESERVED = new Set(["write", "tag", "tags", "feed", "page", "assets", "posts", "admin"]);

// Comments and read counts use the same Twikoo backend as the guestbook on the home page.
const HOME = fs.readFileSync(path.join(SITE, "index.html"), "utf8");
const API = (/data-guestbook[^>]*data-api="([^"]+)"/.exec(HOME) || /data-api="([^"]+)"/.exec(HOME) || [, ""])[1];

const esc = R.esc;
const bi = (en, zh) => `<span data-l="en">${en}</span><span data-l="zh" lang="zh-CN">${zh}</span>`;
const pad = (n) => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const gitBlobSha = (buf) => crypto.createHash("sha1").update(`blob ${buf.length}\0`).update(buf).digest("hex");
const localPath = (p) => typeof p === "string" && p !== "" && !/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(p) && p.indexOf("..") === -1;

/* Dates ------------------------------------------------------------------------------------------- */

function parseDate(value) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(String(value || "").trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = [+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  // Dates are Beijing time.
  return { y, mo, d, iso: `${y}-${pad(mo)}-${pad(d)}`, time: Date.UTC(y, mo - 1, d, h, mi) - 8 * 3600 * 1000 };
}

const dateEn = (d) => `${MONTHS[d.mo - 1]} ${d.d}, ${d.y}`;
const dateZh = (d) => `${d.y} 年 ${d.mo} 月 ${d.d} 日`;
const dateBi = (d) => bi(dateEn(d), dateZh(d));

/* Image sizes, so pages don't jump while pictures load ------------------------------------------------ */

function imageSize(file) {
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch (error) {
    return null;
  }
  try {
    if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf.length > 10 && buf.toString("ascii", 0, 3) === "GIF") return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
    if (buf.length > 30 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
      const kind = buf.toString("ascii", 12, 16);
      if (kind === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
      if (kind === "VP8L") {
        const b = buf.readUInt32LE(21);
        return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) };
      }
      if (kind === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    }
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i++;
          continue;
        }
        const marker = buf[i + 1];
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
        }
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch (error) {
    return null;
  }
  return null;
}

const dims = (size) => (size && size.w && size.h ? ` width="${size.w}" height="${size.h}"` : "");

function sizeImages(html, dir) {
  return html.replace(/<img src="([^"]+)"/g, (tag, src) => {
    const file = src.replace(/&amp;/g, "&");
    return localPath(file) ? `${tag}${dims(imageSize(path.join(dir, file)))}` : tag;
  });
}

// Inline Markdown for short texts (news); a single paragraph loses its <p>.
function shortMd(text) {
  const html = R.render(String(text || "")).html.trim();
  const one = /^<p>([\s\S]*)<\/p>$/.exec(html);
  return one && one[1].indexOf("<p>") === -1 ? one[1] : html;
}

function readJson(file, fallback) {
  try {
    const raw = fs.readFileSync(file);
    return { data: JSON.parse(raw.toString("utf8")), version: gitBlobSha(raw) };
  } catch (error) {
    if (fs.existsSync(file)) console.warn(`could not read ${path.relative(ROOT, file)}: ${error.message}`);
    return { data: fallback, version: "" };
  }
}

/* Shared page parts ----------------------------------------------------------------------------------- */

// Same as the home page: pick the language before the first paint.
const LANG_BOOT = `(function () {
        var lang = "en";
        try {
          var asked = new URLSearchParams(location.search).get("lang");
          if (asked === "zh" || asked === "en") {
            lang = asked;
            localStorage.setItem("site-lang", asked);
          } else if (localStorage.getItem("site-lang") === "zh") {
            lang = "zh";
          }
        } catch (e) {}
        document.documentElement.setAttribute("data-lang", lang);
        document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
        var t = document.documentElement.getAttribute("data-title-" + lang);
        if (t) document.title = t;
      })();`;

const POST_SECTIONS = [
  { key: "talks", en: "Talks and Posters", zh: "报告与海报", hintEn: "Presentation slides and conference posters", hintZh: "学术报告幻灯片与会议海报",
    leadEn: "Presentation slides and posters from academic meetings.", leadZh: "收录学术报告幻灯片和会议海报。", emptyEn: "No talks or posters published yet.", emptyZh: "暂无公开的报告或海报。" },
  { key: "reading", en: "Reading Notes", zh: "文献笔记", legacyTag: "读文献", hintEn: "Notes on research articles", hintZh: "论文中的研究问题、方法与主要发现",
    leadEn: "Notes on research questions, experimental design and key findings in the literature.", leadZh: "围绕研究问题、实验设计和关键图表，梳理论文的主要发现。", emptyEn: "No reading notes published yet.", emptyZh: "暂无公开的文献笔记。" },
];

const UPDATES = [
  ["publications", "/publications/", "Publications", "论文", "Journal articles and BibTeX records", "期刊论文与 BibTeX 引文"],
  ["news", "/news/", "News", "新闻", "Publications, conferences and awards", "论文发表、学术会议与获奖信息"],
  ["blog", "/blog/", "Blog", "博客", "Research notes and personal essays", "研究札记与个人随笔"],
  ["videos", "/videos/", "Videos", "视频", "Research and science videos", "科研与科普短片"],
  ["photos", "/photos/", "Photos", "照片", "Laboratory life and travel", "实验室日常与旅行记录"],
  ...POST_SECTIONS.map(s => [s.key, `/${s.key}/`, s.en, s.zh, s.hintEn, s.hintZh]),
];

// A drop-down in the top bar (assets/js/nav.js); in the phone menu its links are listed.
function navGroup(id, en, zh, list, current, extraClass = "") {
  const items = list
    .map(
      ([key, href, itemEn, itemZh, hintEn, hintZh]) =>
        `            <a href="${href}"${key === current ? ' class="is-active" aria-current="page"' : ""}><span class="nav__item">${bi(itemEn, itemZh)}</span><span class="nav__hint">${bi(hintEn, hintZh)}</span></a>`
    )
    .join("\n");
  const here = list.some(([key]) => key === current);
  return `        <div class="nav__group${here ? " is-current" : ""}" data-navgroup>
          <button class="nav__toggle" type="button" aria-expanded="false" aria-controls="${id}">${bi(en, zh)}<svg class="nav__chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 4.5 6 7.5 9 4.5"></path></svg></button>
          <div class="nav__menu${extraClass}" id="${id}">
${items}
          </div>
        </div>`;
}

function topbar(current) {
  const link = (href, en, zh, key) =>
    `        <a href="${href}"${key && key === current ? ' class="is-active" aria-current="page"' : ""}>${bi(en, zh)}</a>`;
  return `    <header class="topbar is-solid" data-topbar>
      <a class="brand" href="/"><img class="brand__seal" src="/assets/img/favicon.svg" width="24" height="24" alt="">Tianqi Zhao</a>
      <nav class="nav" id="site-nav" aria-label="Sections">
${link("/#research", "Research", "研究")}
${link("/#cv", "CV", "简历")}
${navGroup("nav-updates", "Updates", "动态", UPDATES, current, " nav__menu--two")}
${link("/#contact", "Contact", "联系")}
${link("/#guestbook", "Guestbook", "留言板")}
${link("/playground/", "Playground", "趣味", "playground")}
        <div class="nav__group wx" data-navgroup data-weather hidden>
          <button class="nav__toggle" type="button" aria-expanded="false" aria-controls="nav-weather"><span class="wx__now"></span><svg class="nav__chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 4.5 6 7.5 9 4.5"></path></svg></button>
          <div class="nav__menu wx__panel" id="nav-weather"></div>
        </div>
      </nav>
      <button class="theme-switch" type="button" hidden aria-label="Switch theme">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <g class="theme-switch__sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g>
          <path class="theme-switch__moon" d="M20.5 14.2A8.8 8.8 0 0 1 9.8 3.5a8.8 8.8 0 1 0 10.7 10.7Z"/>
        </svg>
      </button>
      <div class="lang" role="group" aria-label="Language / 语言">
        <button type="button" data-set-lang="en" lang="en" aria-pressed="true">EN</button>
        <button type="button" data-set-lang="zh" lang="zh-CN" aria-pressed="false">中文</button>
      </div>
      <button class="menu" type="button" aria-expanded="false" aria-controls="site-nav" data-menu>
        <span class="menu__bars" aria-hidden="true"></span>
        <span class="sr-only">${bi("Menu", "菜单")}</span>
      </button>
    </header>`;
}

function footer() {
  const links = UPDATES.filter(([key]) => key !== "videos");
  return `    <footer class="footer">
      <div class="wrap footer__row">
        <span>© ${new Date().getFullYear()} ${AUTHOR}</span>
        <span class="footer__visits" data-visits data-api="${esc(API)}" hidden></span>
        <span class="footer__links">${links.map(([, href, en, zh]) => `<a href="${href}">${bi(en, zh)}</a>`).join("")}<a href="/blog/feed.xml">RSS</a></span>
      </div>
    </footer>`;
}

function page(o) {
  const image = o.image || `${ORIGIN}/assets/img/og.png`;
  return `<!doctype html>
<html lang="en" data-lang="en" data-title-en="${esc(o.titleEn)}" data-title-zh="${esc(o.titleZh)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>${esc(o.titleEn)}</title>
    <meta name="description" content="${esc(o.description)}">
    <meta name="theme-color" content="#000000">
    <meta name="color-scheme" content="light dark">
    <link rel="canonical" href="${esc(o.url)}">
    <link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
    <link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
    <link rel="alternate" type="application/rss+xml" title="${AUTHOR} · ${o.current === "videos" ? "Videos" : "Blog"}" href="/${o.current === "videos" ? "videos" : "blog"}/feed.xml">
    <meta property="og:type" content="${o.type || "website"}">
    <meta property="og:url" content="${esc(o.url)}">
    <meta property="og:title" content="${esc(o.ogTitle || o.titleEn)}">
    <meta property="og:description" content="${esc(o.description)}">
    <meta property="og:image" content="${esc(image)}">
    <meta name="twitter:card" content="summary_large_image">
${o.head || ""}    <link rel="preload" href="/assets/fonts/cardo-400.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="preload" href="/assets/fonts/fira-400.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="/assets/css/site.css?v=videos">
    <link rel="stylesheet" href="/assets/css/pages.css?v=video-cards">
    <link rel="stylesheet" href="/assets/css/theme.css?v=videos">
    <script src="/assets/js/theme.js"></script>
    <script>
      ${LANG_BOOT}
    </script>
  </head>
  <body class="content-page ${o.bodyClass || ""}">
    <a class="skip" href="#main">${bi("Skip to content", "跳到正文")}</a>
${topbar(o.current)}

    <main id="main">
${o.main}
    </main>

${footer()}

    <div class="lightbox" data-lightbox hidden>
      <div class="lightbox__stage" data-lightbox-stage>
        <img class="lightbox__img" alt="" data-lightbox-img>
      </div>
      <div class="lightbox__bar">
        <p class="lightbox__cap" data-lightbox-cap></p>
        <p class="lightbox__count" data-lightbox-count></p>
      </div>
      <button class="lightbox__btn lightbox__btn--prev" type="button" data-lightbox-prev><span class="sr-only">${bi("Previous", "上一张")}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg></button>
      <button class="lightbox__btn lightbox__btn--next" type="button" data-lightbox-next><span class="sr-only">${bi("Next", "下一张")}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"></path></svg></button>
      <button class="lightbox__btn lightbox__btn--close" type="button" data-lightbox-close><span class="sr-only">${bi("Close", "关闭")}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg></button>
    </div>
    <p class="sr-only" role="status" data-status></p>
    <script src="/assets/js/nav.js?v=videos" defer></script>
    <script src="/assets/js/pages.js${o.current === "videos" ? "?v=video-cards" : ""}" defer></script>
    <script src="/assets/js/weather.js" defer></script>
${o.scripts || ""}    <script src="/assets/js/visits.js" defer></script>
  </body>
</html>
`;
}

function pageHead(o) {
  return `          <header class="page-head">
            <h1 class="section-title page-head__title" id="${o.id}">${bi(o.en, o.zh)}</h1>
            <p class="page-head__lead" data-l="en">${o.leadEn}</p>
            <p class="page-head__lead" data-l="zh" lang="zh-CN">${o.leadZh}</p>
          </header>`;
}

// A stretch of the afterglow trail behind the page heading, in the page's own colours, as the home
// page's sections have (the pictures are rendered by tools/ribbons.py in the site's source folder).
function headRibbon(name) {
  return `        <div class="backdrop backdrop--pagehead" aria-hidden="true"><img src="/assets/img/bg/ribbon-${name}.webp" srcset="/assets/img/bg/ribbon-${name}.webp 1x, /assets/img/bg/ribbon-${name}@2x.webp 2x" width="1100" height="360" alt="" decoding="async"></div>`;
}

function chips(o) {
  if (!o.items.length && !o.actions) return "";
  const buttons = o.items
    .map(([value, label, n]) => `<button class="chip" type="button" data-filter="${esc(value)}" aria-pressed="false">${label}${n === undefined ? "" : ` <span class="chip__n">${n}</span>`}</button>`)
    .join("\n              ");
  return `          <div class="page-tools">
            <div class="filterbar" role="group" aria-label="${esc(o.label)}" data-filterbar="${o.key}"${o.items.length ? "" : " hidden"}>
              <button class="chip" type="button" data-filter="" aria-pressed="true">${bi("All", "全部")} <span class="chip__n">${o.total}</span></button>
              ${buttons}
            </div>
            ${o.actions ? `<div class="page-tools__actions">${o.actions}</div>` : ""}
          </div>`;
}

/* Blog -------------------------------------------------------------------------------------------- */

function readPosts() {
  if (!fs.existsSync(BLOG)) return [];
  const posts = [];
  for (const entry of fs.readdirSync(BLOG, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const slug = entry.name;
    const dir = path.join(BLOG, slug);
    const file = path.join(dir, "index.md");
    if (!fs.existsSync(file)) continue;
    if (!SLUG.test(slug) || RESERVED.has(slug)) {
      console.warn(`skipped blog/${slug}: a post folder name may use only a-z, 0-9 and -`);
      continue;
    }
    const raw = fs.readFileSync(file);
    const { meta, body } = R.parseFrontMatter(raw.toString("utf8"));
    if (meta.draft === true) continue;
    const title = String(meta.title || "").trim();
    const date = parseDate(meta.date);
    if (!title || !date) {
      console.warn(`skipped blog/${slug}: it needs a title and a date (YYYY-MM-DD) at the top`);
      continue;
    }
    const out = R.render(body, { origin: ORIGIN });
    // Preserve links to the original sections after revising the article headings.
    if (slug === "2026-11-28") {
      const permalinks = new Map([
        ["01-激发方式与能量输入", "01能量输入如何激活"],
        ["02-储能中间体与余辉衰减", "02能量储存如何让光持续"],
        ["03-发光效率与发射波长", "03发光输出如何让光更有效"],
        ["04-生物识别与信号响应", "04生物响应如何让光携带信息"],
        ["05-面向生物成像的分子设计", "05从分子设计到生物医学应用"],
      ]);
      for (const heading of out.toc) {
        const id = permalinks.get(heading.id);
        if (!id || out.toc.some(item => item.id === id)) continue;
        out.html = out.html.replace(`id="${heading.id}"`, `id="${id}"`);
        heading.id = id;
      }
    }
    const local = out.images.filter(localPath);
    const cover = localPath(meta.cover) ? String(meta.cover) : "";
    posts.push({
      slug,
      dir,
      title,
      date,
      updated: parseDate(meta.updated),
      tags: R.normalizeTags(meta.tags),
      summary: String(meta.summary || "").trim() || R.summarize(out.text, 110),
      cover,
      thumb: cover || local[0] || "",
      pinned: meta.pinned === true,
      lang: meta.lang === "en" ? "en" : "zh-CN",
      minutes: R.readingMinutes(out.text),
      html: sizeImages(out.html, dir),
      toc: out.toc,
      version: gitBlobSha(raw),
    });
  }
  posts.sort((a, b) => b.date.time - a.date.time || (a.slug < b.slug ? 1 : -1));
  return posts;
}

function comments(slug) {
  return `      <section class="section guestbook comments" id="comments" aria-labelledby="comments-title" data-guestbook data-kind="comment" data-thread="/blog/${slug}/" data-api="${esc(API)}">
        <div class="backdrop backdrop--ribbon-guestbook" aria-hidden="true"><img src="/assets/img/bg/ribbon-guestbook.webp" srcset="/assets/img/bg/ribbon-guestbook.webp 1x, /assets/img/bg/ribbon-guestbook@2x.webp 2x" width="1000" height="300" alt="" loading="lazy" decoding="async"></div>
        <div class="wrap gb">
          <div class="gb__head">
            <h2 class="section-title" id="comments-title">${bi("Comments", "评论")}</h2>
            <p class="gb__lead" data-l="en">Questions and comments on this article are welcome. Comments are public.</p>
            <p class="gb__lead" data-l="zh" lang="zh-CN">欢迎就本文内容提出问题或分享见解。评论将公开显示。</p>
          </div>

          <figure class="gb__plot">
            <div class="gb-plot is-waiting" data-gb-plot aria-hidden="true">
              <span class="gb-plot__y">${bi("Glow", "亮度")}</span>
              <div class="gb-plot__box">
                <svg class="gb-plot__curve" viewBox="0 0 1000 1000" preserveAspectRatio="none" focusable="false">
                  <defs><linearGradient id="gb-lut" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1000" y2="0" data-gb-stops></linearGradient></defs>
                  <path class="gb-plot__fill" data-gb-fill d=""></path>
                  <path class="gb-plot__line" data-gb-line d=""></path>
                </svg>
                  <span class="gb-tick" data-s="60">${bi("1 min", "1 分钟")}</span>
                  <span class="gb-tick" data-s="3600">${bi("1 h", "1 小时")}</span>
                  <span class="gb-tick" data-s="86400">${bi("1 day", "1 天")}</span>
                  <span class="gb-tick" data-s="2629800">${bi("1 month", "1 个月")}</span>
                  <span class="gb-tick" data-s="31557600">${bi("1 year", "1 年")}</span>
                <div class="gb-plot__pts" data-gb-points></div>
                <div class="gb-tip" data-gb-tip hidden></div>
              </div>
            </div>
            <figcaption>${bi("Each point represents a comment. The horizontal axis shows the time since posting. Points fade over time and brighten with each like.", "每个光点代表一条评论，横轴表示评论发布至今的时长。光点随时间逐渐变暗，每次点赞都会提高亮度。")}</figcaption>
          </figure>

          <form class="gb-form" data-gb-form novalidate>
            <p class="gb-owner" data-gb-owner hidden>${bi("Signed in as the site owner.", "当前以站点所有者身份登录。")}</p>
            <div class="gb-replying" data-gb-replying hidden>
              <span>${bi("Replying to", "回复")} <b data-gb-reply-nick></b></span>
              <button class="gb-act" type="button" data-gb-cancel>${bi("Cancel", "取消")}</button>
            </div>
            <div class="gb-field">
              <label class="gb-label" for="gb-text">${bi("Comment", "评论")}</label>
              <div class="gb-text">
                <textarea class="gb-input" id="gb-text" name="comment" rows="4" required aria-describedby="gb-chars" data-ph-en="Enter your question or comment." data-ph-zh="请填写您的问题或评论。"></textarea>
                <span class="gb-meter" aria-hidden="true"><i></i></span>
              </div>
            </div>
            <div class="gb-meta">
              <div class="gb-field">
                <label class="gb-label" for="gb-nick">${bi("Name", "称呼")}</label>
                <input class="gb-input" id="gb-nick" name="nick" type="text" autocomplete="nickname" maxlength="40" required>
              </div>
              <div class="gb-field">
                <label class="gb-label" for="gb-mail">${bi("Email (optional)", "邮箱（选填）")}</label>
                <input class="gb-input" id="gb-mail" name="mail" type="email" autocomplete="email" maxlength="100" aria-describedby="gb-help">
              </div>
              <div class="gb-field gb-field--wide">
                <label class="gb-label" for="gb-link">${bi("Website (optional)", "个人主页（选填）")}</label>
                <input class="gb-input" id="gb-link" name="link" type="url" inputmode="url" autocomplete="url" maxlength="200" placeholder="https://">
              </div>
              <div class="gb-hp" aria-hidden="true">
                <label for="gb-company">Company</label>
                <input id="gb-company" name="company" type="text" tabindex="-1" autocomplete="off">
              </div>
            </div>
            <p class="gb-help" id="gb-help">${bi("Your email address is visible only to the site owner.", "仅站点所有者可查看您的邮箱地址。")}</p>
            <div class="gb-submit">
              <span class="gb-chars" id="gb-chars" data-gb-chars></span>
              <button class="gb-post" type="submit" data-gb-post>${bi("Post comment", "发布评论")}</button>
            </div>
            <p class="gb-status" data-gb-status role="status"></p>
          </form>

          <div class="gb__list">
            <p class="gb-total" data-gb-total></p>
            <ol class="gb-list" data-gb-list aria-labelledby="comments-title" tabindex="-1"></ol>
            <p class="gb-state" data-gb-state role="status"></p>
            <noscript><p class="gb-state">${bi("Enable JavaScript to read and post comments.", "请启用 JavaScript 以查看和发布评论。")}</p></noscript>
            <button class="chip gb-more" type="button" data-gb-more hidden>${bi("Show older comments", "查看更早的评论")}</button>
          </div>
        </div>
      </section>`;
}

function postPage(post, newer, older) {
  const url = `${ORIGIN}/blog/${post.slug}/`;
  const image = post.thumb ? `${url}${encodeURI(post.thumb)}` : "";
  const tags = post.tags.map(t => {
    const section = POST_SECTIONS.find(s => s.zh === t || s.legacyTag === t);
    const href = section ? `/${section.key}/` : `/blog/?tag=${encodeURIComponent(t)}`;
    return `<a class="post__tag" href="${href}">${section ? bi(section.en, section.zh) : esc(t)}</a>`;
  }).join("");
  const updated =
    post.updated && post.updated.iso !== post.date.iso ? `<span>${bi(`Updated ${dateEn(post.updated)}`, `更新于 ${dateZh(post.updated)}`)}</span>` : "";
  const toc =
    post.toc.length >= 3
      ? `          <nav class="toc" aria-labelledby="toc-title">
            <p class="toc__title" id="toc-title">${bi("Contents", "目录")}</p>
            <ol class="toc__list">
${post.toc.map((h) => `              <li class="toc__item toc__item--${h.level}"><a href="#${esc(h.id)}">${esc(h.text)}</a></li>`).join("\n")}
            </ol>
          </nav>\n`
      : "";
  const cover = post.cover
    ? `        <figure class="post__cover"><img src="${esc(post.cover)}" alt=""${dims(imageSize(path.join(post.dir, post.cover)))} decoding="async" fetchpriority="high"></figure>\n`
    : "";
  const navItem = (p, dir) =>
    p
      ? `<a class="post-nav__item post-nav__item--${dir}" href="/blog/${p.slug}/"><span class="post-nav__dir">${dir === "newer" ? bi("Newer", "上一篇") : bi("Older", "下一篇")}</span><span class="post-nav__title" lang="${p.lang}">${esc(p.title)}</span></a>`
      : `<span class="post-nav__item post-nav__item--none"></span>`;
  const ld = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    datePublished: post.date.iso,
    dateModified: (post.updated || post.date).iso,
    author: { "@type": "Person", name: AUTHOR, url: `${ORIGIN}/` },
    mainEntityOfPage: url,
    inLanguage: post.lang,
    keywords: post.tags.join(", "),
    description: post.summary,
  };
  if (image) ld.image = image;

  const main = `      <article class="post" data-post="${post.slug}">
        <div class="readbar" data-readbar aria-hidden="true"><i></i></div>
        <header class="post__head">
          <p class="post__crumbs"><a class="post__back" href="/blog/">${bi("Blog", "博客")}</a>${tags}</p>
          <h1 class="post__title" lang="${post.lang}">${esc(post.title)}</h1>
          <p class="post__meta">
            <time datetime="${post.date.iso}">${dateBi(post.date)}</time>
            ${updated}<span>${bi(`${post.minutes} min read`, `阅读约 ${post.minutes} 分钟`)}</span>
            <span data-views hidden></span>
          </p>
        </header>
${cover}        <div class="post__layout${toc ? " has-toc" : ""}">
${toc}          <div class="prose" lang="${post.lang}">
${post.html}          </div>
        </div>
        <footer class="post__foot">
          <div class="post__share">
            <button class="chip" type="button" data-copy-link><span class="chip__idle">${bi("Copy link", "复制链接")}</span><span class="chip__done">${bi("Link copied", "已复制链接")}</span></button>
            <button class="chip" type="button" data-share hidden>${bi("Share", "分享")}</button>
            <a class="chip" href="#comments">${bi("Comments", "评论")}</a>
          </div>
          <nav class="post-nav" aria-label="More posts">
            ${navItem(newer, "newer")}
            ${navItem(older, "older")}
          </nav>
        </footer>
      </article>

${comments(post.slug)}`;

  return page({
    titleEn: `${post.title} | ${AUTHOR}`,
    titleZh: `${post.title} | ${AUTHOR}`,
    ogTitle: post.title,
    description: post.summary,
    url,
    image,
    type: "article",
    current: "blog",
    bodyClass: "post-page",
    head:
      `    <meta property="article:published_time" content="${post.date.iso}">\n` +
      `    <meta name="content-version" content="${post.version}">\n` +
      `    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>\n`,
    main,
    scripts: `    <script src="/assets/js/guestbook.js" defer></script>\n`,
  });
}

function tagFilters(entries, label = esc, actions = "") {
  const counts = new Map();
  entries.forEach(({ tags }) => tags.forEach(t => counts.set(t, (counts.get(t) || 0) + 1)));
  const items = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
    .map(([t, n]) => [t, label(t), n]);
  return chips({ key: "tag", label: "Tags", total: entries.length, items, actions });
}

function cardTags(tags, label = esc, extraClass = "") {
  return tags.length ? `<span class="post-card__tags${extraClass}">${tags.map(t => `<span>${label(t)}</span>`).join("")}</span>` : "";
}

function blogPage(posts, section) {
  const order = posts.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

  const card = (p) => {
    const shot = p.thumb
      ? `<span class="post-card__shot"><img src="/blog/${p.slug}/${esc(p.thumb)}" alt=""${dims(imageSize(path.join(p.dir, p.thumb)))} loading="lazy" decoding="async"></span>`
      : "";
    const pin = p.pinned ? `<span class="post-card__pin">${bi("Pinned", "置顶")}</span>` : "";
    const tags = cardTags(p.tags);
    return `            <li class="post-card${p.thumb ? "" : " post-card--text"}" data-filter-values="${esc(JSON.stringify(p.tags))}">
              <a class="post-card__link" href="/blog/${p.slug}/">
                ${shot}<span class="post-card__body">
                  <span class="post-card__meta">${pin}<time datetime="${p.date.iso}">${dateBi(p.date)}</time><span>${bi(`${p.minutes} min read`, `${p.minutes} 分钟`)}</span></span>
                  <span class="post-card__title" lang="${p.lang}">${esc(p.title)}</span>
                  <span class="post-card__summary" lang="${p.lang}">${esc(p.summary)}</span>
                  ${tags}
                </span>
              </a>
            </li>`;
  };

  const body = posts.length
    ? `          <ol class="post-list" data-filter-list>
${order.map(card).join("\n")}
          </ol>
          <p class="page-none" data-filter-none hidden>${bi("No posts with this tag.", "该标签下暂无文章。")}</p>`
    : `          <div class="page-empty">
            <p class="page-empty__title">${section ? bi(section.emptyEn, section.emptyZh) : bi("No posts yet.", "暂无公开文章。")}</p>
            ${section ? "" : `<p>${bi("New articles will appear here.", "文章发布后将在此显示。")}</p>`}
          </div>`;

  const heading = section || { key: "blog", en: "Blog", zh: "博客", leadEn: "Research notes, essays on scientific practice and reflections on everyday life.", leadZh: "分享研究思路、实验体会与生活随笔。" };
  const filters = section ? "" : tagFilters(posts, esc, '<a class="chip" href="/blog/feed.xml">RSS</a>');
  const main = `      <section class="section page blogpage" aria-labelledby="page-title">
${headRibbon("blog")}
        <div class="wrap">
${pageHead({ id: "page-title", ...heading })}
${filters}
${body}
        </div>
      </section>`;

  return page({
    titleEn: `${heading.en} | ${AUTHOR}`,
    titleZh: `${heading.zh} | ${AUTHOR}`,
    ogTitle: `${AUTHOR} · ${heading.en}`,
    description: section ? section.leadEn : "Tianqi Zhao writes about afterglow materials, research and everyday life.",
    url: `${ORIGIN}/${heading.key}/`,
    current: heading.key,
    bodyClass: "list-page",
    head: `    <meta name="content-version" content="${crypto.createHash("sha1").update(posts.map((p) => `${p.slug}:${p.version}`).join(",")).digest("hex")}">\n`,
    main,
  });
}

function feed(posts) {
  const rfc822 = (d) => new Date(d.time).toUTCString().replace("GMT", "+0000");
  const items = posts
    .slice(0, 30)
    .map((p) => {
      const url = `${ORIGIN}/blog/${p.slug}/`;
      return `    <item>
      <title>${esc(p.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
      <description>${esc(p.summary)}</description>
${p.tags.map((t) => `      <category>${esc(t)}</category>`).join("\n")}
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${AUTHOR} · Blog</title>
    <link>${ORIGIN}/blog/</link>
    <description>${AUTHOR} 的研究札记与个人随笔。</description>
    <language>zh-CN</language>
    <atom:link href="${ORIGIN}/blog/feed.xml" rel="self" type="application/rss+xml"/>
    <lastBuildDate>${new Date().toUTCString().replace("GMT", "+0000")}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

/* News -------------------------------------------------------------------------------------------- */

const KINDS = {
  paper: ["Publication", "论文"],
  talk: ["Conference", "会议"],
  award: ["Award", "获奖"],
  other: ["Other", "其他"],
};

function readNews() {
  const { data, version } = readJson(path.join(NEWS, "news.json"), []);
  const items = (Array.isArray(data) ? data : [])
    .map((n) => ({ ...n, when: parseDate(n.date), kind: KINDS[n.kind] ? n.kind : "other" }))
    .filter((n) => n.when && (String(n.text || "").trim() || String(n.text_en || "").trim()));
  items.sort((a, b) => b.when.time - a.when.time || String(b.id).localeCompare(String(a.id)));
  return { items, version };
}

function newsPage(news) {
  const { items, version } = news;
  const used = Object.keys(KINDS).filter((k) => items.some((n) => n.kind === k));
  const kindItems = used.map((k) => [k, bi(KINDS[k][0], KINDS[k][1]), items.filter((n) => n.kind === k).length]);

  const one = (n) => {
    const zh = String(n.text || "").trim();
    const en = String(n.text_en || "").trim();
    const text =
      zh && en
        ? `<div class="news-item__text" data-l="zh" lang="zh-CN">${shortMd(zh)}</div><div class="news-item__text" data-l="en" lang="en">${shortMd(en)}</div>`
        : `<div class="news-item__text" lang="${zh ? "zh-CN" : "en"}">${shortMd(zh || en)}</div>`;
    const link = n.link && R.safeUrl(n.link) ? `<a class="news-item__link" href="${esc(n.link)}" target="_blank" rel="noopener">${bi("Read more", "查看详情")}<span aria-hidden="true"> ↗</span></a>` : "";
    const pic =
      n.image && localPath(n.image)
        ? `<figure class="news-item__pic"><img src="/news/${esc(n.image)}" alt=""${dims(imageSize(path.join(NEWS, n.image)))} loading="lazy" decoding="async" data-zoom></figure>`
        : "";
    const id = /^[A-Za-z0-9_-]{1,64}$/.test(String(n.id || "")) ? ` id="${n.id}"` : "";
    return `              <li class="news-item news-item--${n.kind}"${id} data-filter-values="${esc(JSON.stringify([n.kind]))}">
                <time class="news-item__date" datetime="${n.when.iso}">${bi(`${MONTHS[n.when.mo - 1]} ${n.when.d}`, `${n.when.mo} 月 ${n.when.d} 日`)}</time>
                <div class="news-item__body">
                  <span class="news-item__kind">${bi(KINDS[n.kind][0], KINDS[n.kind][1])}</span>
                  ${text}
                  ${link}${pic}
                </div>
              </li>`;
  };

  const years = [];
  items.forEach((n) => {
    const last = years[years.length - 1];
    if (last && last.y === n.when.y) last.items.push(n);
    else years.push({ y: n.when.y, items: [n] });
  });

  const body = items.length
    ? `          <div class="newsline" data-filter-list-group>
${years
  .map(
    (g) => `            <section class="newsline__year" data-filter-group>
              <h2 class="newsline__y">${g.y}</h2>
              <ol class="newsline__list" data-filter-list>
${g.items.map(one).join("\n")}
              </ol>
            </section>`
  )
  .join("\n")}
          </div>
          <p class="page-none" data-filter-none hidden>${bi("No news in this category.", "该类别下暂无新闻。")}</p>`
    : `          <div class="page-empty">
            <p class="page-empty__title">${bi("No news yet.", "暂无新闻。")}</p>
            <p>${bi("Updates on publications, conferences and awards will appear here.", "本栏目收录论文发表、学术会议与获奖信息。")}</p>
          </div>`;

  const main = `      <section class="section page newspage" aria-labelledby="page-title">
${headRibbon("news")}
        <div class="wrap">
${pageHead({ id: "page-title", en: "News", zh: "新闻", leadEn: "Publications, conference participation, awards and other updates.", leadZh: "论文发表、会议交流、获奖信息与个人近况。" })}
${chips({ key: "kind", label: "Kind", total: items.length, items: kindItems })}
${body}
        </div>
      </section>`;

  return page({
    titleEn: `News | ${AUTHOR}`,
    titleZh: `新闻 | ${AUTHOR}`,
    ogTitle: `${AUTHOR} · News`,
    description: "Publications, conferences, awards and other updates from Tianqi Zhao.",
    url: `${ORIGIN}/news/`,
    current: "news",
    bodyClass: "list-page",
    head: `    <meta name="content-version" content="${version}">\n`,
    main,
  });
}

/* Photos ------------------------------------------------------------------------------------------ */

function readPhotos() {
  const { data, version } = readJson(path.join(PHOTOS, "photos.json"), []);
  const items = (Array.isArray(data) ? data : [])
    .filter((p) => localPath(p.file) && fs.existsSync(path.join(PHOTOS, p.file)))
    .map((p) => {
      const full = imageSize(path.join(PHOTOS, p.file)) || { w: p.w, h: p.h };
      const thumbFile = localPath(p.thumb) && fs.existsSync(path.join(PHOTOS, p.thumb)) ? p.thumb : p.file;
      const thumb = imageSize(path.join(PHOTOS, thumbFile)) || full;
      return { ...p, when: parseDate(p.date), full, thumbFile, thumb, album: String(p.album || "").trim() };
    });
  items.sort((a, b) => (b.when ? b.when.time : 0) - (a.when ? a.when.time : 0) || String(b.id).localeCompare(String(a.id)));
  return { items, version };
}

function photosPage(photos) {
  const { items, version } = photos;
  const albums = new Map();
  items.forEach((p) => p.album && albums.set(p.album, (albums.get(p.album) || 0) + 1));
  const albumItems = [...albums.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN")).map(([a, n]) => [a, esc(a), n]);

  const caption = (p) => {
    const zh = String(p.caption || "").trim();
    const en = String(p.caption_en || "").trim();
    if (zh && en) return bi(esc(en), esc(zh));
    return esc(zh || en);
  };
  const tile = (p, i) => {
    const cap = caption(p);
    const place = String(p.place || "").trim();
    const meta = [place ? esc(place) : "", p.when ? dateBi(p.when) : ""].filter(Boolean).join(" · ");
    const label = String(p.caption || p.caption_en || p.place || "").trim();
    return `            <li class="photo" data-filter-values="${esc(JSON.stringify(p.album ? [p.album] : []))}">
              <a class="photo__link" href="/photos/${esc(p.file)}" data-photo="${i}">
                <img src="/photos/${esc(p.thumbFile)}" alt="${esc(label)}"${dims(p.thumb)} loading="lazy" decoding="async">
                ${cap || meta ? `<span class="photo__info">${cap ? `<span class="photo__cap">${cap}</span>` : ""}${meta ? `<span class="photo__meta">${meta}</span>` : ""}</span>` : ""}
              </a>
            </li>`;
  };
  const data = items.map((p) => ({
    src: `/photos/${p.file}`,
    w: p.full.w,
    h: p.full.h,
    zh: String(p.caption || p.caption_en || "").trim(),
    en: String(p.caption_en || p.caption || "").trim(),
    place: String(p.place || "").trim(),
    dateZh: p.when ? dateZh(p.when) : "",
    dateEn: p.when ? dateEn(p.when) : "",
  }));

  const body = items.length
    ? `          <ul class="photo-grid" data-filter-list data-photos>
${items.map(tile).join("\n")}
          </ul>
          <p class="page-none" data-filter-none hidden>${bi("No photos in this album.", "该相册暂无照片。")}</p>
          <script type="application/json" id="photo-data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`
    : `          <div class="page-empty">
            <p class="page-empty__title">${bi("No photos yet.", "暂无公开照片。")}</p>
            <p>${bi("Photographs from the laboratory and beyond will appear here.", "本栏目收录实验室日常与旅行照片。")}</p>
          </div>`;

  const main = `      <section class="section page photospage" aria-labelledby="page-title">
${headRibbon("photos")}
        <div class="wrap">
${pageHead({ id: "page-title", en: "Photos", zh: "照片", leadEn: "Photographs from the laboratory, academic meetings and travels.", leadZh: "记录实验室日常、学术会议与旅行见闻。" })}
${chips({ key: "album", label: "Albums", total: items.length, items: albumItems })}
${body}
        </div>
      </section>`;

  const cover = items[0] ? `${ORIGIN}/photos/${encodeURI(items[0].thumbFile)}` : "";
  return page({
    titleEn: `Photos | ${AUTHOR}`,
    titleZh: `照片 | ${AUTHOR}`,
    ogTitle: `${AUTHOR} · Photos`,
    description: "Photographs from Tianqi Zhao’s research, travels and daily life.",
    url: `${ORIGIN}/photos/`,
    image: cover,
    current: "photos",
    bodyClass: "list-page",
    head: `    <meta name="content-version" content="${version}">\n`,
    main,
  });
}

/* Publications ------------------------------------------------------------------------------------ */

// tools/build.py writes the list (from the BibTeX file) and the BibTeX data next to the page.
function publicationsPage() {
  const dir = path.join(SITE, "publications");
  const bib = fs.readFileSync(path.join(dir, "bibtex.json"), "utf8").trim();
  const orcid = '<a href="https://orcid.org/0000-0002-2230-7690">ORCID</a>';

  // Citation counts, fetched at deploy time by tools/citations.js: one under each paper that has been
  // cited, and the total in the lead. Without citations.json the page simply shows none.
  let cites = null;
  try {
    cites = JSON.parse(fs.readFileSync(path.join(dir, "citations.json"), "utf8"));
  } catch (error) {
    cites = null;
  }
  let total = 0;
  let counted = 0;
  let list = fs.readFileSync(path.join(dir, "papers.html"), "utf8");
  if (cites && cites.counts) {
    list = list.replace(/<li class="pub"[\s\S]*?<\/li>/g, (li) => {
      const m = li.match(/<h3 class="pub__title"><a href="https:\/\/doi\.org\/([^"]+)"/);
      const n = m ? cites.counts[m[1].toLowerCase()] : undefined;
      if (typeof n !== "number") return li;
      total += n;
      counted += 1;
      if (n < 1) return li;
      const badge = `<span class="pub__cited">${bi(`${n} ${n === 1 ? "citation" : "citations"}`, `被引 ${n} 次`)}</span>`;
      return li.replace(/(\n\s*)<\/div>(\s*)<\/li>$/, `$1  ${badge}$1</div>$2</li>`);
    });
  }
  // Name the services the numbers came from ("previous" means kept from an earlier day's run).
  const used = new Set(Object.values((cites && cites.sources) || {}));
  const via = ["OpenAlex", "Crossref"].filter((name) => used.has(name)).join(" / ") || "OpenAlex / Crossref";
  const citedEn = counted ? `. These articles have received ${total} ${total === 1 ? "citation" : "citations"} (${via}, updated ${cites.updated})` : "";
  const citedZh = counted ? `。累计被引 ${total} 次（${via}，${cites.updated} 更新）` : "";
  const main = `      <section class="section page pubspage pubs" aria-labelledby="page-title" data-pubs>
        <div class="backdrop backdrop--ribbon-pubs" aria-hidden="true"><img src="/assets/img/bg/ribbon-pubs.webp" srcset="/assets/img/bg/ribbon-pubs.webp 1x, /assets/img/bg/ribbon-pubs@2x.webp 2x" width="420" height="2300" alt="" loading="lazy" decoding="async"></div>
        <div class="wrap">
${pageHead({
  id: "page-title",
  en: "Publications",
  zh: "论文",
  leadEn: `Journal articles are listed in reverse chronological order${citedEn}. For my publication record, see ${orcid}.`,
  leadZh: `期刊论文按发表时间倒序排列${citedZh}。个人学术档案见 ${orcid}。`,
})}
${list.replace(/\s+$/, "")}
        </div>
      </section>
      <script type="application/json" id="bibtex">${bib.replace(/</g, "\\u003c")}</script>`;
  return page({
    titleEn: `Publications | ${AUTHOR}`,
    titleZh: `论文 | ${AUTHOR}`,
    ogTitle: `${AUTHOR} · Publications`,
    description: "Journal articles by Tianqi Zhao, with DOI links and BibTeX entries.",
    url: `${ORIGIN}/publications/`,
    current: "publications",
    bodyClass: "list-page",
    scripts: `    <script src="/assets/js/pubs.js" defer></script>\n`,
    main,
  });
}

/* Playground ------------------------------------------------------------------------------------- */

const playCard = (o) => `              <a class="play play--${o.key}" href="/playground/${o.key}/">
                <span class="play__shot"><img src="/assets/img/play/${o.key}.webp" width="1120" height="700" alt="" loading="lazy" decoding="async"></span>
                <div class="play__body">
                  <p class="play__kicker">${o.kicker}</p>
                  <h3 class="play__title">${bi(o.en, o.zh)}</h3>
                  <p class="play__text" data-l="en">${o.textEn}</p>
                  <p class="play__text" data-l="zh" lang="zh-CN">${o.textZh}</p>
                  <p class="play__cue">${bi("Open", "打开")}<span class="play__arrow" aria-hidden="true">→</span></p>
                </div>
              </a>`;

// The Playground page, in groups. Each card is a page of its own under site/playground/<key>/, with a
// picture in site/assets/img/play/<key>.webp (1120 × 700).
const GAME = bi("Game", "小游戏");
const PLAY_GROUPS = [
  {
    id: "lab",
    en: "Research demonstrations",
    zh: "科研演示",
    leadEn: "Explore persistent luminescence, time-gated imaging and luminescence thermometry through interactive models.",
    leadZh: "通过交互模型了解长余辉发光、时间门控成像和发光测温的基本原理。",
    cards: [
      {
        key: "lights-off",
        kicker: `Canvas · ${GAME}`,
        en: "Lights Off",
        zh: "关灯之后",
        textEn: "In this simulation, tissue autofluorescence fades after excitation stops. Identify the simulated tumor sites while the afterglow remains visible.",
        textZh: "停止激发后，模拟组织的自发荧光迅速衰减。根据仍可见的余辉信号，判断模拟肿瘤的位置。",
      },
      {
        key: "secret",
        kicker: bi("Canvas · Interactive", "Canvas · 互动"),
        en: "Afterglow secret",
        zh: "余辉密信",
        textEn: "Two simulated materials have different afterglow lifetimes. Switch off the light to reveal a hidden message, then share it via a link.",
        textZh: "利用两种模拟材料的余辉寿命差异隐藏信息。停止激发后，短寿命信号先衰减，隐藏的文字逐渐显现。可通过链接分享。",
      },
      {
        key: "glow-wall",
        kicker: bi("Canvas · Interactive", "Canvas · 互动"),
        en: "Glow wall",
        zh: "夜光涂鸦墙",
        textEn: "Draw with simulated ultraviolet light. Compare four materials with different emission colors and decay times, then use infrared stimulation to erase the image.",
        textZh: "用模拟紫外光绘图，比较四种材料的发光颜色和余辉衰减过程，并观察模拟红外刺激产生的擦除效果。",
      },
      {
        key: "thermometer",
        kicker: bi("Chart · Game", "图表 · 小游戏"),
        en: "Guess the temperature",
        zh: "猜温度",
        textEn: "Use the ratio of the peak heights of the broad band and the sharp line in a simulated Cr³⁺ spectrum to estimate temperature. Compare five estimates using a Boltzmann plot.",
        textZh: "根据模拟 Cr³⁺ 发射光谱中宽带发射与锐线发射的峰高比估算温度。完成五轮测温后，可查看玻尔兹曼图。",
      },
    ],
  },
  {
    id: "games",
    en: "Games",
    zh: "小游戏",
    leadEn: "Guide a paper boat across a mountain lake or explore classic games inspired by afterglow imaging.",
    leadZh: "在雪山下的湖面收集星光，或体验采用余辉成像色标的经典游戏。",
    cards: [
      {
        key: "starlake",
        kicker: `Canvas · ${GAME}`,
        en: "Starlake",
        zh: "雪夜拾光",
        textEn: "Steer a paper boat for 60 seconds and collect at least 20 gold stars. Each turquoise shield protects the boat from one collision with red ice.",
        textZh: "操控纸船，收集金星与青色护盾，避开红色冰晶。坚持 60 秒并接住至少 20 颗金星即可通关。",
      },
      {
        key: "snake",
        kicker: `Canvas · ${GAME}`,
        en: "Snake",
        zh: "贪吃蛇",
        textEn: "A fading trail reveals the path of the snake. Collect bonus orbs early to earn more points.",
        textZh: "蛇身的颜色沿移动方向变化，尾迹逐渐消退。越早收集奖励光球，得分越高。",
      },
      {
        key: "tetris",
        kicker: `Canvas · ${GAME}`,
        en: "Tetris",
        zh: "俄罗斯方块",
        textEn: "Falling blocks glow violet. Once they land, their colors shift from red to blue, revealing the order in which they settled.",
        textZh: "下落中的方块呈紫色，落定后由红色逐渐变为蓝色。通过颜色可以判断方块落定的先后顺序。",
      },
      {
        key: "2048",
        kicker: `HTML · ${GAME}`,
        en: "2048",
        zh: "2048",
        textEn: "Merge matching tiles to reach 2048. As the values increase, the colors progress from violet through blue, green and yellow to red.",
        textZh: "合并数值相同的方块，目标是得到 2048。随着数值增大，方块颜色从深紫色依次过渡到蓝、绿、黄和红色。",
      },
      {
        key: "minesweeper",
        kicker: `HTML · ${GAME}`,
        en: "Minesweeper",
        zh: "扫雷",
        textEn: "Choose one of three difficulty levels. The first move is always safe. Warmer colors indicate more neighboring mines.",
        textZh: "可选三种难度，首次点击始终安全。数字颜色越接近暖色，相邻格中的地雷越多。",
      },
      {
        key: "memory",
        kicker: `HTML · ${GAME}`,
        en: "Phosphor pairs",
        zh: "翻牌",
        textEn: "Flip two tiles. A match stays lit; a miss keeps glowing, then goes dark. Bigger boards, and the afterglow fades sooner.",
        textZh: "一次翻两张。配上了就一直亮着；没配上的会再亮一会儿，然后熄灭。板子越大，余辉越短。",
      },
      {
        key: "breakout",
        kicker: `Canvas · ${GAME}`,
        en: "Afterglow breakout",
        zh: "打砖块",
        textEn: "Clear the phosphor bricks. The ball leaves a cooling trail, and bricks higher up are worth more. The paddle follows the pointer, the arrows, or a finger.",
        textZh: "清掉一层层余辉砖。球走过的地方会留下冷却的光迹，越上面的砖分越高。挡板跟着指针、方向键或手指走。",
      },
      {
        key: "stack",
        kicker: `Canvas · ${GAME}`,
        en: "Light stack",
        zh: "叠塔",
        textEn: "A bar of light slides back and forth. Tap to drop it. Whatever hangs over is cut away, and a perfect drop keeps the full width.",
        textZh: "一根光条左右来回。点一下，它就落在塔上；探出去的部分会被切掉，落得正好就保持原来的宽度。",
      },
    ],
  },
  {
    id: "tools",
    en: "Tools",
    zh: "实用工具",
    leadEn: "Fit luminescence decay curves or format references from DOIs in your browser.",
    leadZh: "在浏览器中拟合余辉衰减曲线，或根据 DOI 生成参考文献。",
    cards: [
      {
        key: "decay-fit",
        kicker: bi("Tool", "工具"),
        en: "Afterglow decay fitting",
        zh: "余辉寿命拟合",
        textEn: "Fit a decay curve with one, two or three exponential components. Review lifetimes, standard errors, the intensity-weighted mean lifetime and residuals. Data are processed locally.",
        textZh: "选择单指数、双指数或三指数模型拟合衰减曲线，查看各组分的寿命及其标准误、强度加权平均寿命和残差图。数据仅在本地浏览器中处理。",
      },
      {
        key: "cite",
        kicker: bi("Tool", "工具"),
        en: "DOI to reference",
        zh: "DOI 转参考文献",
        textEn: "Retrieve publication metadata from Crossref using DOIs. Format references in GB/T 7714, APA or ACS style, or export BibTeX or RIS records.",
        textZh: "根据 DOI 从 Crossref 获取文献信息，生成 GB/T 7714、APA 或 ACS 格式的参考文献，或导出 BibTeX、RIS 记录。",
      },
    ],
  },
  {
    id: "art",
    en: "Simulations and animations",
    zh: "模拟与动画",
    leadEn: "Explore cellular automata and interactive animations.",
    leadZh: "通过交互式模拟和动画观察图案演化、物体运动与光影变化。",
    cards: [
      {
        key: "songyin",
        kicker: "3D · WebGL",
        en: "Songyin Temple",
        zh: "松隐寺",
        textEn: "Explore the courtyard in winter snow, under cherry blossoms or among red maples. Ring the bell and watch birds take flight from the cedars.",
        textZh: "环视山间寺院，切换冬雪、春樱与秋枫。敲响铜钟，雪松林中的鸟群由近及远依次飞起。",
      },
      {
        key: "life",
        kicker: bi("Canvas · Simulation", "Canvas · 模拟"),
        en: "Game of Life",
        zh: "生命游戏",
        textEn: "Explore Conway's Game of Life. Fading cells trace the paths of gliders and spaceships. Draw a pattern or choose a preset.",
        textZh: "在康威生命游戏中，消亡的细胞会留下逐渐衰减的光迹，便于观察滑翔机等图案的移动路径。可自行绘制或选择预设图案。",
      },
      {
        key: "pelican-coast",
        kicker: "3D · WebGL",
        en: "Pelican Ride · Along the Coast",
        zh: "鹈鹕骑车 · 海岸漫游",
        textEn: "Follow a pelican past sailboats and a lighthouse. Adjust the pace, look around or switch to dusk. Ring the bell for a wave.",
        textZh: "跟随鹈鹕沿海岸骑行，途经帆船与灯塔。可调节车速、环视沿途景色或切换至黄昏。按响车铃，鹈鹕会挥翅致意。",
      },
      {
        key: "pelican",
        kicker: "3D · WebGL",
        en: "Pelican on a bicycle",
        zh: "鹈鹕骑车",
        textEn: "Explore a 3D animation of a pelican cycling along a country road. Change the viewing angle, ring the bell or switch to dusk.",
        textZh: "三维动画展示鹈鹕沿乡间小路骑行的场景。可调整视角和速度、按响车铃或切换至黄昏场景。",
      },
      {
        key: "eiffel",
        kicker: bi("Canvas · Animation", "Canvas · 动画"),
        en: "The Eiffel Tower at night",
        zh: "埃菲尔铁塔之夜",
        textEn: "Watch the Eiffel Tower take shape, then observe the nighttime lighting and its reflection in the Seine.",
        textZh: "观看埃菲尔铁塔逐层建成的动画，欣赏夜间灯光及其在塞纳河中的倒影。",
      },
    ],
  },
];

function playgroundPage() {
  const groups = PLAY_GROUPS.map(
    (g) => `          <section class="playgroup" aria-labelledby="pg-${g.id}">
            <div class="playgroup__head">
              <h2 class="playgroup__title" id="pg-${g.id}">${bi(g.en, g.zh)}</h2>
              <p class="playgroup__lead" data-l="en">${g.leadEn}</p>
              <p class="playgroup__lead" data-l="zh" lang="zh-CN">${g.leadZh}</p>
            </div>
            <div class="plays">
${g.cards.map(playCard).join("\n")}
            </div>
          </section>`
  ).join("\n");
  const main = `      <section class="section page playpage" aria-labelledby="page-title">
${headRibbon("play")}
        <div class="wrap">
${pageHead({
  id: "page-title",
  en: "Playground",
  zh: "趣味",
  leadEn: "Explore interactive research demonstrations, games, data analysis tools and animations in your browser.",
  leadZh: "这里收录了我制作的科研演示、小游戏、实用工具和交互动画，均可直接在浏览器中体验。",
})}
${groups}
        </div>
      </section>`;
  return page({
    titleEn: `Playground | ${AUTHOR}`,
    titleZh: `趣味 | ${AUTHOR}`,
    ogTitle: `${AUTHOR} · Playground`,
    description: "Interactive models of afterglow imaging and thermometry, decay fitting, reference formatting, games and animations by Tianqi Zhao.",
    url: `${ORIGIN}/playground/`,
    image: `${ORIGIN}/assets/img/play/lights-off.webp`,
    current: "playground",
    bodyClass: "list-page",
    main,
  });
}

/* Videos ------------------------------------------------------------------------------------------ */

const videoHeading = {
  id: "page-title", en: "Videos", zh: "视频",
  leadEn: "Short videos on luminescent materials, afterglow imaging and the experiments behind them.",
  leadZh: "用短片介绍发光材料、余辉成像及相关实验。",
};

function videoEntries(data) {
  return data.flatMap((v, i) => {
    const uploaded = /^media\/[a-z0-9-]+\.(mp4|webm)$/i.test(v.file || "");
    if (!uploaded && !/^https:\/\//i.test(v.url || "")) return [];
    const source = uploaded ? "/videos/" + v.file : v.url;
    const poster = /^media\/[a-z0-9-]+\.(jpe?g|png|webp)$/i.test(v.poster || "") ? "/videos/" + v.poster : "";
    const id = SLUG.test(v.id || "") ? v.id : `item-${i}`;
    return [{ ...v, id, source, poster, date: parseDate(v.date), tags: R.videoTags(v) }];
  });
}

function videoTagLabel(tag) {
  const names = Object.values(R.videoCategories).find(([, zh]) => zh === tag);
  return names ? bi(...names) : esc(tag);
}

function videoCard(v) {
  const text = (zh, en) => en ? bi(esc(en), esc(zh || en)) : esc(zh || "");
  const title = text(v.title, v.title_en);
  const summary = s => String(s || "").trim().split(/\n\s*\n/)[0];
  const pin = v.pinned ? `<span class="post-card__pin">${bi("Pinned", "置顶")}</span>` : "";
  const date = v.date ? `<time datetime="${v.date.iso}">${dateBi(v.date)}</time>` : "";
  const seconds = Math.round(v.duration);
  const duration = seconds > 0 ? `${Math.floor(seconds / 60)}:${pad(seconds % 60)}` : "";
  const shot = v.poster
    ? `<img src="${esc(v.poster)}" alt="" loading="lazy" decoding="async">`
    : `<video data-preview muted playsinline preload="metadata" tabindex="-1" src="${esc(v.source)}"></video>`;
  const hasText = v.description || v.description_en;
  return `            <li id="video-${v.id}" class="post-card video-entry" data-filter-values="${esc(JSON.stringify(v.tags))}">
              <a class="post-card__link" href="${esc(v.source)}" aria-haspopup="dialog" aria-labelledby="title-${v.id}" data-watch>
                <span class="post-card__shot" aria-hidden="true">
                  ${shot}
                  <span class="video-play"><svg viewBox="0 0 24 24"><path d="M7 4.5 20 12 7 19.5Z"/></svg></span>
                </span>
                <span class="post-card__body">
                  <span class="post-card__meta">${pin}${date}<span data-duration>${duration}</span></span>
                  <span class="post-card__title" id="title-${v.id}">${title}</span>
                  ${hasText ? `<span class="post-card__summary">${text(summary(v.description), summary(v.description_en))}</span>` : ""}
                  ${cardTags(v.tags, videoTagLabel)}
                </span>
              </a>
              <dialog class="watch" aria-labelledby="watch-${v.id}">
                <div class="watch__head">
                  <h2 id="watch-${v.id}">${title}</h2>
                  <button type="button" data-dismiss autofocus><span class="sr-only">${bi("Close", "关闭")}</span><span aria-hidden="true">×</span></button>
                </div>
                <video controls playsinline preload="none" aria-labelledby="watch-${v.id}"${v.poster ? ` poster="${esc(v.poster)}"` : ""}></video>
                <a href="${esc(v.source)}" data-open-source hidden>${bi("Open the original video", "打开原视频")}</a>
                ${hasText ? `<p>${text(v.description, v.description_en)}</p>` : ""}
              </dialog>
            </li>`;
}

function videosPage(videos, entries) {
  const aliases = Object.fromEntries(Object.entries(R.videoCategories).map(([key, names]) => [key, names[1]]));
  const filters = tagFilters(entries, videoTagLabel, '<a class="chip" href="/videos/feed.xml">RSS</a>');
  const order = entries.slice().sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const main = `      <section class="section page blogpage" aria-labelledby="page-title">
${headRibbon("blog")}
        <div class="wrap" data-category-tags="${esc(JSON.stringify(aliases))}">
${pageHead(videoHeading)}
${filters}
${entries.length ? `          <ol class="post-list" data-filter-list>
${order.map(videoCard).join("\n")}
          </ol>
          <p class="page-none" data-filter-none hidden>${bi("No videos with this tag.", "该标签下暂无视频。")}</p>` : `          <div class="page-empty">${bi("No videos published yet.", "暂无公开视频。")}</div>`}
        </div>
      </section>`;
  return page({
    titleEn: `Videos | ${AUTHOR}`, titleZh: `视频 | ${AUTHOR}`, description: videoHeading.leadEn,
    url: `${ORIGIN}/videos/`, current: "videos", bodyClass: "list-page", main,
    head: `    <meta name="content-version" content="${videos.version}">\n`,
  });
}

function videoFeed(entries) {
  const url = `${ORIGIN}/videos/`;
  const items = entries.map(v => {
    const link = `${url}#video-${v.id}`;
    const file = v.source.startsWith("/videos/") ? path.join(SITE, v.source) : "";
    const length = file && fs.statSync(file, { throwIfNoEntry: false })?.size;
    const media = length ? `<enclosure url="${ORIGIN}${v.source}" length="${length}" type="video/${path.extname(file).slice(1).toLowerCase()}"/>` : "";
    return `    <item>
      <title>${esc(v.title)}</title>
      <link>${link}</link>
      <guid>${link}</guid>
      ${v.date ? `<pubDate>${new Date(v.date.time).toUTCString()}</pubDate>` : ""}
      <description>${esc(v.description || "")}</description>
      ${v.tags.map(t => `<category>${esc(t)}</category>`).join("")}
      ${media}
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${AUTHOR} · Videos</title>
    <link>${url}</link>
    <description>${videoHeading.leadZh}</description>
    <language>zh-CN</language>
    <atom:link href="${url}feed.xml" rel="self" type="application/rss+xml"/>
${items.join("\n")}
  </channel>
</rss>
`;
}

/* Sitemap ----------------------------------------------------------------------------------------- */

function updateSitemap(posts, news, photos) {
  const file = path.join(SITE, "sitemap.xml");
  if (!fs.existsSync(file)) return;
  let xml = fs
    .readFileSync(file, "utf8")
    .replace(/\s*<url><loc>https:\/\/tqzhaone\.github\.io\/(?:blog|news|photos|talks|reading|videos)\/[^<]*<\/loc>(?:<lastmod>[^<]*<\/lastmod>)?<\/url>/g, "");
  const iso = (t) => new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const latest = (list, f) => list.reduce((m, x) => Math.max(m, f(x)), 0);
  const entry = (loc, t) => `  <url><loc>${ORIGIN}${loc}</loc>${t ? `<lastmod>${iso(t)}</lastmod>` : ""}</url>`;
  const lines = [
    entry("/videos/"),
    entry("/news/", latest(news.items, (n) => n.when.time)),
    entry("/blog/", latest(posts, (p) => (p.updated || p.date).time)),
    ...POST_SECTIONS.map(s => entry(`/${s.key}/`, latest(posts.filter(p => p.tags.some(t => t === s.zh || t === s.legacyTag)), p => (p.updated || p.date).time))),
    entry("/photos/", latest(photos.items, (p) => (p.when ? p.when.time : 0))),
  ];
  posts.forEach((p) => lines.push(entry(`/blog/${p.slug}/`, (p.updated || p.date).time)));
  xml = xml.replace(/\s*<\/urlset>/, `\n${lines.join("\n")}\n</urlset>`);
  fs.writeFileSync(file, xml);
}

/* Build ------------------------------------------------------------------------------------------- */

function build() {
  [BLOG, NEWS, PHOTOS].forEach((dir) => fs.mkdirSync(dir, { recursive: true }));

  const posts = readPosts();
  posts.forEach((post, i) => fs.writeFileSync(path.join(post.dir, "index.html"), postPage(post, posts[i - 1], posts[i + 1])));
  fs.writeFileSync(path.join(BLOG, "index.html"), blogPage(posts));
  for (const section of POST_SECTIONS) {
    const dir = path.join(SITE, section.key);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), blogPage(posts.filter(p => p.tags.some(t => t === section.zh || t === section.legacyTag)), section));
  }
  fs.writeFileSync(
    path.join(BLOG, "posts.json"),
    JSON.stringify(
      posts.map((p) => ({ slug: p.slug, title: p.title, date: p.date.iso, tags: p.tags, minutes: p.minutes, pinned: p.pinned || undefined, version: p.version })),
      null,
      1
    )
  );
  fs.writeFileSync(path.join(BLOG, "feed.xml"), feed(posts));

  const news = readNews();
  fs.writeFileSync(path.join(NEWS, "index.html"), newsPage(news));

  const photos = readPhotos();
  fs.writeFileSync(path.join(PHOTOS, "index.html"), photosPage(photos));
  const videos = path.join(SITE, "videos");
  fs.mkdirSync(videos, { recursive: true });
  const manifest = readJson(path.join(videos, "videos.json"), []);
  const entries = videoEntries(manifest.data);
  fs.writeFileSync(path.join(videos, "index.html"), videosPage(manifest, entries));
  fs.writeFileSync(path.join(videos, "feed.xml"), videoFeed(entries));

  fs.writeFileSync(path.join(SITE, "publications", "index.html"), publicationsPage());
  fs.writeFileSync(path.join(SITE, "playground", "index.html"), playgroundPage());

  updateSitemap(posts, news, photos);
  console.log(`built: ${posts.length} blog post(s), ${news.items.length} news item(s), ${photos.items.length} photo(s)`);
}

build();
