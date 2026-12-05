/*
 * Publications as data.
 *
 * site/publications/papers.json is the list ece edits. This module writes the two files the
 * rest of the build already reads: papers.html (the list on the page, and the DOI list
 * tools/citations.js uses) and bibtex.json (the Copy BibTeX buttons).
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ESC[c]);

function paperItem(paper) {
  const badges = [];
  if (paper.first) badges.push(`<span class="badge badge--first"><span data-l="en">First author</span><span data-l="zh" lang="zh-CN">第一作者</span></span>`);
  if (paper.review) badges.push(`<span class="badge"><span data-l="en">Review</span><span data-l="zh" lang="zh-CN">综述</span></span>`);
  const authors = paper.authors.map((author) => `<span class="au${author.me ? " me" : ""}">${esc(author.name)}</span>`).join(", ");
  return `            <li class="pub" data-first="${paper.first ? "true" : "false"}">
              <p class="pub__venue"><abbr title="${esc(paper.venue)}">${esc(paper.venueShort)}</abbr>${badges.join("")}</p>
              <h3 class="pub__title"><a href="https://doi.org/${esc(paper.doi)}">${paper.titleHtml}</a></h3>
              <p class="pub__authors">${authors}</p>
              <p class="pub__cite"><i>${esc(paper.venue)}</i> ${esc(paper.cite)} (${Number(paper.year)})</p>
              <div class="pub__actions">
                <a class="chip" href="https://doi.org/${esc(paper.doi)}">DOI</a>
                <button class="chip" type="button" data-bib="${esc(paper.id)}"><span class="chip__idle"><span data-l="en">Copy BibTeX</span><span data-l="zh" lang="zh-CN">复制 BibTeX</span></span><span class="chip__done"><span data-l="en">Copied</span><span data-l="zh" lang="zh-CN">已复制</span></span></button>
              </div>
            </li>`;
}

function renderHtml(papers) {
  const first = papers.filter((paper) => paper.first).length;
  const head = `          <div class="pubs__tools">
            <div class="filter" role="group" aria-label="Filter / 筛选">
              <button type="button" data-filter="all" aria-pressed="true"><span data-l="en">All</span><span data-l="zh" lang="zh-CN">全部</span> <span class="filter__n">${papers.length}</span></button>
              <button type="button" data-filter="first" aria-pressed="false"><span data-l="en">First author</span><span data-l="zh" lang="zh-CN">第一作者</span> <span class="filter__n">${first}</span></button>
            </div>
          </div>`;
  const years = [];
  papers.forEach((paper) => {
    let group = years.find((item) => item.year === Number(paper.year));
    if (!group) {
      group = { year: Number(paper.year), items: [] };
      years.push(group);
    }
    group.items.push(paper);
  });
  const blocks = years.map((group, index) => `        <div class="year" style="--age: ${index}">
          <h2 class="year__label">${group.year}</h2>
          <ol class="year__list">
${group.items.map(paperItem).join("\n")}
          </ol>
        </div>`);
  return `${head}\n${blocks.join("\n")}\n`;
}

function renderBibtex(papers) {
  const data = {};
  papers.forEach((paper) => {
    data[paper.id] = paper.bibtex;
  });
  return `${JSON.stringify(data, null, 1)}\n`;
}

function load(site) {
  const file = path.join(site, "publications", "papers.json");
  const papers = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(papers)) throw new Error("papers.json must be an array");
  return papers;
}

function writeDerived(site, papers) {
  const dir = path.join(site, "publications");
  const html = renderHtml(papers);
  const bib = renderBibtex(papers);
  const htmlFile = path.join(dir, "papers.html");
  const bibFile = path.join(dir, "bibtex.json");
  if (!fs.existsSync(htmlFile) || fs.readFileSync(htmlFile, "utf8") !== html) fs.writeFileSync(htmlFile, html);
  if (!fs.existsSync(bibFile) || fs.readFileSync(bibFile, "utf8") !== bib) fs.writeFileSync(bibFile, bib);
}

function sync(site) {
  const file = path.join(site, "publications", "papers.json");
  if (!fs.existsSync(file)) return false;
  writeDerived(site, load(site));
  return true;
}

// Keep a title's subscripts and the unbreakable names already used on the page. Anything else is text.
function titleHtml(value) {
  const parts = String(value || "").split(/(<\/?[^>]+>)/);
  return parts
    .map((part) => {
      if (!part.startsWith("<")) return esc(part);
      const tag = part.toLowerCase().replace(/\s+/g, " ").trim();
      if (tag === "<sub>" || tag === "</sub>" || tag === "</span>") return tag;
      if (tag === '<span class="nb">') return '<span class="nb">';
      throw new Error("题名里只能用 <sub> 和 <span class=\"nb\">");
    })
    .join("");
}

module.exports = { renderHtml, renderBibtex, load, writeDerived, sync, titleHtml, esc };
