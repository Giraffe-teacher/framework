/**
 * 统一教学框架 · 学习行为分析追踪
 * 原子事件采集、批量上报、导出
 */

const Analytics = {
  _serverURL: null,
  _eventQueue: [],
  _flushInterval: null,
  _flushSize: 10,
  _maxQueue: 500,
  _sessionId: null,
  _studentId: null,
  _subjectId: null,

  /**
   * 初始化分析模块
   * @param {object} config
   */
  init(config = {}) {
    this._serverURL = config.serverURL || null;
    this._studentId = config.studentId || 'anonymous';
    this._sessionId = config.sessionId || '';
    this._subjectId = config.subjectId || '';

    // 定时批量上报
    if (config.autoFlush !== false) {
      this._flushInterval = setInterval(() => this.flush(), 30000);
    }

    // 页面卸载时强制上报
    window.addEventListener('beforeunload', () => this.flush());
  },

  /**
   * 记录一个行为事件
   * @param {string} eventType - 事件类型
   * @param {object} payload - 事件数据
   */
  track(eventType, payload = {}) {
    const event = {
      event_id: this._uuid(),
      student_id: this._studentId,
      session_id: this._sessionId,
      subject_id: this._subjectId,
      timestamp: new Date().toISOString(),
      event_type: eventType,
      payload,
      client_ts: Date.now(),
    };

    this._eventQueue.push(event);
    if (this._eventQueue.length >= this._flushSize) {
      this.flush();
    }
  },

  /**
   * 批量上报事件到后端
   */
  async flush() {
    if (this._eventQueue.length === 0 || !this._serverURL) return;
    const batch = this._eventQueue.splice(0);
    try {
      const res = await fetch(`${this._serverURL}/api/analytics/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ events: batch }),
      });
      if (!res.ok) {
        // 失败时回填队列
        this._eventQueue.unshift(...batch.slice(0, this._maxQueue - this._eventQueue.length));
      }
    } catch (e) {
      this._eventQueue.unshift(...batch.slice(0, this._maxQueue - this._eventQueue.length));
    }
  },

  /**
   * 记录任务尝试
   */
  async recordAttempt(attemptData) {
    this.track('MISSION_ATTEMPT', attemptData);
    if (this._serverURL) {
      try {
        await fetch(`${this._serverURL}/api/analytics/attempt`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(attemptData),
        });
      } catch {}
    }
  },

  /**
   * 记录AI交互
   */
  async recordAIInteraction(interactionData) {
    this.track('AI_INTERACTION', interactionData);
    if (this._serverURL) {
      try {
        await fetch(`${this._serverURL}/api/analytics/ai-interaction`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(interactionData),
        });
      } catch {}
    }
  },

  /**
   * 获取分析数据（从后端）
   */
  async getDashboard() {
    if (!this._serverURL) return null;
    try {
      const res = await fetch(`${this._serverURL}/api/analytics/dashboard`);
      if (res.ok) return await res.json();
    } catch {}
    return null;
  },

  /**
   * 导出数据
   * @param {'csv'|'json'} format
   */
  async exportData(format = 'csv') {
    if (!this._serverURL) return null;
    try {
      const res = await fetch(`${this._serverURL}/api/analytics/export?format=${format}`);
      if (res.ok) return await res.blob();
    } catch {}
    return null;
  },

  /**
   * 销毁（清理定时器）
   */
  destroy() {
    if (this._flushInterval) {
      clearInterval(this._flushInterval);
      this._flushInterval = null;
    }
    this.flush();
  },

  _uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  },
};

// 事件类型常量
const EventTypes = {
  MISSION_START: 'MISSION_START',
  MISSION_COMPLETE: 'MISSION_COMPLETE',
  CODE_RUN: 'CODE_RUN',
  CODE_SUBMIT: 'CODE_SUBMIT',
  HINT_REQUEST: 'HINT_REQUEST',
  AI_CHAT_SEND: 'AI_CHAT_SEND',
  AI_CHAT_RECEIVE: 'AI_CHAT_RECEIVE',
  AI_EVALUATION: 'AI_EVALUATION',
  SCENARIO_SWITCH: 'SCENARIO_SWITCH',
  ACHIEVEMENT_UNLOCK: 'ACHIEVEMENT_UNLOCK',
  PAGE_NAVIGATE: 'PAGE_NAVIGATE',
  LOGIN: 'LOGIN',
  REPEATED_FAILURE: 'REPEATED_FAILURE',
};

window.Analytics = Analytics;
window.EventTypes = EventTypes;
