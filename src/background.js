/**
 * X Enhancer — Background Service Worker (Manifest V3)
 */
const DEFAULT_SETTINGS = {
  adBlockEnabled: true,
  blockTweets: true,
  blockTrends: true,
  blockWhoToFollow: true,
  blockPremium: false,
  quickBlockEnabled: true,
  confirmBeforeBlock: false,
  hideGrokButton: false,
  hideWhoToFollowModule: false
};

// In-memory per-tab ad-block counters (reset on navigation / close)
const tabCounts = new Map();

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    chrome.storage.sync.set({ ...DEFAULT_SETTINGS, ...stored });
  });
  chrome.storage.local.get({ totalBlocked: 0, blockHistory: [] }, (local) => {
    const patch = {};
    if (typeof local.totalBlocked !== "number") patch.totalBlocked = 0;
    if (!Array.isArray(local.blockHistory)) patch.blockHistory = [];
    if (Object.keys(patch).length > 0) {
      chrome.storage.local.set(patch);
    }
  });
});

function updateBadge(tabId, count) {
  if (typeof tabId !== "number" || tabId < 0) return;
  const text = count > 0 ? (count > 999 ? "999+" : String(count)) : "";
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: "#1d9bf0" }).catch(() => {});
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  if (msg.type === "AD_BLOCKED") {
    const tabId = sender.tab && sender.tab.id;
    const delta = Number(msg.delta) || 0;
    const pageCount = Number(msg.pageCount) || 0;

    if (typeof tabId === "number") {
      tabCounts.set(tabId, pageCount);
      updateBadge(tabId, pageCount);
    }

    if (delta > 0) {
      chrome.storage.local.get({ totalBlocked: 0 }, (local) => {
        const nextTotal = (Number(local.totalBlocked) || 0) + delta;
        chrome.storage.local.set({ totalBlocked: nextTotal });
      });
    }
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "GET_STATS") {
    const tabId = msg.tabId;
    const pageCount = typeof tabId === "number" ? tabCounts.get(tabId) || 0 : 0;
    chrome.storage.local.get({ totalBlocked: 0 }, (local) => {
      sendResponse({
        pageCount,
        totalBlocked: Number(local.totalBlocked) || 0
      });
    });
    return true;
  }

  if (msg.type === "RESET_STATS") {
    tabCounts.clear();
    chrome.storage.local.set({ totalBlocked: 0 }, () => {
      chrome.tabs.query({}, (tabs) => {
        for (const tab of tabs) {
          if (typeof tab.id === "number") {
            updateBadge(tab.id, 0);
          }
        }
      });
      sendResponse({ ok: true });
    });
    return true;
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading") {
    tabCounts.delete(tabId);
    updateBadge(tabId, 0);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabCounts.delete(tabId);
});
