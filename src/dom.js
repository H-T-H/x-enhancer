/**
 * X Enhancer — DOM adapter
 * Abstracts the two X web clients that are live at the same time:
 *  - legacy "rweb" (React Native for Web, data-testid hooks)
 *  - new "x-web" app (Tailwind + Base UI, no data-testid on timeline items,
 *    marked by <html data-app-version>), rolled out to signed-in users gradually.
 */
(function (root) {
  "use strict";

  if (root.XEDom) return;

  const HANDLE_HREF = /^\/([A-Za-z0-9_]{1,15})\/?$/;
  const RESERVED_PATHS = new Set([
    "home", "explore", "notifications", "messages", "search", "settings",
    "i", "compose", "login", "logout", "signup", "tos", "privacy", "jobs"
  ]);

  function handleFromHref(href) {
    const m = (href || "").match(HANDLE_HREF);
    if (!m || RESERVED_PATHS.has(m[1].toLowerCase())) return null;
    return m[1];
  }

  // True when `el` belongs to `article` itself rather than to a nested (quoted) article.
  function ownedBy(el, article) {
    return el.closest("article") === article;
  }

  function isLegacyTweet(article) {
    return article.getAttribute("data-testid") === "tweet";
  }

  function isPost(article) {
    if (!article || article.tagName !== "ARTICLE") return false;
    if (isLegacyTweet(article)) return true;
    if (article.hasAttribute("data-testid")) return false;
    if (article.parentElement && article.parentElement.closest("article")) return false;
    // The focal post on a status page has no .x-middot-group header, but always has these.
    return !!article.querySelector(".x-middot-group, [data-post-avatar], [data-engagement-action]");
  }

  function getPosts(rootEl) {
    if (!rootEl || typeof rootEl.querySelectorAll !== "function") return [];
    const out = [];
    const list = rootEl.querySelectorAll("article");
    for (let i = 0; i < list.length; i++) {
      if (isPost(list[i])) out.push(list[i]);
    }
    if (rootEl.tagName === "ARTICLE" && isPost(rootEl)) out.unshift(rootEl);
    return out;
  }

  // Outermost element of a timeline entry, safe to hide without breaking the virtual list.
  function getCell(el) {
    if (!el || typeof el.closest !== "function") return el;
    const legacyCell = el.closest('[data-testid="cellInnerDiv"]');
    if (legacyCell) return legacyCell;
    const li = el.closest("li");
    if (!li || !li.parentElement || li.parentElement.tagName !== "UL") return el;
    // A conversation thread puts several posts in one <li>; climb only while the
    // container still holds this single post so neighbours stay visible.
    let target = el;
    while (target !== li) {
      const parent = target.parentElement;
      if (!parent || countPosts(parent) > 1) break;
      target = parent;
    }
    return target;
  }

  function countPosts(el) {
    let n = 0;
    const list = el.querySelectorAll("article");
    for (let i = 0; i < list.length; i++) {
      if (isPost(list[i]) && ++n > 1) break;
    }
    return n;
  }

  function getAuthor(article) {
    if (!article) return null;
    const legacy = article.querySelector('[data-testid="User-Name"] a[href^="/"]');
    if (legacy) return handleFromHref(legacy.getAttribute("href"));

    const groups = article.querySelectorAll(".x-middot-group");
    for (let g = 0; g < groups.length; g++) {
      if (!ownedBy(groups[g], article)) continue;
      const links = groups[g].querySelectorAll("a[href]");
      for (let i = 0; i < links.length; i++) {
        const h = handleFromHref(links[i].getAttribute("href"));
        if (h) return h;
      }
      const h = handleFromAvatar(groups[g], article);
      if (h) return h;
    }
    // Focal post layout: the avatar <img alt="@handle"> is the reliable author marker
    // (a repost's social-context line links the reposter but carries no avatar).
    return handleFromAvatar(article, article);
  }

  function handleFromAvatar(scope, article) {
    const imgs = scope.querySelectorAll('img[alt^="@"]');
    for (let i = 0; i < imgs.length; i++) {
      if (!ownedBy(imgs[i], article)) continue;
      const h = imgs[i].getAttribute("alt").slice(1);
      if (/^[A-Za-z0-9_]{1,15}$/.test(h)) return h;
    }
    return null;
  }

  // The top-right "..." menu button of a post.
  function getMenuButton(article) {
    if (!article) return null;
    const legacy = article.querySelector('[data-testid="caret"]');
    if (legacy) return legacy;
    const uses = article.querySelectorAll('button use[href="#icon-more-dots-hor"]');
    for (let i = 0; i < uses.length; i++) {
      const btn = uses[i].closest("button");
      if (btn && ownedBy(btn, article)) return btn;
    }
    return null;
  }

  // Regions whose text is user-authored and must never be read as an ad badge.
  function isUserContent(el, rootEl) {
    let cur = el;
    while (cur && cur !== rootEl) {
      if (cur.getAttribute) {
        const testId = cur.getAttribute("data-testid");
        if (
          testId === "tweetText" ||
          testId === "User-Name" ||
          testId === "card.wrapper" ||
          testId === "UserDescription"
        ) {
          return true;
        }
        if (cur.getAttribute("data-slot") === "embedded-tweet-frame") return true;
        if (cur.tagName === "ARTICLE" && cur !== rootEl) return true;
        if (cur.tagName === "A" && handleFromHref(cur.getAttribute("href"))) return true;
        if (
          cur.getAttribute("dir") === "auto" &&
          cur.classList &&
          cur.classList.contains("whitespace-pre-wrap")
        ) {
          return true;
        }
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function getTrends(rootEl) {
    const out = Array.from(rootEl.querySelectorAll('[data-testid="trend"]'));
    const links = rootEl.querySelectorAll('[role="link"][data-href]');
    for (let i = 0; i < links.length; i++) {
      const href = links[i].getAttribute("data-href") || "";
      if (/^\/(?:search\?|i\/trending\/|explore\/)/.test(href) && !links[i].querySelector("article")) {
        out.push(links[i]);
      }
    }
    return out;
  }

  function getUserCells(rootEl) {
    const out = Array.from(rootEl.querySelectorAll('[data-testid="UserCell"]'));
    const links = rootEl.querySelectorAll('[role="link"][data-href]');
    for (let i = 0; i < links.length; i++) {
      const el = links[i];
      if (el.closest("article") || el.querySelector("article")) continue;
      if (handleFromHref(el.getAttribute("data-href"))) out.push(el);
    }
    return out;
  }

  // Sidebar / inline modules with a heading: legacy uses <aside>, the new app uses <section>.
  // A container that holds posts is a timeline (or wraps one), never a module.
  function getModules(rootEl) {
    return Array.from(rootEl.querySelectorAll("aside, section")).filter((mod) => !containsPost(mod));
  }

  function containsPost(el) {
    const list = el.querySelectorAll("article");
    for (let i = 0; i < list.length; i++) {
      if (isPost(list[i])) return true;
    }
    return false;
  }

  // Only the module's own heading counts; a nested module's heading must not name its parent.
  function moduleTitle(mod) {
    const label = (mod.getAttribute("aria-label") || "").trim();
    let hText = "";
    const headings = mod.querySelectorAll("h2, h3");
    for (let i = 0; i < headings.length; i++) {
      if (headings[i].closest("aside, section") === mod) {
        hText = (headings[i].textContent || "").trim();
        break;
      }
    }
    return { label, heading: hText };
  }

  function myHandle(doc) {
    const d = doc || document;
    const candidates = [
      'a[data-testid="AppTabBar_Profile_Link"]',
      'nav a[aria-label="Profile"]',
      'nav a[aria-label="个人资料"]',
      'nav a[aria-label="個人資料"]'
    ];
    for (const sel of candidates) {
      const a = d.querySelector(sel);
      if (a) {
        const h = handleFromHref(a.getAttribute("href"));
        if (h) return h.toLowerCase();
      }
    }
    const icon = d.querySelector('nav a use[href^="#icon-profile"], nav a [data-icon^="icon-profile"]');
    const a = icon && icon.closest("a");
    const h = a && handleFromHref(a.getAttribute("href"));
    return h ? h.toLowerCase() : null;
  }

  function isNewApp(doc) {
    const d = doc || document;
    return !!(d.documentElement && d.documentElement.hasAttribute("data-app-version"));
  }

  const api = {
    handleFromHref,
    isPost,
    getPosts,
    getCell,
    getAuthor,
    getMenuButton,
    isUserContent,
    getTrends,
    getUserCells,
    getModules,
    containsPost,
    moduleTitle,
    myHandle,
    isNewApp
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.XEDom = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
