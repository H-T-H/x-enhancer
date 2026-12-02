# X Enhancer — X 增强插件

简体中文 | [English](README.en.md)

一款轻量的 Chrome 扩展（Manifest V3），将 **X (x.com / twitter.com)** 的**广告屏蔽**与**一键屏蔽用户**功能集成在统一的深色弹窗中，各模块均可独立开关。

## 功能介绍

### 1. 广告屏蔽（Ad Blocker）
- **信息流推广帖子**：自动隐藏时间线、回复与搜索结果中的推广/广告帖，兼容 X 的 React 虚拟列表回收机制，不影响滚动体验。
- **热门趋势广告**：移除探索页与右侧栏的推广趋势条目。
- **推荐关注广告**：隐藏「推荐关注」与搜索结果中的推广账号。
- **Premium 订阅推广（可选）**：隐藏侧边栏的 *Subscribe to Premium* 卡片。
- **实时统计**：支持本页图标徽标计数与累计屏蔽统计。

### 2. 一键屏蔽（Quick Block）
- **推文旁一键屏蔽按钮**：在每条推文右上角 `…` 菜单左侧直接插入屏蔽按钮（等待 `caret` 节点挂载后再插入，避免位置跳动）。
- **即时折叠与撤销**：直接调用 X 网页接口屏蔽该用户，自动折叠页面上该用户的推文，并提供行内「撤销」按钮。
- **实时开关与防误触**：可在弹窗内实时显示/隐藏屏蔽按钮，支持开启「屏蔽前弹出确认」。
- **最近屏蔽记录**：弹窗内查看与清空最近屏蔽的账号列表。

## 安装方式（开发者模式）

1. 克隆或下载本仓库：
   ```bash
   git clone https://github.com/H-T-H/x-enhancer.git
   ```
2. 打开 Chrome，地址栏输入 `chrome://extensions/`。
3. 打开右上角的 **开发者模式**。
4. 点击 **加载已解压的扩展程序**，选择 `x-enhancer` 文件夹即可。

## 项目结构

```
x-enhancer/
├── manifest.json          # Chrome 扩展清单（Manifest V3）
├── icons/                 # 扩展图标（16 / 48 / 128）
├── popup/
│   ├── popup.html         # 统一分页弹窗界面
│   ├── popup.css          # X 深色主题样式
│   └── popup.js           # 设置开关、统计与屏蔽记录逻辑
└── src/
    ├── background.js      # Service Worker（默认配置、徽标与统计）
    ├── ad-detector.js     # 广告识别规则（推文、趋势、账号、订阅推广）
    ├── ad-blocker.js      # 安全的 DOM 隐藏与 MutationObserver
    ├── quick-block.js     # 基于 caret 锚定的屏蔽按钮与 X 接口调用
    └── content.css        # 共享内容样式
```

## 开源协议

MIT
