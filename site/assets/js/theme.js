// Apply the site palette before the browser paints the page.
(() => {
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const key = "site-theme";
  let choice = null;
  let button;

  function readChoice() {
    try {
      const stored = localStorage.getItem(key);
      return stored === "light" || stored === "dark" ? stored : null;
    } catch {
      return null;
    }
  }

  function refresh() {
    const theme = choice || (system.matches ? "dark" : "light");
    root.dataset.theme = theme;
    const chrome = document.querySelector('meta[name="theme-color"]');
    if (chrome) chrome.content = theme === "light" ? "#f6f8fa" : "#07091a";
    if (!button) return;
    const zh = root.dataset.lang === "zh";
    const label = theme === "dark"
      ? (zh ? "切换到浅色主题" : "Switch to light theme")
      : (zh ? "切换到深色主题" : "Switch to dark theme");
    button.title = label;
    button.setAttribute("aria-label", label);
  }

  choice = readChoice();
  refresh();
  system.addEventListener("change", refresh);
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) {
      choice = readChoice();
      refresh();
    }
  });
  document.addEventListener("DOMContentLoaded", () => {
    button = document.querySelector(".theme-switch");
    if (!button) return;
    refresh();
    button.hidden = false;
    document.addEventListener("site:lang", refresh);
    button.addEventListener("click", () => {
      choice = root.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem(key, choice); } catch {}
      refresh();
    });
  });
})();
