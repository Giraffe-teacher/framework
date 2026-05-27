/**
 * DragonLearn Framework · GameState Module
 * 玩家状态、等级、成就、进度 — 从两个项目提取的统一实现
 * 
 * 依赖: DragonLearn (core.js)
 * 用法:
 *   DragonLearn.GameState.init({ pluginId: 'embedded-stm32', ranks: [...], achievements: [...] });
 *   DragonLearn.GameState.login('S2024001', '张三');
 */

DragonLearn.GameState = (function() {
  const STORAGE_PREFIX = 'dl_';  // DragonLearn
  
  // 默认状态
  let state = {
    studentId: '',
    name: '',
    rank: '见习',
    level: 1,
    exp: 0,
    skillPoints: 0,
    joinDate: null,
    // 进度
    completedLevels: [],
    totalAttempts: 0,
    totalSuccesses: 0,
    aiHelpCount: 0,
    errorHistory: [],
    weakPoints: [],
    // 成就
    unlockedAchievements: [],
    // AI 对话历史
    chatHistory: [],
  };

  // 插件配置（由 init 注入）
  let pluginRanks = [];
  let pluginAchievements = [];

  function _storageKey() {
    return STORAGE_PREFIX + (DragonLearn.Config.pluginId || 'default') + '_' + (state.studentId || '_guest');
  }

  function _save() {
    try {
      localStorage.setItem(_storageKey(), JSON.stringify({
        ...state,
        chatHistory: state.chatHistory.slice(-200),
        errorHistory: state.errorHistory.slice(-100),
      }));
    } catch(e) { /* quota exceeded */ }
  }

  function _load() {
    try {
      const raw = localStorage.getItem(_storageKey());
      if (raw) {
        const saved = JSON.parse(raw);
        Object.assign(state, saved);
        return true;
      }
    } catch(e) {}
    return false;
  }

  return {
    /**
     * 初始化游戏状态
     * @param {Object} opts - { ranks, achievements }
     */
    init(opts = {}) {
      pluginRanks = opts.ranks || DragonLearn.Config.ranks || [];
      pluginAchievements = opts.achievements || DragonLearn.Config.achievements || [];
      _load();
      DragonLearn.EventBus.emit('gamestate:init', { ...state });
    },

    /** 学生登录 */
    login(studentId, name) {
      state.studentId = studentId;
      state.name = name;
      if (!state.joinDate) state.joinDate = new Date().toISOString().split('T')[0];
      _save();
      DragonLearn.EventBus.emit('gamestate:login', { studentId, name });
    },

    /** 退出登录 */
    logout() {
      _save();
      state = { ...state, studentId: '', name: '' };
      DragonLearn.EventBus.emit('gamestate:logout', {});
    },

    /** 获取当前状态的副本 */
    getState() { return { ...state }; },

    /** 计算当前等级和职称（基于 ranks 配置） */
    computeLevel() {
      if (pluginRanks.length === 0) return { level: state.level, rank: state.rank };
      // ranks 按 expNeeded 降序查找
      const sorted = [...pluginRanks].sort((a, b) => b.exp_needed - a.exp_needed);
      for (const r of sorted) {
        if (state.exp >= r.exp_needed) {
          return { level: r.level, rank: r.rank };
        }
      }
      return { level: sorted[sorted.length - 1]?.level || 1, rank: sorted[sorted.length - 1]?.rank || '见习' };
    },

    /** 获取下一个等级的 EXP 需求 */
    getNextLevel() {
      const sorted = [...pluginRanks].sort((a, b) => a.exp_needed - b.exp_needed);
      const next = sorted.find(r => r.exp_needed > state.exp);
      const prev = [...sorted].reverse().find(r => r.exp_needed <= state.exp);
      return {
        next: next ? next.exp_needed : null,
        prev: prev ? prev.exp_needed : 0,
        progress: next && prev ? ((state.exp - prev.exp_needed) / (next.exp_needed - prev.exp_needed) * 100).toFixed(1) : 100,
      };
    },

    /** 增加经验值 */
    addExp(amount) {
      const oldLevel = this.computeLevel();
      state.exp += amount;
      const newLevel = this.computeLevel();
      _save();
      if (newLevel.level !== oldLevel.level || newLevel.rank !== oldLevel.rank) {
        DragonLearn.EventBus.emit('gamestate:levelup', { old: oldLevel, new: newLevel, expGained: amount });
      }
      DragonLearn.EventBus.emit('gamestate:exp', { amount, total: state.exp });
    },

    /** 记录通关 */
    completeLevel(levelId, score, code, feedback) {
      state.completedLevels.push({
        id: levelId, score, code, feedback,
        timestamp: new Date().toISOString(),
      });
      state.totalSuccesses++;
      this.addExp(score * 2);
      _save();
      DragonLearn.EventBus.emit('gamestate:complete', { id: levelId, score, totalCompleted: state.completedLevels.length });
    },

    /** 记录失败 */
    failAttempt(levelId, errors) {
      state.totalAttempts++;
      if (errors && errors.length > 0) {
        state.errorHistory.push(...errors);
      }
      _save();
      DragonLearn.EventBus.emit('gamestate:fail', { id: levelId, totalAttempts: state.totalAttempts });
    },

    /** 解锁成就 */
    unlockAchievement(id) {
      if (state.unlockedAchievements.find(a => a.id === id)) return false;
      const ach = pluginAchievements.find(a => a.id === id);
      if (!ach) return false;
      state.unlockedAchievements.push({ id, unlockedAt: new Date().toISOString() });
      _save();
      DragonLearn.EventBus.emit('gamestate:achievement', { achievement: ach });
      return true;
    },

    /** 检查成就是否已解锁 */
    hasAchievement(id) {
      return state.unlockedAchievements.some(a => a.id === id);
    },

    /** 添加聊天历史 */
    addChatMessage(role, content) {
      state.chatHistory.push({ role, content, timestamp: new Date().toISOString() });
      if (role === 'user') state.aiHelpCount++;
      _save();
    },

    /** 更新薄弱知识点 */
    updateWeakPoints(points) {
      state.weakPoints = [...new Set(points)];
      _save();
    },

    /** Toast 通知 */
    notify(message, type = 'info') {
      DragonLearn.EventBus.emit('ui:toast', { message, type });
    },

    /** 重置进度（调试用） */
    reset() {
      localStorage.removeItem(_storageKey());
      location.reload();
    },

    /** 更新底部状态栏（如果存在） */
    updateStatusBar() {
      const lv = this.computeLevel();
      const safeSetText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
      safeSetText('statusRank', `${lv.rank} Lv.${lv.level}`);
      safeSetText('statusExp', state.exp);
      safeSetText('statusCleared', state.completedLevels.length);
    },
  };
})();
