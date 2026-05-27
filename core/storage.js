/**
 * 统一教学框架 · 本地存储 + 后端同步
 * 封装 localStorage，提供科目隔离和后端同步能力
 */

const Storage = {
  _prefix: 'utf_', // unified teaching framework prefix
  _serverURL: null,

  /**
   * 配置存储
   * @param {string} serverURL - 后端地址
   */
  configure(serverURL) {
    this._serverURL = serverURL;
  },

  /**
   * 保存数据到localStorage
   * @param {string} key
   * @param {*} value
   * @param {string} [subject] - 科目ID，用于隔离不同科目数据
   */
  set(key, value, subject = null) {
    const fullKey = subject ? `${this._prefix}${subject}_${key}` : `${this._prefix}${key}`;
    try {
      localStorage.setItem(fullKey, JSON.stringify(value));
    } catch (e) {
      console.warn('Storage.set failed:', e);
    }
  },

  /**
   * 读取数据
   * @param {string} key
   * @param {*} defaultValue
   * @param {string} [subject]
   * @returns {*}
   */
  get(key, defaultValue = null, subject = null) {
    const fullKey = subject ? `${this._prefix}${subject}_${key}` : `${this._prefix}${key}`;
    try {
      const raw = localStorage.getItem(fullKey);
      return raw ? JSON.parse(raw) : defaultValue;
    } catch (e) {
      return defaultValue;
    }
  },

  /**
   * 删除数据
   */
  remove(key, subject = null) {
    const fullKey = subject ? `${this._prefix}${subject}_${key}` : `${this._prefix}${key}`;
    localStorage.removeItem(fullKey);
  },

  /**
   * 获取某科目的所有key
   */
  keys(subject = null) {
    const prefix = subject ? `${this._prefix}${subject}_` : this._prefix;
    const result = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        result.push(k.slice(prefix.length));
      }
    }
    return result;
  },

  /**
   * 清除某科目的所有数据
   */
  clearSubject(subject) {
    const keys = this.keys(subject);
    keys.forEach(k => this.remove(k, subject));
  },

  /**
   * 同步数据到后端（如果可用）
   */
  async sync(endpoint, data) {
    if (!this._serverURL) return null;
    try {
      const res = await fetch(`${this._serverURL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) return await res.json();
    } catch (e) {
      // 后端不可用，静默失败
    }
    return null;
  },

  /**
   * 从后端拉取数据
   */
  async fetch(endpoint) {
    if (!this._serverURL) return null;
    try {
      const res = await fetch(`${this._serverURL}${endpoint}`);
      if (res.ok) return await res.json();
    } catch (e) {
      // 后端不可用
    }
    return null;
  },
};

window.Storage = Storage;
