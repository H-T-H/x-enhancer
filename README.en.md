# X Enhancer

[简体中文](README.md) | English

A lightweight Chrome extension (Manifest V3) that enhances **X (x.com / twitter.com)** with modular **Ad Blocking** and **One-Click User Blocking** in one unified dark-themed popup.

## Features

### 1. Ad Blocker
- **Promoted Tweets**: Hides sponsored/ad posts in timelines, replies, and search results without breaking React's virtualized DOM recycling.
- **Promoted Trends**: Removes sponsored items in Explore and sidebar Trends.
- **Who to Follow Ads**: Hides promoted accounts in recommendations and search.
- **Premium Upsell (Optional)**: Hides sidebar *Subscribe to Premium* cards.
- **Hide "Ask Grok" Button (Optional, off by default)**: Hides the Grok "Explain this post" icon on every tweet, independent of the ad-blocker master toggle.
- **Hide "Who to follow" Card (Optional, off by default)**: Hides the entire "Who to follow / You might like" sidebar card, independent of the ad-blocker master toggle.
- **Live Counters**: Per-page badge counter and cumulative blocked count.

### 2. Quick Block
- **One-Click Block Button**: Inserts a clean block button directly beside the top-right `…` caret menu on every tweet (waits for the caret to mount so it never jumps position).
- **Instant Collapse & Undo**: Blocks the author via X's web API, collapses all visible tweets by that user, and shows an inline **Undo** bar.
- **Live Toggle & Confirmation**: Show/hide the block button in real time from the popup, with an optional confirmation dialog to prevent misclicks.
- **Recent Block History**: View and clear recently blocked accounts inside the popup.

## Old and New X Web App

Since November 2026, X has been moving signed-in users to a rebuilt web app country by country (`<html>` carries `data-app-version`, and the page no longer has any `data-testid` hooks). The same account can get different versions on different devices or networks. `src/dom.js` adapts the extension to both versions automatically.

## Installation (Developer Mode)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/H-T-H/x-enhancer.git
   ```
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `x-enhancer` folder.

## Project Structure

```
x-enhancer/
├── manifest.json          # Chrome Extension Manifest V3
├── icons/                 # Extension icons (16 / 48 / 128)
├── popup/
│   ├── popup.html         # Unified tabbed popup UI
│   ├── popup.css          # X dark-theme styling
│   └── popup.js           # Settings, stats & block history logic
└── src/
    ├── background.js      # Service worker (settings defaults, badge & stats)
    ├── dom.js             # DOM adapter for the old and new X web apps
    ├── ad-detector.js     # Ad heuristics (tweets, trends, accounts, upsells)
    ├── ad-blocker.js      # Safe DOM hiding & MutationObserver
    ├── quick-block.js     # Caret-anchored block button & X API integration
    └── content.css        # Shared content styles
```

## License

MIT
