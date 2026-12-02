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

  const getCsrf = () => (document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/) || [])[1];

  async function callApi(path, screenName) {
    const csrf = getCsrf();
    if (!csrf) throw new Error("未找到登录信息，请确认已登录 X");
    const res = await fetch(`${location.origin}/i/api/1.1/${path}`, {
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
    });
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

  function myHandle() {
    const a = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
    return a ? a.getAttribute("href").replace(/^\//, "").toLowerCase() : null;
  }

  function authorOf(article) {
    const link = article.querySelector('[data-testid="User-Name"] a[href^="/"]');
    if (!link) return null;
    const m = link.getAttribute("href").match(/^\/([A-Za-z0-9_]{1,15})$/);
    return m ? m[1] : null;
  }

  function toast(text, isError) {
    const el = document.createElement("div");
    el.className = "xqb-toast" + (isError ? " xqb-toast-error" : "");
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  function articlesBy(screenName) {
    const lower = screenName.toLowerCase();
    return [...document.querySelectorAll('article[data-testid="tweet"]')].filter(
      (a) => (authorOf(a) || "").toLowerCase() === lower
    );
  }

  function collapse(article, screenName) {
    if (article.dataset.xqbCollapsed) return;
    article.dataset.xqbCollapsed = "1";
    article.classList.add("xqb-hidden");
    const bar = document.createElement("div");
    bar.className = "xqb-bar";
    bar.innerHTML = `<span>已屏蔽 @${screenName}</span>`;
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
    }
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
    document.querySelectorAll('article[data-testid="tweet"][data-xqb-done]').forEach((a) => {
      delete a.dataset.xqbDone;
    });
  }

  function decorate(article) {
    if (!settings.quickBlockEnabled) return;
    if (article.dataset.xqbDone) return;
    if (article.closest('[data-xab-hidden="true"]')) return;

    const screenName = authorOf(article);
    if (!screenName) return;

    if (blockedSet.has(screenName.toLowerCase())) {
      article.dataset.xqbDone = "1";
      collapse(article, screenName);
      return;
    }
    if (screenName.toLowerCase() === myHandle()) {
      article.dataset.xqbDone = "1";
      return;
    }

    // Always wait until the top-right caret (...) button is mounted
    const caret = article.querySelector('[data-testid="caret"]');
    if (!caret || !caret.parentElement) return;

    article.dataset.xqbDone = "1";
    if (article.querySelector(".xqb-btn")) return;

    const btn = document.createElement("button");
    btn.className = "xqb-btn";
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
    root.querySelectorAll('article[data-testid="tweet"]:not([data-xqb-done])').forEach(decorate);
  }

  let pending = false;
  function scheduleScan() {
    if (!settings.quickBlockEnabled || pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      scan(document);
    });
  }

  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    Object.assign(settings, stored);
    if (settings.quickBlockEnabled) {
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
        scan(document);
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
