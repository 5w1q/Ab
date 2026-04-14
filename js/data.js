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

const departments = [
  {
    id: "admin",
    name: "行政部",
    icon: "fa-solid fa-building",
    color: "#4f6df5",
    categories: [
      {
        name: "日常办公",
        tools: [
          { name: "钉钉", desc: "企业沟通与协同办公平台", url: "https://www.dingtalk.com", icon: "fa-solid fa-comments" },
          { name: "企业微信", desc: "腾讯出品企业通讯工具", url: "https://work.weixin.qq.com", icon: "fa-brands fa-weixin" },
          { name: "飞书", desc: "字节跳动出品一站式协作平台", url: "https://www.feishu.cn", icon: "fa-solid fa-paper-plane" },
          { name: "腾讯会议", desc: "在线视频会议工具", url: "https://meeting.tencent.com", icon: "fa-solid fa-video" },
          { name: "WPS Office", desc: "文档、表格、演示文稿编辑", url: "https://www.wps.cn", icon: "fa-solid fa-file-word" },
        ]
      },
      {
        name: "行政审批",
        tools: [
          { name: "OA 审批系统", desc: "公司内部流程审批平台", url: "#", icon: "fa-solid fa-file-circle-check" },
          { name: "会议室预订", desc: "公司会议室在线预订系统", url: "#", icon: "fa-solid fa-calendar-check" },
          { name: "用车申请", desc: "公务用车申请与调度", url: "#", icon: "fa-solid fa-car" },
          { name: "印章使用申请", desc: "公司印章使用审批流程", url: "#", icon: "fa-solid fa-stamp" },
        ]
      },
      {
        name: "资产与采购",
        tools: [
          { name: "固定资产管理", desc: "公司资产台账与盘点", url: "#", icon: "fa-solid fa-boxes-stacked" },
          { name: "办公用品申购", desc: "办公耗材线上申购平台", url: "#", icon: "fa-solid fa-cart-shopping" },
          { name: "合同管理", desc: "合同签署与归档系统", url: "#", icon: "fa-solid fa-file-contract" },
        ]
      }
    ]
  },
  {
    id: "hr",
    name: "人事部",
    icon: "fa-solid fa-users",
    color: "#e8703a",
    categories: [
      {
        name: "人事管理",
        tools: [
          { name: "HR 系统", desc: "员工档案与人事管理平台", url: "#", icon: "fa-solid fa-id-card" },
          { name: "考勤系统", desc: "员工出勤打卡与统计", url: "#", icon: "fa-solid fa-clock" },
          { name: "薪资管理", desc: "薪酬核算与工资单查询", url: "#", icon: "fa-solid fa-money-bill-wave" },
          { name: "绩效管理", desc: "KPI 考核与评分系统", url: "#", icon: "fa-solid fa-chart-line" },
        ]
      },
      {
        name: "招聘",
        tools: [
          { name: "BOSS 直聘", desc: "招聘平台", url: "https://www.zhipin.com", icon: "fa-solid fa-briefcase" },
          { name: "拉勾招聘", desc: "互联网行业招聘平台", url: "https://www.lagou.com", icon: "fa-solid fa-magnifying-glass" },
          { name: "猎聘", desc: "中高端人才招聘平台", url: "https://www.liepin.com", icon: "fa-solid fa-user-tie" },
          { name: "智联招聘", desc: "综合人才招聘平台", url: "https://www.zhaopin.com", icon: "fa-solid fa-user-plus" },
        ]
      },
      {
        name: "培训与发展",
        tools: [
          { name: "培训管理系统", desc: "内部培训课程与学习平台", url: "#", icon: "fa-solid fa-graduation-cap" },
          { name: "腾讯课堂", desc: "在线视频课程学习", url: "https://ke.qq.com", icon: "fa-solid fa-chalkboard-user" },
          { name: "网易云课堂", desc: "专业技能提升课程", url: "https://study.163.com", icon: "fa-solid fa-book-open" },
        ]
      }
    ]
  },
  {
    id: "supply",
    name: "供应链",
    icon: "fa-solid fa-truck",
    color: "#2eab76",
    categories: [
      {
        name: "采购管理",
        tools: [
          { name: "ERP 系统", desc: "企业资源规划与采购管理", url: "#", icon: "fa-solid fa-industry" },
          { name: "采购申请", desc: "采购需求提交与审批", url: "#", icon: "fa-solid fa-file-invoice" },
          { name: "供应商管理", desc: "供应商信息档案与评级", url: "#", icon: "fa-solid fa-handshake" },
          { name: "比价系统", desc: "多供应商报价比对工具", url: "#", icon: "fa-solid fa-scale-balanced" },
        ]
      },
      {
        name: "仓储物流",
        tools: [
          { name: "库存管理", desc: "仓库库存查询与盘点", url: "#", icon: "fa-solid fa-warehouse" },
          { name: "物流跟踪", desc: "快递与货运状态实时追踪", url: "#", icon: "fa-solid fa-location-dot" },
          { name: "快递 100", desc: "快递单号查询工具", url: "https://www.kuaidi100.com", icon: "fa-solid fa-box" },
          { name: "顺丰速运", desc: "企业物流寄件服务", url: "https://www.sf-express.com", icon: "fa-solid fa-truck-fast" },
        ]
      },
      {
        name: "数据与报表",
        tools: [
          { name: "供应链数据看板", desc: "采购与库存数据可视化", url: "#", icon: "fa-solid fa-chart-bar" },
          { name: "月度采购报告", desc: "采购汇总与分析报表", url: "#", icon: "fa-solid fa-file-chart-column" },
        ]
      }
    ]
  },
  {
    id: "ai",
    name: "AI 部",
    icon: "fa-solid fa-microchip",
    color: "#8b5cf6",
    categories: [
      {
        name: "AI 对话助手",
        tools: [
          { name: "ChatGPT", desc: "OpenAI 出品的 AI 聊天工具", url: "https://chat.openai.com", icon: "fa-solid fa-robot" },
          { name: "Claude", desc: "Anthropic 出品的 AI 助手", url: "https://claude.ai", icon: "fa-solid fa-wand-magic-sparkles" },
          { name: "DeepSeek", desc: "国产高性能 AI 大模型", url: "https://chat.deepseek.com", icon: "fa-solid fa-brain" },
          { name: "豆包", desc: "字节跳动出品 AI 助手", url: "https://www.doubao.com", icon: "fa-solid fa-comment-dots" },
          { name: "Kimi", desc: "月之暗面出品 AI 助手", url: "https://kimi.moonshot.cn", icon: "fa-solid fa-moon" },
        ]
      },
      {
        name: "AI 编程工具",
        tools: [
          { name: "Cursor", desc: "AI 驱动的代码编辑器", url: "https://www.cursor.com", icon: "fa-solid fa-code" },
          { name: "GitHub Copilot", desc: "GitHub AI 代码补全助手", url: "https://github.com/features/copilot", icon: "fa-brands fa-github" },
          { name: "通义灵码", desc: "阿里出品免费 AI 编程工具", url: "https://tongyi.aliyun.com/lingma", icon: "fa-solid fa-terminal" },
        ]
      },
      {
        name: "AI 图像与视频",
        tools: [
          { name: "Midjourney", desc: "AI 图像生成平台", url: "https://www.midjourney.com", icon: "fa-solid fa-image" },
          { name: "即梦 AI", desc: "字节出品 AI 图片和视频创作", url: "https://jimeng.jianying.com", icon: "fa-solid fa-video" },
          { name: "可灵 AI", desc: "快手出品 AI 视频生成", url: "https://klingai.kuaishou.com", icon: "fa-solid fa-film" },
          { name: "LiblibAI", desc: "AI 图像创作平台", url: "https://www.liblib.art", icon: "fa-solid fa-palette" },
        ]
      },
      {
        name: "AI 开发平台",
        tools: [
          { name: "扣子 Coze", desc: "AI 智能体搭建平台", url: "https://www.coze.cn", icon: "fa-solid fa-puzzle-piece" },
          { name: "阿里云百炼", desc: "大模型 API 与应用开发平台", url: "https://bailian.aliyun.com", icon: "fa-solid fa-cloud" },
          { name: "Dify", desc: "开源生成式 AI 应用开发平台", url: "https://dify.ai", icon: "fa-solid fa-layer-group" },
          { name: "OpenRouter", desc: "AI 模型 API 聚合平台", url: "https://openrouter.ai", icon: "fa-solid fa-right-left" },
        ]
      }
    ]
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
          { name: "万能视频下载", desc: "在线视频解析与下载（video.sayhi-ab.asia）", url: "https://video.sayhi-ab.asia/", icon: "fa-solid fa-download" },
          { name: "百度统计", desc: "网站流量与用户行为分析", url: "https://tongji.baidu.com", icon: "fa-solid fa-chart-line" },
          { name: "Google Analytics", desc: "网站数据分析平台", url: "https://analytics.google.com", icon: "fa-brands fa-google" },
          { name: "神策数据", desc: "用户行为分析与用户运营", url: "https://www.sensorsdata.cn", icon: "fa-solid fa-magnifying-glass-chart" },
        ]
      },
      {
        name: "内容运营",
        tools: [
          { name: "微信公众号", desc: "公众号文章编辑与发布", url: "https://mp.weixin.qq.com", icon: "fa-brands fa-weixin" },
          { name: "抖音创作者平台", desc: "抖音视频发布与数据管理", url: "https://creator.douyin.com", icon: "fa-solid fa-music" },
          { name: "小红书企业号", desc: "小红书品牌内容运营", url: "https://business.xiaohongshu.com", icon: "fa-solid fa-bookmark" },
          { name: "稿定设计", desc: "在线图片设计与素材工具", url: "https://www.gaoding.com", icon: "fa-solid fa-pen-ruler" },
        ]
      },
      {
        name: "用户运营",
        tools: [
          { name: "CRM 系统", desc: "客户关系管理与跟进", url: "#", icon: "fa-solid fa-users-gear" },
          { name: "活动管理", desc: "营销活动策划与跟踪", url: "#", icon: "fa-solid fa-bullhorn" },
          { name: "问卷星", desc: "在线问卷与用户调研", url: "https://www.wjx.cn", icon: "fa-solid fa-clipboard-list" },
        ]
      }
    ]
  },
  {
    id: "finance",
    name: "财务部",
    icon: "fa-solid fa-coins",
    color: "#10b981",
    categories: [
      {
        name: "财务核心系统",
        tools: [
          { name: "财务管理系统", desc: "公司账务核算与财务报表", url: "#", icon: "fa-solid fa-calculator" },
          { name: "报销系统", desc: "员工费用报销申请与审批", url: "#", icon: "fa-solid fa-receipt" },
          { name: "发票管理", desc: "发票开具、认证与归档", url: "#", icon: "fa-solid fa-file-invoice-dollar" },
          { name: "预算管理", desc: "年度预算制定与执行监控", url: "#", icon: "fa-solid fa-piggy-bank" },
        ]
      },
      {
        name: "税务与合规",
        tools: [
          { name: "电子税务局", desc: "税务申报与缴费平台", url: "https://etax.chinatax.gov.cn", icon: "fa-solid fa-landmark" },
          { name: "社保公积金", desc: "社保与公积金查询管理", url: "#", icon: "fa-solid fa-shield-halved" },
          { name: "企业信用查询", desc: "工商信息与企业资质核验", url: "https://www.qcc.com", icon: "fa-solid fa-building-columns" },
        ]
      },
      {
        name: "银行与支付",
        tools: [
          { name: "企业网银", desc: "公司对公账户网上银行", url: "#", icon: "fa-solid fa-credit-card" },
          { name: "微信支付商户平台", desc: "微信收款与对账管理", url: "https://pay.weixin.qq.com", icon: "fa-brands fa-weixin" },
          { name: "支付宝商家版", desc: "支付宝收款与资金管理", url: "https://b.alipay.com", icon: "fa-solid fa-wallet" },
        ]
      }
    ]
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
            desc: "MarketPulse AI — 市场研究与分析子应用（app.sayhi-ab.asia）",
            kind: "hub_app",
            appId: "market-pulse",
            entryUrl: "https://app.sayhi-ab.asia",
            url: "#",
            icon: "fa-solid fa-chart-line",
          },
          {
            name: "万能视频下载",
            desc: "视频解析与下载子应用（video.sayhi-ab.asia）",
            kind: "hub_app",
            appId: "video-downloader",
            entryUrl: "https://video.sayhi-ab.asia",
            url: "#",
            icon: "fa-solid fa-download",
          },
        ]
      },
      {
        name: "项目管理",
        tools: [
          { name: "Jira", desc: "敏捷项目管理与 Bug 追踪", url: "https://www.atlassian.com/software/jira", icon: "fa-brands fa-jira" },
          { name: "禅道", desc: "国产项目管理与研发协作", url: "https://www.zentao.net", icon: "fa-solid fa-list-check" },
          { name: "Confluence", desc: "团队知识库与文档协作", url: "https://www.atlassian.com/software/confluence", icon: "fa-solid fa-book" },
          { name: "Teambition", desc: "阿里出品项目协作工具", url: "https://www.teambition.com", icon: "fa-solid fa-diagram-project" },
        ]
      },
      {
        name: "设计",
        tools: [
          { name: "Figma", desc: "UI/UX 界面设计与原型工具", url: "https://www.figma.com", icon: "fa-brands fa-figma" },
          { name: "墨刀", desc: "国产原型设计与协作工具", url: "https://modao.cc", icon: "fa-solid fa-pen-nib" },
          { name: "MasterGo", desc: "国产 UI 设计与协作平台", url: "https://mastergo.com", icon: "fa-solid fa-vector-square" },
          { name: "即时设计", desc: "在线 UI 设计协作工具", url: "https://js.design", icon: "fa-solid fa-swatchbook" },
        ]
      },
      {
        name: "开发工具",
        tools: [
          { name: "GitHub", desc: "代码托管与版本控制平台", url: "https://github.com", icon: "fa-brands fa-github" },
          { name: "Gitee", desc: "国产代码托管平台（码云）", url: "https://gitee.com", icon: "fa-solid fa-code-branch" },
          { name: "Postman", desc: "API 接口调试与测试工具", url: "https://www.postman.com", icon: "fa-solid fa-plug" },
          { name: "Apifox", desc: "国产 API 设计与测试平台", url: "https://apifox.com", icon: "fa-solid fa-flask" },
          { name: "Vercel", desc: "前端应用快速部署平台", url: "https://vercel.com", icon: "fa-solid fa-rocket" },
        ]
      },
      {
        name: "测试与监控",
        tools: [
          { name: "测试管理系统", desc: "测试用例与缺陷管理", url: "#", icon: "fa-solid fa-bug" },
          { name: "阿里云监控", desc: "应用性能与服务器监控", url: "https://www.aliyun.com/product/arms", icon: "fa-solid fa-server" },
          { name: "Sentry", desc: "应用错误监控与告警", url: "https://sentry.io", icon: "fa-solid fa-triangle-exclamation" },
        ]
      }
    ]
  }
];
