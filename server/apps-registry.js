/**
 * 已注册的子应用（供计费 / 主站展示对齐 appId）
 * 新增子应用时在此增加 default_credits_cost 与名称
 */
const { FREE_TRIAL_LIMIT } = require('./constants');

const APPS = {
  'market-pulse': {
    name: '市场调研',
    default_credits_cost: 10,
  },
  'video-downloader': {
    name: '万能视频下载',
    default_credits_cost: 10,
  },
};

function listApps() {
  return Object.entries(APPS).map(([app_id, meta]) => ({
    app_id,
    name: meta.name,
    free_trial_limit: FREE_TRIAL_LIMIT,
    default_credits_cost: meta.default_credits_cost,
  }));
}

function getApp(appId) {
  return APPS[appId] || null;
}

module.exports = {
  listApps,
  getApp,
};
