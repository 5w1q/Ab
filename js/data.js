/**
 * 各部门工具导航数据
 * 每个部门包含多个分类，每个分类包含多个工具链接
 *
 * 工具对象字段：
 * - name, desc, url, icon：必填（外链用完整 url；占位用 "#"）
 * - kind（可选）："hub_app" = 自有子应用入口（与 apps-registry / appId 对齐）
 * - appId（可选）：与后端 server/apps-registry.js 中 key 一致，供计费与 try-consume
 * - entryUrl：kind 为 hub_app 时的实际跳转地址（子应用公网 URL，如 https://market.yourdomain.com）
 *
 * 图标使用 Font Awesome 类名，参考：https://fontawesome.com/icons
 */

const isLocalHost =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
const VIDEO_DOWNLOADER_ENTRY_URL = isLocalHost
  ? "http://localhost:5173/"
  : "https://video.sayhi-ab.asia/";

const departments = [
  {
    id: "admin",
    name: "行政部",
    icon: "fa-solid fa-building",
    color: "#4f6df5",
    categories: [],
  },
  {
    id: "hr",
    name: "人事部",
    icon: "fa-solid fa-users",
    color: "#e8703a",
    categories: [],
  },
  {
    id: "supply",
    name: "供应链",
    icon: "fa-solid fa-truck",
    color: "#2eab76",
    categories: [],
  },
  {
    id: "ai",
    name: "AI 部",
    icon: "fa-solid fa-microchip",
    color: "#8b5cf6",
    categories: [],
  },
  {
    id: "operation",
    name: "运营中心",
    icon: "fa-solid fa-chart-pie",
    color: "#f59e0b",
    categories: [
      {
        name: "数据分析",
        tools: [
          {
            name: "万能视频下载",
            desc: "在线视频解析与下载（video-downloader）",
            kind: "hub_app",
            appId: "video-downloader",
            entryUrl: VIDEO_DOWNLOADER_ENTRY_URL,
            url: "#",
            icon: "fa-solid fa-download",
          },
          {
            name: "抖音博主主页链接获取",
            desc: "提取抖音博主主页链接（textloading）",
            kind: "hub_app",
            appId: "textloading",
            entryUrl: "http://localhost:5174/",
            url: "#",
            icon: "fa-solid fa-link",
          },
        ]
      },
    ]
  },
  {
    id: "finance",
    name: "财务部",
    icon: "fa-solid fa-coins",
    color: "#10b981",
    categories: [
      {
        name: "数据处理",
        tools: [
          {
            name: "数据处理",
            desc: "数据清洗与分析",
            kind: "hub_app",
            appId: "data-processing",
            entryUrl: "http://localhost:5177/",
            url: "#",
            icon: "fa-solid fa-table-cells",
          },
        ]
      },
    ],
  },
  {
    id: "product",
    name: "产品研发部",
    icon: "fa-solid fa-code",
    color: "#3b82f6",
    categories: [
      {
        name: "平台子应用",
        tools: [
          {
            name: "市场调研",
            desc: "MarketPulse AI — 市场研究与分析子应用（app.sayhi-ab.asia，10积分/次）",
            kind: "hub_app",
            appId: "market-pulse",
            entryUrl: "http://localhost:5175/ui/",
            url: "#",
            icon: "fa-solid fa-chart-line",
          },
          {
            name: "AI出图",
            desc: "图像生成",
            kind: "hub_app",
            appId: "ai-image",
            entryUrl: "http://localhost:5176/",
            url: "#",
            icon: "fa-solid fa-image",
          },
        ]
      }
    ]
  }
];
