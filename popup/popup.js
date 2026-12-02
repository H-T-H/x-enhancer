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

const KEYS = Object.keys(DEFAULT_SETTINGS);

function updateUI(settings) {
  for (const key of KEYS) {
    const el = document.getElementById(key);
    if (el) el.checked = Boolean(settings[key]);
  }

  const adOptionsList = document.getElementById("adOptionsList");
  if (adOptionsList) {
    adOptionsList.classList.toggle("disabled", !settings.adBlockEnabled);
  }

  const confirmRow = document.getElementById("confirmRow");
  if (confirmRow) {
    confirmRow.classList.toggle("disabled", !settings.quickBlockEnabled);
  }

  const statusText = document.getElementById("statusText");
  if (statusText) {
    const active = [];
    if (settings.adBlockEnabled) active.push("广告屏蔽");
    if (settings.quickBlockEnabled) active.push("一键屏蔽");
    if (active.length > 0) {
      statusText.textContent = `${active.join(" · ")} 运行中`;
      statusText.classList.remove("paused");
    } else {
      statusText.textContent = "所有模块已暂停";
      statusText.classList.add("paused");
    }
  }
}

function formatTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderHistory(history) {
  const list = document.getElementById("historyList");
  const badge = document.getElementById("historyBadge");
  const items = Array.isArray(history) ? history : [];

  if (badge) {
    badge.textContent = items.length > 99 ? "99+" : String(items.length);
    badge.hidden = items.length === 0;
  }

  if (!list) return;
  list.textContent = "";
  if (items.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "暂无屏蔽记录";
    list.appendChild(li);
    return;
  }

  for (const h of items) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = `https://x.com/${h.screenName}`;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = `@${h.screenName}`;

    const t = document.createElement("span");
    t.className = "history-time";
    t.textContent = formatTime(h.time);

    li.append(a, t);
    list.appendChild(li);
  }
}

function loadStats() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs && tabs[0];
    const tabId = activeTab ? activeTab.id : undefined;

    chrome.runtime.sendMessage({ type: "GET_STATS", tabId }, (res) => {
      if (chrome.runtime.lastError || !res) return;
      document.getElementById("pageCount").textContent = String(res.pageCount || 0);
      document.getElementById("totalCount").textContent = String(res.totalBlocked || 0);
    });
  });
}

function setupTabs() {
  const buttons = document.querySelectorAll(".tab-btn");
  const panels = document.querySelectorAll(".tab-panel");

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      buttons.forEach((b) => {
        const isActive = b.dataset.tab === target;
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-selected", String(isActive));
      });
      panels.forEach((p) => {
        p.classList.toggle("active", p.id === `panel-${target}`);
      });
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  setupTabs();

  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    updateUI({ ...DEFAULT_SETTINGS, ...stored });
  });

  chrome.storage.local.get({ blockHistory: [] }, ({ blockHistory }) => {
    renderHistory(blockHistory);
  });

  for (const key of KEYS) {
    const el = document.getElementById(key);
    if (!el) continue;
    el.addEventListener("change", () => {
      const patch = { [key]: el.checked };
      chrome.storage.sync.set(patch, () => {
        chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
          updateUI({ ...DEFAULT_SETTINGS, ...stored });
        });
      });
    });
  }

  document.getElementById("resetStats").addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "RESET_STATS" }, () => {
      document.getElementById("pageCount").textContent = "0";
      document.getElementById("totalCount").textContent = "0";
    });
  });

  document.getElementById("clearHistory").addEventListener("click", () => {
    chrome.storage.local.set({ blockHistory: [] }, () => renderHistory([]));
  });

  loadStats();
});
