/**
 * X Enhancer — Ad Blocker Module
 * Safely hides ads in X's virtualized timeline without breaking React DOM recycling.
 */
(function () {
  "use strict";

  const Detector = globalThis.XAdDetector;
  const Dom = globalThis.XEDom;
  if (!Detector || !Dom) return;

  const DEFAULT_SETTINGS = {
    adBlockEnabled: true,
    blockTweets: true,
    blockTrends: true,
    blockWhoToFollow: true,
    blockPremium: false,
    hideGrokButton: false,
    hideWhoToFollowModule: false
  };

  let settings = { ...DEFAULT_SETTINGS };
  let blockedCountThisPage = 0;
  let pendingReportDelta = 0;
  let reportTimer = null;
  let scanScheduled = false;

  const hiddenElements = new Set();

  function getHideTarget(el, type) {
    if (type === "tweet") {
      const cell = Dom.getCell(el);
      if (cell !== el) return cell;
      const placement = el.closest('[data-testid="placementTracking"]');
      if (placement) return placement;
      return el;
    }
    if (type === "trend" || type === "user") {
      return Dom.getCell(el);
    }
    return el;
  }

  function hideElement(target, category) {
    if (!target) return;
    const alreadyHidden = target.getAttribute("data-xab-hidden") === "true";
    target.setAttribute("data-xab-hidden", "true");
    target.setAttribute("data-xab-category", category);
    if (Detector.getLastReason) {
      target.setAttribute("data-xab-reason", Detector.getLastReason() || category);
    }
    hiddenElements.add(target);

    if (!alreadyHidden) {
      blockedCountThisPage += 1;
      pendingReportDelta += 1;
      scheduleReport();
    }
  }

  function unhideElement(target) {
    if (!target) return;
    target.removeAttribute("data-xab-hidden");
    target.removeAttribute("data-xab-category");
    target.removeAttribute("data-xab-reason");
    hiddenElements.delete(target);
  }

  function unhideAll() {
    for (const el of Array.from(hiddenElements)) {
      unhideElement(el);
    }
    const leftovers = document.querySelectorAll('[data-xab-hidden="true"]');
    for (let i = 0; i < leftovers.length; i++) {
      unhideElement(leftovers[i]);
    }
  }

  function scheduleReport() {
    if (reportTimer) return;
    reportTimer = setTimeout(() => {
      reportTimer = null;
      const delta = pendingReportDelta;
      pendingReportDelta = 0;
      if (delta > 0 && chrome.runtime && chrome.runtime.sendMessage) {
        try {
          chrome.runtime.sendMessage(
            {
              type: "AD_BLOCKED",
              delta,
              pageCount: blockedCountThisPage
            },
            () => {
              void chrome.runtime.lastError;
            }
          );
        } catch (_) {}
      }
    }, 300);
  }

  // `article` alone covers both clients; the icon selectors are for the new app's sprite icons.
  const GROK_BTN_SELECTOR = [
    'article button[aria-label*="Grok" i]',
    'article button[aria-label*="解释这个帖子"]',
    'article button[aria-label*="解釋這則貼文"]',
    'article button[aria-label*="Explain this post"]',
    'article button:has(use[href*="grok" i])',
    'article button:has([data-icon*="grok" i])'
  ].join(", ");

  const WTF_LABELS = new Set([
    "who to follow",
    "推荐关注",
    "推薦跟隨",
    "you might like",
    "你可能喜欢",
    "你可能會喜歡",
    "おすすめユーザー",
    "팔로우 추천"
  ]);

  function normalizeTitle(text) {
    return (text || "").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function syncUiCleanupAttrs() {
    if (!document.documentElement) return;
    if (settings.hideGrokButton) {
      document.documentElement.setAttribute("data-xenh-hide-grok", "true");
    } else {
      document.documentElement.removeAttribute("data-xenh-hide-grok");
      document.querySelectorAll('[data-xenh-grok-hidden="true"]').forEach((el) => {
        el.removeAttribute("data-xenh-grok-hidden");
      });
    }

    if (settings.hideWhoToFollowModule) {
      document.documentElement.setAttribute("data-xenh-hide-wtf", "true");
    } else {
      document.documentElement.removeAttribute("data-xenh-hide-wtf");
      document.querySelectorAll('[data-xenh-wtf-hidden="true"]').forEach((el) => {
        el.removeAttribute("data-xenh-wtf-hidden");
      });
    }
  }

  function hideWhoToFollowCards(root) {
    if (!settings.hideWhoToFollowModule || !root) return;
    const modules = Dom.getModules(root);
    for (let i = 0; i < modules.length; i++) {
      const aside = modules[i];
      const title = Dom.moduleTitle(aside);
      const label = normalizeTitle(title.label);
      const hText = normalizeTitle(title.heading);
      if (WTF_LABELS.has(label) || WTF_LABELS.has(hText)) {
        // Hide outer single-child card container so border & margin also collapse cleanly
        const parent = aside.parentElement;
        if (
          parent &&
          parent.tagName === "DIV" &&
          parent.children.length === 1 &&
          !Dom.containsPost(parent)
        ) {
          parent.setAttribute("data-xenh-wtf-hidden", "true");
        } else {
          aside.setAttribute("data-xenh-wtf-hidden", "true");
        }
      }
    }
  }

  function hideGrokButtons(root) {
    if (!settings.hideGrokButton || !root) return;
    const btns = root.querySelectorAll(GROK_BTN_SELECTOR);
    for (let i = 0; i < btns.length; i++) {
      const btn = btns[i];
      const article = btn.closest("article");
      const caret = article ? Dom.getMenuButton(article) : null;
      if (caret === btn) continue;
      const parent = btn.parentElement;
      // Hide single-child wrapper div (not caret's parent) to avoid leftover spacing
      if (
        parent &&
        parent.tagName === "DIV" &&
        parent.children.length === 1 &&
        (!caret || parent !== caret.parentElement)
      ) {
        parent.setAttribute("data-xenh-grok-hidden", "true");
      } else {
        btn.setAttribute("data-xenh-grok-hidden", "true");
      }
    }
  }

  function scanRoot(root) {
    if (!root || typeof root.querySelectorAll !== "function") return;

    if (settings.hideGrokButton) {
      hideGrokButtons(root);
    }

    if (settings.hideWhoToFollowModule) {
      hideWhoToFollowCards(root);
    }

    if (!settings.adBlockEnabled) {
      unhideAll();
      return;
    }

    // 1. Re-verify previously hidden elements in case X's virtualizer recycled the DOM node
    for (const target of Array.from(hiddenElements)) {
      if (!document.contains(target)) {
        hiddenElements.delete(target);
        continue;
      }
      const cat = target.getAttribute("data-xab-category");
      if (cat === "tweet") {
        if (!settings.blockTweets) {
          unhideElement(target);
          continue;
        }
        const article = Dom.getPosts(target)[0];
        if (article && !Detector.isPromotedTweet(article)) {
          unhideElement(target);
        }
      } else if (cat === "trend") {
        if (!settings.blockTrends) {
          unhideElement(target);
          continue;
        }
        const trend = target.matches('[data-testid="trend"], [role="link"][data-href]')
          ? target
          : Dom.getTrends(target)[0];
        if (trend && !Detector.isPromotedTrend(trend)) {
          unhideElement(target);
        }
      } else if (cat === "user") {
        if (!settings.blockWhoToFollow) {
          unhideElement(target);
          continue;
        }
        const userCell = target.matches('[data-testid="UserCell"], [role="link"][data-href]')
          ? target
          : Dom.getUserCells(target)[0];
        if (userCell && !Detector.isPromotedUserCell(userCell)) {
          unhideElement(target);
        }
      } else if (cat === "premium") {
        if (!settings.blockPremium || !Detector.isPremiumUpsell(target)) {
          unhideElement(target);
        }
      }
    }

    // 2. Scan tweets
    if (settings.blockTweets) {
      const tweets = Dom.getPosts(root);
      for (let i = 0; i < tweets.length; i++) {
        const article = tweets[i];
        if (Detector.isPromotedTweet(article)) {
          hideElement(getHideTarget(article, "tweet"), "tweet");
        }
      }
    }

    // 3. Scan trends
    if (settings.blockTrends) {
      const trends = Dom.getTrends(root);
      for (let i = 0; i < trends.length; i++) {
        const trend = trends[i];
        if (Detector.isPromotedTrend(trend)) {
          hideElement(getHideTarget(trend, "trend"), "trend");
        }
      }
    }

    // 4. Scan promoted accounts ("Who to follow" / search results)
    if (settings.blockWhoToFollow) {
      const users = Dom.getUserCells(root);
      for (let i = 0; i < users.length; i++) {
        const userCell = users[i];
        if (Detector.isPromotedUserCell(userCell)) {
          hideElement(getHideTarget(userCell, "user"), "user");
        }
      }
    }

    // 5. Optional: X Premium upsell banners in sidebar
    if (settings.blockPremium) {
      const asides = Dom.getModules(root);
      for (let i = 0; i < asides.length; i++) {
        const aside = asides[i];
        if (Detector.isPremiumUpsell(aside)) {
          hideElement(aside, "premium");
        }
      }
    }
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;
      if (document.body) {
        scanRoot(document.body);
      }
    });
  }

  function loadSettingsAndStart() {
    if (chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
        settings = { ...DEFAULT_SETTINGS, ...stored };
        syncUiCleanupAttrs();
        scheduleScan();
      });

      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "sync") return;
        let changed = false;
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
          if (changes[key]) {
            settings[key] = changes[key].newValue;
            changed = true;
          }
        }
        if (changed) {
          syncUiCleanupAttrs();
          if (!settings.adBlockEnabled) {
            unhideAll();
          }
          if (settings.adBlockEnabled || settings.hideGrokButton || settings.hideWhoToFollowModule) {
            scheduleScan();
          }
        }
      });
    } else {
      syncUiCleanupAttrs();
      scheduleScan();
    }

    const observer = new MutationObserver((mutations) => {
      if (!settings.adBlockEnabled && !settings.hideGrokButton && !settings.hideWhoToFollowModule) return;
      for (let i = 0; i < mutations.length; i++) {
        if (mutations[i].addedNodes.length > 0) {
          scheduleScan();
          return;
        }
      }
    });

    const startObserver = () => {
      if (!document.documentElement) return;
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true
      });
      scheduleScan();
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", startObserver, { once: true });
    }
    startObserver();

    if (chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (msg && msg.type === "GET_PAGE_COUNT") {
          sendResponse({ pageCount: blockedCountThisPage });
        }
      });
    }
  }

  loadSettingsAndStart();
})();
