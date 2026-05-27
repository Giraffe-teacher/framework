/**
 * 统一教学框架 · 游戏状态管理
 * 管理玩家数据、进度、成就，支持多科目隔离
 */

const GameState = {
  // 当前活跃科目ID
  _activeSubject: null,

  // 玩家数据
  player: {
    studentId: '',
    name: '',
    rank: '见习工程师',
    level: 1,
    exp: 0,
    expToNext: 100,
    joinDate: '',
  },

  // 职业进阶阈值（通用，科目可扩展）
  rankThresholds: [
    { level: 1,  rank: '见习工程师', expNeeded: 0 },
    { level: 5,  rank: '见习工程师', expNeeded: 400 },
    { level: 6,  rank: '初级工程师', expNeeded: 500 },
    { level: 10, rank: '初级工程师', expNeeded: 1400 },
    { level: 11, rank: '中级工程师', expNeeded: 1500 },
    { level: 15, rank: '中级工程师', expNeeded: 3400 },
    { level: 16, rank: '高级工程师', expNeeded: 3500 },
    { level: 20, rank: '高级工程师', expNeeded: 6400 },
    { level: 21, rank: '专家工程师', expNeeded: 6500 },
  ],

  // 关卡进度
  progress: {
    completedMissions: [],  // [{id, score, code, feedback, timestamp}]
    totalAttempts: 0,
    totalSuccesses: 0,
    aiHelpCount: 0,
    errorHistory: [],
    weakPoints: [],
  },

  // 成就
  achievements: [],

  // AI对话历史
  chatHistory: [],

  // 当前任务状态
  currentMission: null,
  currentCode: '',

  // 会话信息
  session: {
    id: '',
    startTime: null,
    subjectId: null,
  },

  // ===== 初始化 =====

  /**
   * 初始化游戏状态
   * @param {string} studentId - 学生ID
   * @param {string} subjectId - 科目ID
   */
  init(studentId, subjectId) {
    this.player.studentId = studentId || 'anonymous';
    this._activeSubject = subjectId;
    this.session.id = this._generateUUID();
    this.session.startTime = new Date().toISOString();
    this.session.subjectId = subjectId;

    if (!this.player.joinDate) {
      this.player.joinDate = new Date().toISOString().split('T')[0];
    }

    this._load();
    this.updateUI();
  },

  // ===== 持久化 =====

  _storageKey() {
    return `player_${this.player.studentId}`;
  },

  _load() {
    const data = Storage.get(this._storageKey(), null, this._activeSubject);
    if (data) {
      if (data.player) Object.assign(this.player, data.player);
      if (data.progress) Object.assign(this.progress, data.progress);
      if (data.achievements) this.achievements = data.achievements;
      if (data.chatHistory) this.chatHistory = data.chatHistory;
    }
  },

  save() {
    const data = {
      player: this.player,
      progress: this.progress,
      achievements: this.achievements,
      chatHistory: this.chatHistory.slice(-200),
    };
    Storage.set(this._storageKey(), data, this._activeSubject);
  },

  // ===== 经验值与等级 =====

  addExp(amount) {
    this.player.exp += amount;
    this._checkLevelUp();
    this.save();
    this.updateUI();
  },

  _checkLevelUp() {
    const oldRank = this.player.rank;
    const sorted = [...this.rankThresholds].reverse();
    for (const thresh of sorted) {
      if (this.player.exp >= thresh.expNeeded) {
        this.player.level = thresh.level;
        this.player.rank = thresh.rank;
        break;
      }
    }
    const nextThresh = this.rankThresholds.find(t => t.expNeeded > this.player.exp);
    if (nextThresh) this.player.expToNext = nextThresh.expNeeded;

    if (oldRank !== this.player.rank) {
      this.notify(` 晋升！你已成为 <span class="text-cyan">${this.player.rank}</span>！`, 'success');
    }
  },

  // ===== 任务记录 =====

  completeMission(missionId, score, code, feedback) {
    this.progress.completedMissions.push({
      id: missionId,
      score,
      code,
      feedback,
      timestamp: new Date().toISOString(),
    });
    this.progress.totalSuccesses++;
    this.addExp(Math.round(score * 2));
    this._checkAchievements(missionId, score);
    this.save();
  },

  failAttempt(missionId, errors) {
    this.progress.totalAttempts++;
    if (errors && errors.length > 0) {
      this.progress.errorHistory.push(...errors);
    }
    this.save();
  },

  // ===== 成就系统 =====

  /**
   * 注册成就定义
   * @param {Array} defs - [{id, name, desc, icon, type}]
   */
  registerAchievements(defs) {
    if (!this._achievementDB) this._achievementDB = [];
    this._achievementDB.push(...defs);
  },

  unlockAchievement(id) {
    if (this.achievements.find(a => a.id === id)) return false;
    const ach = (this._achievementDB || []).find(a => a.id === id);
    if (!ach) return false;
    this.achievements.push({ id, unlockedAt: new Date().toISOString() });
    this.notify(` 成就解锁：${ach.name}`, 'success');
    this.save();
    return true;
  },

  _checkAchievements(missionId, score) {
    // 通用成就检查
    if (this.progress.completedMissions.length === 1) {
      this.unlockAchievement('first_blood');
    }
    if (this.progress.completedMissions.length >= 10) {
      this.unlockAchievement('ten_levels');
    }
    if (score >= 95) {
      this.unlockAchievement('perfect_score');
    }
    // 连续3关高分
    const recent3 = this.progress.completedMissions.slice(-3);
    if (recent3.length === 3 && recent3.every(m => m.score >= 90)) {
      this.unlockAchievement('triple_star');
    }
    // 晚间成就
    const hour = new Date().getHours();
    if (hour >= 22 || hour < 6) {
      this.unlockAchievement('night_owl');
    }
  },

  // ===== AI对话 =====

  addChatMessage(role, content) {
    this.chatHistory.push({ role, content, timestamp: new Date().toISOString() });
    if (this.chatHistory.length > 200) {
      this.chatHistory = this.chatHistory.slice(-200);
    }
    this.save();
  },

  // ===== 通知 =====

  notify(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.3s';
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  },

  // ===== UI更新 =====

  updateUI() {
    const els = {
      statusRank: `${this.player.rank} Lv.${this.player.level}`,
      statusExp: this.player.exp,
      statusCleared: this.progress.completedMissions.length,
    };
    Object.entries(els).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    });
  },

  // ===== 工具 =====

  _generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  },

  reset(subjectId) {
    Storage.remove(this._storageKey(), subjectId || this._activeSubject);
    location.reload();
  },
};

// 通用成就数据库
const CommonAchievements = [
  { id: 'first_blood', name: '初次通关', desc: '完成第一个关卡', icon: ' ', type: 'milestone' },
  { id: 'perfect_score', name: '满分达人', desc: '获得95分以上的评分', icon: ' ', type: 'quality' },
  { id: 'triple_star', name: '三连星', desc: '连续3关获得90分以上', icon: ' ', type: 'quality' },
  { id: 'ten_levels', name: '十关斩将', desc: '累计通关10个关卡', icon: ' ️', type: 'milestone' },
  { id: 'night_owl', name: '夜猫子', desc: '在深夜完成关卡', icon: ' ', type: 'fun' },
];

window.GameState = GameState;
window.CommonAchievements = CommonAchievements;
