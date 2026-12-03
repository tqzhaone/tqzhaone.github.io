(function () {
  "use strict";
  if (!window.BlogRender) {
    document.body.textContent = "页面没有加载完整。";
    return;
  }
  const MD = window.BlogRender;
  const $ = (id) => document.getElementById(id);
  const KIND = { paper: "论文", talk: "会议", award: "获奖", other: "其他" };
  const pad = (n) => String(n).padStart(2, "0");
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const uid = (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const clip = (text, n) => {
    const s = String(text || "").replace(/\s+/g, " ").trim();
    return s.length > n ? `${s.slice(0, n)}…` : s;
  };

  const pictures = (() => {
    let opened = null;
    const open = () =>
      opened ||
      (opened = new Promise((resolve, reject) => {
        const request = indexedDB.open("sitedesk", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("images");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }));
    const run = async (mode, work) => {
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction("images", mode);
        const result = work(tx.objectStore("images"));
        tx.oncomplete = () => resolve(result && "result" in result ? result.result : undefined);
        tx.onerror = () => reject(tx.error);
      });
    };
    return {
      put: (key, value) => run("readwrite", (store) => store.put(value, key)).catch(() => {}),
      del: (key) => run("readwrite", (store) => store.delete(key)).catch(() => {}),
      async list(prefix) {
        try {
          const db = await open();
          return await new Promise((resolve) => {
            const out = [];
            const request = db.transaction("images").objectStore("images").openCursor();
            request.onsuccess = () => {
              const cursor = request.result;
              if (!cursor) return resolve(out);
              if (String(cursor.key).startsWith(prefix)) out.push([String(cursor.key), cursor.value]);
              cursor.continue();
            };
            request.onerror = () => resolve(out);
          });
        } catch (error) {
          return [];
        }
      },
      async clear(prefix) {
        for (const [key] of await this.list(prefix)) await this.del(key);
      },
    };
  })();

  const drafts = {
    key: (k) => `sitedesk-draft:${k}`,
    get(k) {
      try {
        return JSON.parse(localStorage.getItem(this.key(k)) || "null");
      } catch (error) {
        return null;
      }
    },
    set(k, value) {
      try {
        localStorage.setItem(this.key(k), JSON.stringify(value));
        return true;
      } catch (error) {
        return false;
      }
    },
    drop(k) {
      localStorage.removeItem(this.key(k));
      pictures.clear(`${k}/`);
    },
    all() {
      const out = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith("sitedesk-draft:")) {
            const value = this.get(key.slice(15));
            if (value) out.push({ k: key.slice(15), value });
          }
        }
      } catch (error) {
        /* storage unavailable */
      }
      return out.sort((a, b) => (b.value.saved || 0) - (a.value.saved || 0));
    },
  };

  async function api(path, opts) {
    const options = opts || {};
    const headers = { "X-Site-Desk": "1" };
    let body = options.body;
    if (body && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    let response;
    try {
      response = await fetch(path, { method: options.method || "GET", headers, body });
    } catch (error) {
      throw new Error("连不上这台电脑上的管理程序。");
    }
    let data = {};
    try {
      data = await response.json();
    } catch (error) {
      data = {};
    }
    if (!response.ok) throw new Error(data.error || "没有完成，请再试一次。");
    return data;
  }

  function say(node, text, kind) {
    node.textContent = text || "";
    node.classList.toggle("ok", kind === "ok");
    node.classList.toggle("bad", kind === "bad");
  }
  let toastTimer = 0;
  function toast(text) {
    const node = $("toast");
    node.hidden = false;
    node.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      node.hidden = true;
    }, 5200);
  }
  function ask(text, detail, okLabel) {
    $("ask-text").textContent = text;
    $("ask-detail").textContent = detail || "";
    $("ask-ok").textContent = okLabel || "确定";
    const dialog = $("ask");
    dialog.returnValue = "cancel";
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok"), { once: true });
    });
  }
  function busy(nodes, on) {
    nodes.forEach((node) => {
      if (node) node.disabled = on;
    });
  }
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key, value]) => {
      if (value === undefined || value === null || value === false) return;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else node.setAttribute(key, value === true ? "" : value);
    });
    (children || []).forEach((child) => child && node.append(child));
    return node;
  }
  async function openOut(url) {
    try {
      const data = await api("/api/open", { method: "POST", body: { url } });
      if (!data.ok) toast((data.error || "没能打开浏览器。") + " " + url);
    } catch (error) {
      toast(error.message);
    }
  }
  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-open]");
    if (!link) return;
    event.preventDefault();
    openOut(link.dataset.open || link.href);
  });

  function show(name) {
    for (const id of ["blog", "editor", "news", "photos", "videos"]) $(`view-${id}`).hidden = id !== name;
    document.querySelectorAll("[data-nav]").forEach((link) => {
      const on = link.dataset.nav === (name === "editor" ? "blog" : name);
      link.setAttribute("aria-current", on ? "page" : "false");
    });
  }

  const canvasBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  async function decodeImage(file) {
    if ("createImageBitmap" in window) {
      try {
        return await createImageBitmap(file, { imageOrientation: "from-image" });
      } catch (error) {
        /* fall through */
      }
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch (error) {
      URL.revokeObjectURL(url);
      throw new Error("这张图片打不开，换一张试试");
    }
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return img;
  }
  async function shrink(file, max, quality) {
    if (!/^image\//.test(file.type)) throw new Error("只能上传图片");
    if (file.type === "image/gif" || file.type === "image/svg+xml") {
      const img = await decodeImage(file);
      const ext = file.type === "image/gif" ? "gif" : "svg";
      return { blob: file, ext, w: img.naturalWidth || img.width, h: img.naturalHeight || img.height };
    }
    const source = await decodeImage(file);
    const w0 = source.naturalWidth || source.width;
    const h0 = source.naturalHeight || source.height;
    const scale = Math.min(1, max / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, w, h);
    if (source.close) source.close();
    let blob = await canvasBlob(canvas, "image/webp", quality);
    let ext = "webp";
    if (!blob || blob.type !== "image/webp") {
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      blob = await canvasBlob(canvas, "image/jpeg", quality);
      ext = "jpg";
    }
    if (!blob) throw new Error("图片处理失败，换一张试试");
    return { blob, ext, w, h };
  }
  async function takenOn(file) {
    try {
      if (file.type === "image/jpeg") {
        const view = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
        if (view.getUint16(0) === 0xffd8) {
          let off = 2;
          while (off + 10 < view.byteLength) {
            const marker = view.getUint16(off);
            const len = view.getUint16(off + 2);
            if (marker === 0xffe1 && view.getUint32(off + 4) === 0x45786966) {
              const tiff = off + 10;
              const little = view.getUint16(tiff) === 0x4949;
              const u16 = (o) => view.getUint16(o, little);
              const u32 = (o) => view.getUint32(o, little);
              const ascii = (o) => {
                let s = "";
                for (let k = 0; k < 19; k++) s += String.fromCharCode(view.getUint8(o + k));
                return s;
              };
              let found = "";
              let exif = 0;
              const ifd0 = tiff + u32(tiff + 4);
              for (let k = 0, n = u16(ifd0); k < n; k++) {
                const entry = ifd0 + 2 + k * 12;
                if (u16(entry) === 0x8769) exif = u32(entry + 8);
                if (u16(entry) === 0x0132) found = ascii(tiff + u32(entry + 8));
              }
              if (exif) {
                const ifd = tiff + exif;
                for (let k = 0, n = u16(ifd); k < n; k++) {
                  const entry = ifd + 2 + k * 12;
                  if (u16(entry) === 0x9003) found = ascii(tiff + u32(entry + 8));
                }
              }
              const match = /^(\d{4}):(\d{2}):(\d{2})/.exec(found);
              if (match && match[1] !== "0000") return `${match[1]}-${match[2]}-${match[3]}`;
              break;
            }
            if ((marker & 0xff00) !== 0xff00) break;
            off += 2 + len;
          }
        }
      }
    } catch (error) {
      /* no readable date */
    }
    const d = new Date(file.lastModified || Date.now());
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  const blobToBase64 = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

  function showGate(data) {
    document.body.dataset.in = "0";
    $("gate").hidden = false;
    $("shell").hidden = true;
    say($("login-status"), (data && data.error) || "", data && data.error ? "bad" : "");
    $("retry").hidden = !(data && data.saved);
  }
  function enter(data) {
    document.body.dataset.in = "1";
    $("gate").hidden = true;
    $("shell").hidden = false;
    $("who").textContent = (data && (data.name || data.login)) || "";
    if (!location.hash) location.hash = "#blog";
    route();
  }

  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const token = $("token").value.trim();
    say($("login-status"), "正在连接 GitHub……");
    try {
      const data = await api("/api/session", { method: "POST", body: { token, remember: $("remember").checked } });
      $("token").value = "";
      enter(data);
    } catch (error) {
      say($("login-status"), error.message, "bad");
    }
  });
  $("retry").addEventListener("click", async () => {
    say($("login-status"), "正在连接 GitHub……");
    try {
      enter(await api("/api/session", { method: "POST", body: { retry: true } }));
    } catch (error) {
      say($("login-status"), error.message, "bad");
    }
  });
  $("logout").addEventListener("click", async () => {
    if (!(await ask("在这台电脑上退出？", "退出后要重新粘贴密钥才能修改网站。本机草稿会保留。", "退出"))) return;
    await api("/api/session", { method: "DELETE" });
    showGate({});
  });

  async function openBlog() {
    show("blog");
    renderDrafts();
    say($("blog-status"), "正在读取文章……");
    $("post-list").replaceChildren();
    try {
      const data = await api("/api/posts");
      const items = data.items || [];
      if (!items.length) say($("blog-status"), "还没有文章。");
      else say($("blog-status"), "");
      for (const post of items) {
        const del = el("button", { class: "btn quiet", type: "button", text: "删除" });
        del.addEventListener("click", () => removePost(post));
        const meta = [post.date, post.draft ? "草稿" : "", (post.tags || []).join(" · ")].filter(Boolean).join("  ");
        $("post-list").append(
          el("li", {}, [
            el("div", { class: "row__main" }, [
              el("a", { class: "row__title", href: `#blog/edit/${encodeURIComponent(post.slug)}`, text: post.title || post.slug }),
              el("span", { class: "row__meta", text: meta }),
              post.summary ? el("span", { class: "row__text", text: clip(post.summary, 120) }) : null,
            ]),
            el("div", { class: "row__actions" }, [del]),
          ])
        );
      }
    } catch (error) {
      say($("blog-status"), error.message, "bad");
    }
  }
  function renderDrafts() {
    const box = $("drafts");
    box.replaceChildren();
    const all = drafts.all();
    if (!all.length) return;
    box.className = "drafts";
    box.append(el("p", { class: "muted", text: "这台电脑上还没发出去的草稿" }));
    for (const draft of all) {
      const href = draft.k === "new" ? "#blog/new" : `#blog/edit/${encodeURIComponent(draft.k)}`;
      const drop = el("button", { class: "btn quiet", type: "button", text: "丢掉" });
      drop.addEventListener("click", async () => {
        if (await ask("丢掉这篇草稿？", "只删这台电脑上的草稿，已经发布的文章还在。", "丢掉")) {
          drafts.drop(draft.k);
          renderDrafts();
        }
      });
      box.append(el("p", {}, [el("a", { href, text: draft.value.title || (draft.k === "new" ? "新文章" : draft.k) }), drop]));
    }
  }
  async function removePost(post) {
    if (!(await ask(`删除《${post.title || post.slug}》？`, "文章和它的图片都会从网站上删掉。只能从 GitHub 的历史记录里找回。", "删除"))) return;
    try {
      await api(`/api/posts/${encodeURIComponent(post.slug)}`, { method: "DELETE" });
      drafts.drop(post.slug);
      toast("已删除，大约一分钟后从网站上消失。");
      if ((location.hash || "") !== "#blog") location.hash = "#blog";
      else openBlog();
    } catch (error) {
      say($("blog-status"), error.message, "bad");
    }
  }

  const form = $("editor-form");
  const body = form.body;
  const ed = { key: "new", slug: "", isNew: true, existing: new Set(), pending: new Map(), removed: new Set(), slugTouched: false };
  let editorGen = 0;
  let saveTimer = 0;

  function clearPending() {
    ed.pending.forEach((item) => URL.revokeObjectURL(item.url));
    ed.pending = new Map();
    ed.removed = new Set();
    ed.existing = new Set();
  }
  function values() {
    return {
      title: form.title.value.trim(),
      date: form.date.value,
      slug: form.slug.value.trim(),
      tags: form.tags.value,
      summary: form.summary.value.trim(),
      cover: form.cover.value,
      pinned: form.pinned.checked,
      draft: form.draft.checked,
      lang: form.lang.value,
      body: body.value,
    };
  }
  function fill(v) {
    form.title.value = v.title || "";
    form.date.value = String(v.date || "").slice(0, 10);
    form.slug.value = v.slug || "";
    form.tags.value = Array.isArray(v.tags) ? v.tags.join(", ") : v.tags || "";
    form.summary.value = v.summary || "";
    form.lang.value = v.lang === "en" ? "en" : "zh";
    form.pinned.checked = !!v.pinned;
    form.draft.checked = !!v.draft;
    body.value = v.body || "";
    refreshImages(v.cover || "");
    renderPreview();
  }
  function imageNames() {
    return [...new Set([...ed.existing, ...ed.pending.keys()])].filter((name) => !ed.removed.has(name));
  }
  function imageURL(name) {
    if (ed.pending.has(name)) return ed.pending.get(name).url;
    if (ed.existing.has(name)) return `/media?path=${encodeURIComponent(`site/blog/${ed.slug}/${name}`)}`;
    return name;
  }
  function refreshImages(keepCover) {
    const cover = keepCover !== undefined ? keepCover : form.cover.value;
    const names = imageNames();
    const select = form.cover;
    const current = select.value;
    select.replaceChildren(new Option("自动（正文第一张图）", ""));
    names.forEach((name) => select.append(new Option(name, name)));
    select.value = names.includes(cover) ? cover : names.includes(current) ? current : "";
    const box = $("images");
    const list = $("image-list");
    list.replaceChildren();
    box.hidden = !names.length;
    let used = new Set();
    try {
      used = new Set(MD.render(body.value).images);
    } catch (error) {
      used = new Set();
    }
    names.forEach((name) => {
      const remove = el("button", { class: "x", type: "button", title: "从这篇文章删掉", text: "×" });
      remove.addEventListener("click", async (event) => {
        event.stopPropagation();
        if (used.has(name) && !(await ask("删掉这张图？", "正文里还在用它。", "删掉"))) return;
        if (ed.pending.has(name)) {
          URL.revokeObjectURL(ed.pending.get(name).url);
          ed.pending.delete(name);
          pictures.del(`${ed.key}/${name}`);
        } else ed.removed.add(name);
        touched();
        refreshImages();
        renderPreview();
      });
      const item = el("li", { class: used.has(name) ? "" : "unused", title: name }, [el("img", { src: imageURL(name), alt: "" }), remove]);
      item.addEventListener("click", () => insertBlock(`![](${name})`));
      list.append(item);
    });
  }
  function renderPreview() {
    try {
      const out = MD.render(body.value, { resolveImage: imageURL, origin: "https://tqzhaone.github.io" });
      $("preview").innerHTML = out.html || '<p class="muted">预览会显示在这里。</p>';
    } catch (error) {
      $("preview").textContent = "这篇暂时预览不了。";
    }
    $("preview").lang = form.lang.value === "en" ? "en" : "zh-CN";
  }
  function touched() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveDraft(true), 900);
  }
  function saveDraft(quiet) {
    const ok = drafts.set(ed.key, Object.assign(values(), { saved: Date.now(), removed: [...ed.removed] }));
    const now = new Date();
    if (ok) say($("editor-status"), `${quiet ? "已自动存成" : "已存成"}本机草稿 ${pad(now.getHours())}:${pad(now.getMinutes())}`, "ok");
    else say($("editor-status"), "草稿没存上。", "bad");
  }
  async function restoreDraft(draft) {
    fill(draft);
    ed.removed = new Set(draft.removed || []);
    for (const [key, blob] of await pictures.list(`${ed.key}/`)) {
      const name = key.slice(ed.key.length + 1);
      if (blob && !ed.pending.has(name)) ed.pending.set(name, { blob, url: URL.createObjectURL(blob) });
    }
    refreshImages(draft.cover || "");
    renderPreview();
    $("draft-notice").hidden = true;
  }
  function insertBlock(text) {
    const start = body.selectionStart;
    const before = body.value.slice(0, start);
    const lead = before && !before.endsWith("\n") ? "\n" : "";
    const chunk = `${lead}${text}\n`;
    body.setRangeText(chunk, start, body.selectionEnd, "end");
    body.focus();
    touched();
    refreshImages();
    renderPreview();
  }
  function wrap(left, right, placeholder) {
    const start = body.selectionStart;
    const end = body.selectionEnd;
    const selected = body.value.slice(start, end) || placeholder;
    body.setRangeText(left + selected + right, start, end, "select");
    if (!body.value.slice(start, end)) body.setSelectionRange(start + left.length, start + left.length + selected.length);
    body.focus();
    touched();
    renderPreview();
  }
  document.querySelectorAll("[data-md]").forEach((button) => {
    button.addEventListener("click", () => {
      const kind = button.dataset.md;
      if (kind === "h2") insertBlock("## 小标题");
      else if (kind === "bold") wrap("**", "**", "粗体");
      else if (kind === "italic") wrap("*", "*", "斜体");
      else if (kind === "quote") insertBlock("> 引用");
      else if (kind === "ul") insertBlock("- 一项");
      else if (kind === "link") wrap("[", "](https://)", "链接文字");
      else if (kind === "hr") insertBlock("---");
      else if (kind === "image") $("image-input").click();
    });
  });
  document.querySelectorAll("[data-pane]").forEach((button) => {
    button.addEventListener("click", () => {
      $("panes").dataset.mode = button.dataset.pane;
      document.querySelectorAll("[data-pane]").forEach((other) => other.setAttribute("aria-pressed", other === button ? "true" : "false"));
    });
  });
  body.addEventListener("input", () => {
    touched();
    renderPreview();
  });
  form.addEventListener("input", (event) => {
    if (event.target === form.slug) ed.slugTouched = true;
    if (event.target !== body) touched();
  });
  form.date.addEventListener("change", () => {
    if (ed.isNew && !ed.slugTouched) form.slug.value = form.date.value;
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && ! $("view-editor").hidden) {
      event.preventDefault();
      saveDraft(false);
    }
  });

  async function addImages(files) {
    const list = [...files].filter((file) => /^image\//.test(file.type));
    for (let i = 0; i < list.length; i++) {
      say($("editor-status"), `正在处理图片 ${i + 1}/${list.length}……`);
      try {
        const out = await shrink(list[i], 1800, 0.84);
        const name = `${uid("img-")}.${out.ext}`;
        ed.pending.set(name, { blob: out.blob, url: URL.createObjectURL(out.blob) });
        pictures.put(`${ed.key}/${name}`, out.blob);
        insertBlock(`![](${name})`);
      } catch (error) {
        say($("editor-status"), error.message, "bad");
      }
    }
    if (list.length) say($("editor-status"), "已插入图片。方括号里可以写图注。", "ok");
  }
  $("image-input").addEventListener("change", () => {
    addImages($("image-input").files);
    $("image-input").value = "";
  });
  body.addEventListener("paste", (event) => {
    const files = event.clipboardData && event.clipboardData.files;
    if (files && files.length) {
      event.preventDefault();
      addImages(files);
    }
  });
  body.addEventListener("dragover", (event) => {
    if ([...(event.dataTransfer.types || [])].includes("Files")) event.preventDefault();
  });
  body.addEventListener("drop", (event) => {
    if (event.dataTransfer && event.dataTransfer.files.length) {
      event.preventDefault();
      addImages(event.dataTransfer.files);
    }
  });
  $("save-draft").addEventListener("click", () => saveDraft(false));
  $("editor-delete").addEventListener("click", async () => {
    if (ed.isNew) return;
    await removePost({ slug: ed.slug, title: form.title.value.trim() || ed.slug });
  });

  async function openEditor(slug) {
    const gen = ++editorGen;
    show("editor");
    clearPending();
    ed.slugTouched = false;
    $("draft-notice").hidden = true;
    say($("editor-status"), "");
    if (!slug) {
      ed.key = "new";
      ed.slug = "";
      ed.isNew = true;
      form.reset();
      form.date.value = today();
      form.slug.value = today();
      form.slug.readOnly = false;
      $("editor-title").textContent = "写新文章";
      $("publish").textContent = "发布";
      $("editor-delete").hidden = true;
      $("editor-live").hidden = true;
      const draft = drafts.get("new");
      if (draft) {
        await restoreDraft(draft);
        say($("editor-status"), "已恢复本机草稿。", "ok");
      }
      refreshImages();
      renderPreview();
      return;
    }
    ed.key = slug;
    ed.slug = slug;
    ed.isNew = false;
    form.slug.readOnly = true;
    $("editor-title").textContent = "修改文章";
    $("publish").textContent = "更新";
    $("editor-delete").hidden = false;
    say($("editor-status"), "正在读取……");
    try {
      const data = await api(`/api/posts/${encodeURIComponent(slug)}`);
      if (gen !== editorGen) return;
      const post = data.post;
      ed.existing = new Set(post.images || []);
      fill(post);
      const live = `https://tqzhaone.github.io/blog/${slug}/`;
      $("editor-live").hidden = false;
      $("editor-live").dataset.open = live;
      $("editor-live").href = live;
      const draft = drafts.get(slug);
      if (draft) {
        $("draft-notice").hidden = false;
        $("draft-notice").replaceChildren(
          document.createTextNode("这台电脑上有还没发出去的修改。"),
          el("button", { class: "btn", type: "button", text: "恢复草稿" }),
          el("button", { class: "btn quiet", type: "button", text: "不用了" })
        );
        $("draft-notice").querySelector(".btn").addEventListener("click", () => restoreDraft(draft));
        $("draft-notice").querySelector(".quiet").addEventListener("click", () => {
          drafts.drop(slug);
          $("draft-notice").hidden = true;
        });
      }
      say($("editor-status"), "");
    } catch (error) {
      if (gen === editorGen) say($("editor-status"), error.message, "bad");
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const v = values();
    if (!v.title) return say($("editor-status"), "先写个标题。", "bad");
    if (!v.body.trim()) return say($("editor-status"), "正文还是空的。", "bad");
    const slug = ed.isNew ? v.slug : ed.slug;
    let used = [];
    try {
      used = MD.render(v.body).images.filter((src) => !src.includes("/"));
    } catch (error) {
      used = [];
    }
    if (v.cover) used.push(v.cover);
    const need = new Set(used);
    const images = [];
    say($("editor-status"), "正在准备图片……");
    for (const [name, item] of ed.pending) {
      if (!need.has(name)) continue;
      images.push({ name, data: await blobToBase64(item.blob) });
    }
    const remove = [...ed.removed].filter((name) => !need.has(name));
    busy([$("publish"), $("save-draft")], true);
    say($("editor-status"), "正在提交……");
    try {
      const result = await api("/api/posts", {
        method: "POST",
        body: {
          slug,
          isNew: ed.isNew,
          title: v.title,
          date: v.date,
          tags: v.tags,
          summary: v.summary,
          cover: v.cover,
          pinned: v.pinned,
          draft: v.draft,
          lang: v.lang,
          body: v.body,
          images,
          remove,
        },
      });
      const wasNew = ed.isNew;
      drafts.drop(ed.key);
      clearPending();
      toast(`已提交 ${String(result.sha || "").slice(0, 7)}。大约一分钟后上线。`);
      if (wasNew) location.hash = `#blog/edit/${encodeURIComponent(slug)}`;
      else {
        say($("editor-status"), "已更新。大约一分钟后上线。", "ok");
        openEditor(slug);
      }
    } catch (error) {
      say($("editor-status"), error.message, "bad");
    } finally {
      busy([$("publish"), $("save-draft")], false);
    }
  });

  const newsForm = $("news-form");
  const news = { editing: null, pic: null, drop: false };
  function resetNews() {
    newsForm.reset();
    newsForm.date.value = today();
    news.editing = null;
    if (news.pic) URL.revokeObjectURL(news.pic.url);
    news.pic = null;
    news.drop = false;
    showNewsPic("");
    $("news-heading").textContent = "发一条新闻";
    $("news-submit").textContent = "发布";
    $("news-cancel").hidden = true;
  }
  function showNewsPic(src) {
    const img = $("news-pic");
    img.hidden = !src;
    if (src) img.src = src;
    $("news-clear").hidden = !src;
    $("news-pick").textContent = src ? "换一张" : "选择图片";
  }
  async function openNews() {
    show("news");
    if (!news.editing) resetNews();
    say($("news-state"), "正在读取……");
    $("news-list").replaceChildren();
    try {
      const data = await api("/api/news");
      const items = data.items || [];
      say($("news-state"), items.length ? "" : "还没有新闻。");
      for (const item of items) {
        const edit = el("button", { class: "btn", type: "button", text: "编辑" });
        const del = el("button", { class: "btn quiet", type: "button", text: "删除" });
        edit.addEventListener("click", () => {
          resetNews();
          news.editing = item;
          newsForm.date.value = item.date || today();
          newsForm.kind.value = KIND[item.kind] ? item.kind : "other";
          newsForm.text.value = item.text || "";
          newsForm.textEn.value = item.text_en || "";
          newsForm.link.value = item.link || "";
          showNewsPic(item.image ? `/media?path=${encodeURIComponent(`site/news/${item.image}`)}` : "");
          $("news-heading").textContent = "修改这条新闻";
          $("news-submit").textContent = "保存修改";
          $("news-cancel").hidden = false;
        });
        del.addEventListener("click", () => deleteNews(item));
        $("news-list").append(
          el("li", {}, [
            el("div", { class: "row__main" }, [
              el("span", { class: "row__meta", text: `${item.date}  ${KIND[item.kind] || "其他"}` }),
              el("span", { class: "row__text", text: clip(item.text || item.text_en, 160) }),
            ]),
            el("div", { class: "row__actions" }, [edit, del]),
          ])
        );
      }
    } catch (error) {
      say($("news-state"), error.message, "bad");
    }
  }
  $("news-pick").addEventListener("click", () => $("news-file").click());
  $("news-file").addEventListener("change", async () => {
    const file = $("news-file").files[0];
    $("news-file").value = "";
    if (!file) return;
    try {
      const out = await shrink(file, 1400, 0.84);
      if (news.pic) URL.revokeObjectURL(news.pic.url);
      news.pic = { blob: out.blob, url: URL.createObjectURL(out.blob) };
      news.drop = false;
      showNewsPic(news.pic.url);
      say($("news-status"), "图片已准备好。", "ok");
    } catch (error) {
      say($("news-status"), error.message, "bad");
    }
  });
  $("news-clear").addEventListener("click", () => {
    if (news.pic) URL.revokeObjectURL(news.pic.url);
    news.pic = null;
    news.drop = true;
    showNewsPic("");
  });
  $("news-cancel").addEventListener("click", () => {
    resetNews();
    say($("news-status"), "");
  });
  newsForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const payload = {
      id: news.editing ? news.editing.id : "",
      date: newsForm.date.value,
      kind: newsForm.kind.value,
      text: newsForm.text.value.trim(),
      textEn: newsForm.textEn.value.trim(),
      link: newsForm.link.value.trim(),
      dropImage: news.drop,
    };
    if (!payload.text && !payload.textEn) return say($("news-status"), "写点内容再发布。", "bad");
    busy([$("news-submit")], true);
    say($("news-status"), "正在提交……");
    try {
      if (news.pic) payload.imageData = await blobToBase64(news.pic.blob);
      const result = await api("/api/news", { method: "POST", body: payload });
      resetNews();
      toast(`已提交 ${String(result.sha || "").slice(0, 7)}。大约一分钟后上线。`);
      openNews();
    } catch (error) {
      say($("news-status"), error.message, "bad");
    } finally {
      busy([$("news-submit")], false);
    }
  });
  async function deleteNews(item) {
    if (!(await ask("删除这条新闻？", clip(item.text || item.text_en, 80), "删除"))) return;
    try {
      await api(`/api/news/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      if (news.editing && news.editing.id === item.id) resetNews();
      toast("已删除，大约一分钟后从网站上消失。");
      openNews();
    } catch (error) {
      say($("news-state"), error.message, "bad");
    }
  }

  const photos = { items: [], uploads: [] };
  function photoFields(target) {
    const field = (name, label, type) => {
      const input = el("input", { class: "input", name, value: target[name] || "", placeholder: label, type: type || "text" });
      input.addEventListener("input", () => {
        target[name] = input.value.trim();
      });
      return input;
    };
    return el("div", { class: "grid" }, [field("caption", "说明"), field("captionEn", "English"), field("place", "地点"), field("date", "日期", "date"), field("album", "相册")]);
  }
  async function openPhotos() {
    show("photos");
    say($("photo-state"), "正在读取……");
    try {
      const data = await api("/api/photos");
      photos.items = data.items || [];
      renderShelf();
    } catch (error) {
      say($("photo-state"), error.message, "bad");
    }
  }
  function renderShelf() {
    const list = $("photo-list");
    list.replaceChildren();
    say($("photo-state"), photos.items.length ? `共 ${photos.items.length} 张照片。` : "还没有照片。");
    for (const item of photos.items) {
      const edit = el("button", { class: "btn", type: "button", text: "编辑" });
      const del = el("button", { class: "btn quiet", type: "button", text: "删除" });
      const card = el("li", {}, [
        el("img", { src: `/media?path=${encodeURIComponent(`site/photos/${item.thumb || item.file}`)}`, alt: item.caption || "" }),
        el("span", { class: "cap", text: item.caption || item.caption_en || "（没有说明）" }),
        el("span", { class: "sub muted", text: [item.album, item.place, item.date].filter(Boolean).join(" · ") }),
        el("div", { class: "edit row__actions" }, [edit, del]),
      ]);
      edit.addEventListener("click", () => editPhoto(item, card));
      del.addEventListener("click", () => deletePhoto(item));
      list.append(card);
    }
  }
  function editPhoto(item, card) {
    const draft = { caption: item.caption || "", captionEn: item.caption_en || "", place: item.place || "", date: item.date || "", album: item.album || "" };
    const save = el("button", { class: "btn primary", type: "button", text: "保存" });
    const cancel = el("button", { class: "btn quiet", type: "button", text: "取消" });
    const note = el("p", { class: "status" });
    cancel.addEventListener("click", renderShelf);
    save.addEventListener("click", async () => {
      busy([save, cancel], true);
      say(note, "正在保存……");
      try {
        await api(`/api/photos/${encodeURIComponent(item.id)}`, { method: "PUT", body: draft });
        toast("已保存，大约一分钟后上线。");
        openPhotos();
      } catch (error) {
        say(note, error.message, "bad");
        busy([save, cancel], false);
      }
    });
    card.replaceChildren(el("div", { class: "edit" }, [photoFields(draft), el("div", { class: "row__actions" }, [cancel, save]), note]));
  }
  function renderUploads() {
    const box = $("uploads");
    const list = $("upload-list");
    box.hidden = !photos.uploads.length;
    $("upload-count").textContent = photos.uploads.length ? `${photos.uploads.length} 张` : "";
    list.replaceChildren();
    for (const item of photos.uploads) {
      const remove = el("button", { class: "btn quiet", type: "button", text: "不传这张" });
      remove.addEventListener("click", () => {
        URL.revokeObjectURL(item.url);
        photos.uploads = photos.uploads.filter((other) => other !== item);
        renderUploads();
      });
      list.append(el("li", { class: "upload" }, [el("img", { src: item.url, alt: "" }), el("div", {}, [photoFields(item), remove])]));
    }
  }
  $("photo-add").addEventListener("click", () => $("photo-input").click());
  $("photo-input").addEventListener("change", async () => {
    const files = [...$("photo-input").files].filter((file) => /^image\//.test(file.type));
    $("photo-input").value = "";
    for (let i = 0; i < files.length; i++) {
      say($("upload-status"), `正在处理 ${i + 1}/${files.length}……`);
      $("uploads").hidden = false;
      try {
        const [full, thumb, date] = await Promise.all([shrink(files[i], 2000, 0.85), shrink(files[i], 720, 0.8), takenOn(files[i])]);
        photos.uploads.push({
          id: uid("p-"),
          full: full.blob,
          thumb: thumb.blob,
          url: URL.createObjectURL(thumb.blob),
          w: full.w,
          h: full.h,
          date,
          caption: "",
          captionEn: "",
          place: "",
          album: "",
        });
        renderUploads();
      } catch (error) {
        say($("upload-status"), error.message, "bad");
      }
    }
    if (files.length) say($("upload-status"), "可以给每张写说明，再点「全部上传」。", "ok");
  });
  $("bulk-apply").addEventListener("click", () => {
    const album = $("bulk-album").value.trim();
    const date = $("bulk-date").value;
    photos.uploads.forEach((item) => {
      if (album) item.album = album;
      if (date) item.date = date;
    });
    renderUploads();
  });
  $("upload-clear").addEventListener("click", async () => {
    if (photos.uploads.length && !(await ask("清空准备上传的照片？", "还没上传的会被移除。", "清空"))) return;
    photos.uploads.forEach((item) => URL.revokeObjectURL(item.url));
    photos.uploads = [];
    renderUploads();
    say($("upload-status"), "");
  });
  $("upload-go").addEventListener("click", async () => {
    if (!photos.uploads.length) return;
    busy([$("upload-go"), $("upload-clear")], true);
    say($("upload-status"), "正在准备上传……");
    try {
      const items = [];
      for (const item of photos.uploads) {
        items.push({
          id: item.id,
          caption: item.caption || "",
          captionEn: item.captionEn || "",
          place: item.place || "",
          date: item.date || "",
          album: item.album || "",
          w: item.w,
          h: item.h,
          full: await blobToBase64(item.full),
          thumb: await blobToBase64(item.thumb),
        });
      }
      say($("upload-status"), "正在提交……");
      const result = await api("/api/photos", { method: "POST", body: { items } });
      photos.uploads.forEach((item) => URL.revokeObjectURL(item.url));
      photos.uploads = [];
      renderUploads();
      toast(`已上传，大约一分钟后出现在网站上。${String(result.sha || "").slice(0, 7)}`);
      openPhotos();
    } catch (error) {
      say($("upload-status"), error.message, "bad");
    } finally {
      busy([$("upload-go"), $("upload-clear")], false);
    }
  });
  async function deletePhoto(item) {
    if (!(await ask("删除这张照片？", item.caption || item.caption_en || "", "删除"))) return;
    try {
      await api(`/api/photos/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      toast("已删除，大约一分钟后从网站上消失。");
      openPhotos();
    } catch (error) {
      say($("photo-state"), error.message, "bad");
    }
  }

  const videoForm = $("video-form");
  function syncVideoSource() {
    const fromFile = videoForm.source.value === "file";
    $("video-file-field").hidden = !fromFile;
    $("video-url-field").hidden = fromFile;
  }
  videoForm.source.addEventListener("change", syncVideoSource);
  async function openVideos() {
    show("videos");
    say($("video-state"), "正在读取……");
    $("video-list").replaceChildren();
    try {
      const data = await api("/api/videos");
      const items = data.items || [];
      say($("video-state"), items.length ? "" : "还没有视频。");
      for (const item of items) {
        const del = el("button", { class: "btn danger", type: "button", text: "删除" });
        del.addEventListener("click", async () => {
          if (!(await ask("删除这个视频？", item.title, "删除"))) return;
          try {
            await api(`/api/videos/${encodeURIComponent(item.id)}`, { method: "DELETE" });
            toast("已删除。");
            openVideos();
          } catch (error) {
            say($("video-state"), error.message, "bad");
          }
        });
        $("video-list").append(
          el("li", {}, [
            el("div", { class: "row__main" }, [
              el("span", { class: "row__title", text: item.title }),
              item.description ? el("span", { class: "row__text", text: clip(item.description, 140) }) : null,
            ]),
            del,
          ])
        );
      }
    } catch (error) {
      say($("video-state"), error.message, "bad");
    }
  }
  videoForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const title = videoForm.videoTitle.value.trim();
    if (!title) return say($("video-status"), "请填写视频标题。", "bad");
    const fd = new FormData();
    fd.set("title", title);
    fd.set("description", videoForm.description.value.trim());
    if (videoForm.source.value === "file") {
      const file = videoForm.videoFile.files[0];
      if (!file) return say($("video-status"), "请选择 MP4 或 WebM 文件。", "bad");
      if (file.size > 100 * 1024 * 1024) return say($("video-status"), "文件超过 100 MiB，可改用视频直链。", "bad");
      fd.set("file", file);
    } else {
      const url = videoForm.videoUrl.value.trim();
      if (!/^https:\/\//i.test(url)) return say($("video-status"), "请填写可直接播放的 HTTPS 视频地址。", "bad");
      fd.set("url", url);
    }
    const button = videoForm.querySelector("button[type=submit]");
    busy([button], true);
    say($("video-status"), fd.get("file") ? "正在上传视频，大文件要等一会儿……" : "正在提交……");
    try {
      const result = await api("/api/videos", { method: "POST", body: fd });
      videoForm.reset();
      syncVideoSource();
      toast(`已提交 ${String(result.sha || "").slice(0, 7)}。大约一分钟后上线。`);
      say($("video-status"), "");
      openVideos();
    } catch (error) {
      say($("video-status"), error.message, "bad");
    } finally {
      busy([button], false);
    }
  });

  async function route() {
    if (document.body.dataset.in !== "1") return;
    const hash = decodeURIComponent((location.hash || "#blog").replace(/^#/, ""));
    if (hash === "blog") return openBlog();
    if (hash === "blog/new") return openEditor("");
    if (hash.startsWith("blog/edit/")) return openEditor(hash.slice("blog/edit/".length));
    if (hash === "news") return openNews();
    if (hash === "photos") return openPhotos();
    if (hash === "videos") return openVideos();
    location.replace("#blog");
  }
  window.addEventListener("hashchange", route);

  api("/api/session")
    .then((data) => {
      if (data.ok) enter(data);
      else showGate(data);
    })
    .catch((error) => showGate({ error: error.message }));
})();
