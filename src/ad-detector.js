/**
 * X Ad Blocker — DOM Ad Detection Engine
 * Works in browser content script (attaches to globalThis.XAdDetector)
 * and in Node.js (module.exports) for unit testing.
 */
(function (root) {
  "use strict";

  // Exact localized ad badge labels used by X in tweet headers/footers & trends
  const EXACT_AD_LABELS = new Set([
    "ad",
    "promoted",
    "广告",
    "廣告",
    "推广",
    "推廣",
    "プロモーション",
    "広告",
    "광고",
    "프로모션",
    "anuncio",
    "promocionado",
    "annonce",
    "sponsorisé",
    "anzeige",
    "gesponsert",
    "promovido",
    "sponsorizzato",
    "gesponsord",
    "reklam",
    "реклама",
    "продвигается",
    "promowane",
    "iklan",
    "โฆษณา",
    "quảng cáo",
    "إعلان",
    "مُروَّج"
  ]);

  // Prefix / pattern matches for "Promoted by X" / "由 X 推广"
  const PROMOTED_TEXT_PATTERNS = [
    /^promoted\s+by\b/i,
    /^promoted\b/i,
    /^由.+推广$/,
    /^由.+推廣$/,
    /^.+によるプロモーション$/,
    /^.+님이\s*프로모션함$/,
    /^promocionado\s+por\b/i,
    /^sponsorisé\s+par\b/i,
    /^gesponsert\s+von\b/i,
    /^promovido\s+por\b/i
  ];

  // X's classic promoted arrow-in-box SVG path prefix
  const PROMOTED_SVG_PATH_SNIPPET = "M19.498 3h-15c-1.381 0-2.5 1.12-2.5 2.5v13";

  // Ad disclosure link hosts/paths
  const AD_LINK_PATTERN = /(?:^https?:\/\/(?:ads|business)\.(?:x|twitter)\.com|\/i\/ads\b|help\.(?:x|twitter)\.com\/.*(?:x-ads|twitter-ads|promoted))/i;

  function normalizeText(text) {
    return (text || "").replace(/\s+/g, " ").trim();
  }

  function isAdLabelText(rawText) {
    const text = normalizeText(rawText);
    if (!text || text.length > 60) return false;
    if (EXACT_AD_LABELS.has(text.toLowerCase())) return true;
    return PROMOTED_TEXT_PATTERNS.some((re) => re.test(text));
  }

  function isInsideExcludedContent(el, rootEl) {
    const Dom = root.XEDom;
    if (Dom) return Dom.isUserContent(el, rootEl);
    let cur = el;
    while (cur && cur !== rootEl) {
      const testId = cur.getAttribute ? cur.getAttribute("data-testid") : null;
      if (
        testId === "tweetText" ||
        testId === "User-Name" ||
        testId === "card.wrapper" ||
        testId === "UserDescription"
      ) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  // New x-web app renders icons as <use href="#icon-..."> sprites or data-icon attributes.
  const PROMOTED_ICON_SELECTOR = 'use[href*="promoted" i], [data-icon*="promoted" i]';

  function hasPromotedSvg(container) {
    const paths = container.querySelectorAll("svg path");
    for (let i = 0; i < paths.length; i++) {
      const d = paths[i].getAttribute("d") || "";
      if (d.startsWith(PROMOTED_SVG_PATH_SNIPPET)) {
        if (!isInsideExcludedContent(paths[i], container)) {
          return true;
        }
      }
    }
    const icons = container.querySelectorAll(PROMOTED_ICON_SELECTOR);
    for (let i = 0; i < icons.length; i++) {
      if (!isInsideExcludedContent(icons[i], container)) return true;
    }
    return false;
  }

  // Leaf text nodes that could hold an ad badge: legacy uses <span>, the new app also uses bare <div>.
  function hasAdLabel(container, skipUserContent) {
    const els = container.querySelectorAll("span, div");
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el.childElementCount > 0) continue;
      if (skipUserContent && isInsideExcludedContent(el, container)) continue;
      if (isAdLabelText(el.textContent)) return true;
    }
    return false;
  }

  /**
   * Determine if an article[data-testid="tweet"] is a promoted post/ad.
   */
  function isPromotedTweet(article) {
    if (!article) return false;

    // 1. Structural check: promoted tweets are wrapped inside a placementTracking ancestor
    //    (checking ancestor prevents false positives on regular tweets containing video players)
    if (typeof article.closest === "function") {
      const cell = article.closest('[data-testid="cellInnerDiv"]');
      const placement = article.closest('[data-testid="placementTracking"]');
      if (placement && (!cell || cell.contains(placement))) {
        return true;
      }
    }

    // 2. SVG icon check
    if (hasPromotedSvg(article)) {
      return true;
    }

    // 3. Ad badge text check (e.g., "Ad", "广告", "プロモーション", "Promoted by ...")
    if (hasAdLabel(article, true)) {
      return true;
    }

    // 4. Ad disclosure links outside tweet text
    const links = article.querySelectorAll("a[href]");
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      if (isInsideExcludedContent(link, article)) continue;
      const href = link.getAttribute("href") || "";
      if (AD_LINK_PATTERN.test(href)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Determine if a [data-testid="trend"] element is a promoted trend.
   */
  function isPromotedTrend(trendEl) {
    if (!trendEl) return false;
    if (hasPromotedSvg(trendEl)) return true;
    return hasAdLabel(trendEl, false);
  }

  /**
   * Determine if a [data-testid="UserCell"] element is a promoted account.
   */
  function isPromotedUserCell(userCell) {
    if (!userCell) return false;
    if (hasPromotedSvg(userCell)) return true;
    return hasAdLabel(userCell, true);
  }

  /**
   * Determine if an aside / card is an X Premium / Subscribe upsell banner.
   */
  function isPremiumUpsell(asideEl) {
    if (!asideEl) return false;
    const heading = asideEl.querySelector("h2, h3");
    const label = (
      (asideEl.getAttribute("aria-label") || "") +
      " " +
      (heading ? heading.textContent || "" : "")
    ).toLowerCase();
    if (
      label.includes("subscribe to premium") ||
      label.includes("premium") ||
      label.includes("订阅") ||
      label.includes("訂閱")
    ) {
      if (asideEl.querySelector('a[href*="/i/premium_sign_up"]')) {
        return true;
      }
    }
    return false;
  }

  const api = {
    EXACT_AD_LABELS,
    isAdLabelText,
    isPromotedTweet,
    isPromotedTrend,
    isPromotedUserCell,
    isPremiumUpsell
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.XAdDetector = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
