/**
 * X Enhancer — Quick Block Module
 * Adds a one-click block button next to the caret (...) menu on every tweet.
 */
(() => {
  "use strict";

  // Public bearer token used by the x.com web client itself.
  const BEARER =
    "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

  const DEFAULT_SETTINGS = {
    quickBlockEnabled: true,
    confirmBeforeBlock: false
  };

  const settings = { ...DEFAULT_SETTINGS };
  const blockedSet = new Set();

  const ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 0 1 6.32 12.9L7.1 5.68A7.96 7.96 0 0 1 12 4zM4 12c0-1.85.63-3.55 1.68-4.9L16.9 18.32A8 8 0 0 1 4 12z"/></svg>';

  const Dom = globalThis.XEDom;
  if (!Dom) return;

  const getCsrf = () => (document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/) || [])[1];

  // Legacy web client calls x.com/i/api/1.1; the new x-web client calls api.x.com/1.1.
  const API_BASES = [`${location.origin}/i/api/1.1`, "https://api.x.com/1.1"];

  async function callApi(path, screenName) {
    const csrf = getCsrf();
    if (!csrf) throw new Error("未找到登录信息，请确认已登录 X");
    const init = {
      method: "POST",
      credentials: "include",
      headers: {
        authorization: `Bearer ${BEARER}`,
        "x-csrf-token": csrf,
        "x-twitter-auth-type": "OAuth2Session",
        "x-twitter-active-user": "yes",
        "content-type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({ screen_name: screenName }).toString()
    };
    let res;
    let lastErr;
    for (const base of API_BASES) {
      try {
        res = await fetch(`${base}/${path}`, init);
      } catch (err) {
        lastErr = err;
        res = null;
        continue;
      }
      if (res.status !== 404) break;
    }
    if (!res) throw lastErr || new Error("网络错误");
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j.errors && j.errors[0]) msg += `：${j.errors[0].message}`;
      } catch (_) {}
      throw new Error(msg);
    }
    return res.json();
  }

  const myHandle = () => Dom.myHandle(document);
  const authorOf = (article) => Dom.getAuthor(article);

  function toast(text, isError) {
    const el = document.createElement("div");
    el.className = "xqb-toast" + (isError ? " xqb-toast-error" : "");
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  function articlesBy(screenName) {
    const lower = screenName.toLowerCase();
    return Dom.getPosts(document).filter(
      (a) => (authorOf(a) || "").toLowerCase() === lower
    );
  }

  function collapse(article, screenName) {
    if (article.dataset.xqbCollapsed) return;
    article.dataset.xqbCollapsed = "1";
    article.classList.add("xqb-hidden");
    const bar = document.createElement("div");
    bar.className = "xqb-bar";
    const label = document.createElement("span");
    label.textContent = `已屏蔽 @${screenName}`;
    bar.appendChild(label);
    // New x-web posts sit inside a clickable role="link" wrapper; keep clicks on the bar from navigating.
    bar.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    const undo = document.createElement("button");
    undo.className = "xqb-undo";
    undo.textContent = "撤销";
    undo.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      unblock(screenName, undo);
    });
    bar.appendChild(undo);
    article.parentNode.insertBefore(bar, article);
  }

  function expandAll(screenName) {
    for (const a of articlesBy(screenName)) {
      a.classList.remove("xqb-hidden");
      delete a.dataset.xqbCollapsed;
      const bar = a.previousElementSibling;
      if (bar && bar.classList.contains("xqb-bar")) bar.remove();
      const btn = a.querySelector(".xqb-btn");
      if (btn) {
        btn.disabled = false;
        btn.classList.remove("xqb-busy");
      }
      if (a.dataset.xqbDone === "skip") delete a.dataset.xqbDone;
    }
    scheduleScan();
  }

  async function block(screenName, btn) {
    if (settings.confirmBeforeBlock && !confirm(`确定屏蔽 @${screenName}？`)) return;
    btn.disabled = true;
    btn.classList.add("xqb-busy");
    try {
      await callApi("blocks/create.json", screenName);
      articlesBy(screenName).forEach((a) => collapse(a, screenName));
      blockedSet.add(screenName.toLowerCase());
      chrome.storage.local.get({ blockHistory: [] }, ({ blockHistory }) => {
        const next = (Array.isArray(blockHistory) ? blockHistory : []).filter(
          (h) => h.screenName.toLowerCase() !== screenName.toLowerCase()
        );
        next.unshift({ screenName, time: Date.now() });
        chrome.storage.local.set({ blockHistory: next.slice(0, 200) });
      });
      toast(`已屏蔽 @${screenName}`);
    } catch (err) {
      btn.disabled = false;
      btn.classList.remove("xqb-busy");
      toast(`屏蔽失败：${err.message}`, true);
    }
  }

  async function unblock(screenName, undoBtn) {
    undoBtn.disabled = true;
    try {
      await callApi("blocks/destroy.json", screenName);
      blockedSet.delete(screenName.toLowerCase());
      expandAll(screenName);
      chrome.storage.local.get({ blockHistory: [] }, ({ blockHistory }) => {
        const next = (Array.isArray(blockHistory) ? blockHistory : []).filter(
          (h) => h.screenName.toLowerCase() !== screenName.toLowerCase()
        );
        chrome.storage.local.set({ blockHistory: next });
      });
      toast(`已取消屏蔽 @${screenName}`);
    } catch (err) {
      undoBtn.disabled = false;
      toast(`撤销失败：${err.message}`, true);
    }
  }

  function removeAllButtons() {
    document.querySelectorAll(".xqb-btn").forEach((el) => el.remove());
    document.querySelectorAll("article[data-xqb-done]").forEach((a) => {
      delete a.dataset.xqbDone;
    });
  }

  function decorate(article) {
    if (!settings.quickBlockEnabled) return;
    if (article.closest('[data-xab-hidden="true"]')) return;

    // Always wait until the top-right caret (...) button is mounted
    const caret = Dom.getMenuButton(article);
    // React may re-render the header and drop our button while keeping the article node,
    // so check for the button itself instead of trusting the done flag alone.
    const prev = caret && caret.previousElementSibling;
    if (article.dataset.xqbDone && (!caret || (prev && prev.classList.contains("xqb-btn")))) return;
    if (article.dataset.xqbDone === "skip") return;

    const screenName = authorOf(article);
    if (!screenName) return;

    if (blockedSet.has(screenName.toLowerCase())) {
      article.dataset.xqbDone = "skip";
      collapse(article, screenName);
      return;
    }
    if (screenName.toLowerCase() === myHandle()) {
      article.dataset.xqbDone = "skip";
      return;
    }

    if (!caret || !caret.parentElement) return;

    article.dataset.xqbDone = "1";
    if (prev && prev.classList.contains("xqb-btn")) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "xqb-btn" + (caret.hasAttribute("data-testid") ? "" : " xqb-btn-xweb");
    btn.title = `屏蔽 @${screenName}`;
    btn.innerHTML = ICON;
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      block(screenName, btn);
    });

    caret.parentElement.insertBefore(btn, caret);
  }

  function scan(root) {
    if (!settings.quickBlockEnabled || !root) return;
    Dom.getPosts(root).forEach(decorate);
  }

  let pending = false;
  function scheduleScan() {
    if (!settings.quickBlockEnabled || pending || !ready) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      scan(document);
    });
  }

  // The new x-web app is server-rendered and hydrated by React; injecting nodes before
  // hydration finishes causes a mismatch and React re-renders the subtree, so wait for load.
  let ready = !Dom.isNewApp(document) || document.readyState === "complete";
  if (!ready) {
    window.addEventListener(
      "load",
      () => {
        setTimeout(() => {
          ready = true;
          scheduleScan();
        }, 500);
      },
      { once: true }
    );
  }

  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    Object.assign(settings, stored);
    if (settings.quickBlockEnabled && ready) {
      scan(document);
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if (changes.confirmBeforeBlock) {
      settings.confirmBeforeBlock = Boolean(changes.confirmBeforeBlock.newValue);
    }
    if (changes.quickBlockEnabled) {
      settings.quickBlockEnabled = Boolean(changes.quickBlockEnabled.newValue);
      if (settings.quickBlockEnabled) {
        if (ready) scan(document);
      } else {
        removeAllButtons();
      }
    }
  });

  if (document.body) {
    new MutationObserver(() => {
      scheduleScan();
    }).observe(document.body, { childList: true, subtree: true });
  }
})();
