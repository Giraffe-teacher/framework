/**
 * DragonLearn Framework · Core Module
 * 事件总线 + 配置管理 + 模块加载器
 * 
 * 用法:
 *   <script src="framework/web/js/core.js"></script>
 *   <script>
 *     DragonLearn.loadManifest('./manifest.json').then(() => { ... });
 *   </script>
 */

window.DragonLearn = (function() {
  'use strict';

  // ==================== EventBus ====================
  class EventBus {
    constructor() { this._handlers = {}; }
    
    on(event, handler) {
      (this._handlers[event] = this._handlers[event] || []).push(handler);
      return () => this.off(event, handler);
    }
    
    off(event, handler) {
      const list = this._handlers[event];
      if (!list) return;
      this._handlers[event] = list.filter(h => h !== handler);
    }
    
    emit(event, data) {
      const list = this._handlers[event];
      if (list) list.forEach(h => { try { h(data); } catch(e) { console.error(`[EventBus] Error in ${event}:`, e); } });
      // 通配符监听
      const all = this._handlers['*'];
      if (all) all.forEach(h => { try { h(event, data); } catch(e) {} });
    }
    
    once(event, handler) {
      const wrapper = (data) => { this.off(event, wrapper); handler(data); };
      this.on(event, wrapper);
      return wrapper;
    }
  }

  // ==================== Config ====================
  class Config {
    constructor() {
      this._data = {};
      this._serverUrl = '';
      this._pluginId = '';
    }
    
    load(manifest) {
      this._data = manifest;
      this._pluginId = manifest.id || 'unknown';
      // 优先环境变量，其次 manifest 中配置
      const envPort = this._data.server?.port;
      this._serverUrl = this._data.server?.url || `http://localhost:${envPort || 8765}`;
    }
    
    get(key) {
      return key.split('.').reduce((o, k) => o && o[k], this._data);
    }
    
    set(key, value) {
      const keys = key.split('.');
      let obj = this._data;
      for (let i = 0; i < keys.length - 1; i++) {
        obj = obj[keys[i]] = obj[keys[i]] || {};
      }
      obj[keys[keys.length - 1]] = value;
    }
    
    get pluginId() { return this._pluginId; }
    get pluginName() { return this._data.name || ''; }
    get serverUrl() { return this._serverUrl; }
    get codeLanguage() { return this._data.code_language || 'python'; }
    get executionMode() { return this._data.execution?.mode || 'pyodide'; }
    get scenarios() { return this._data.scenarios || []; }
    get ranks() { return this._data.ranks || []; }
    get achievements() { return this._data.achievements || []; }
    get aiConfig() { return this._data.ai || {}; }
    get knowledgeGraphFile() { return this._data.knowledge_graph_file || ''; }
  }

  // ==================== Version & Utils ====================
  const VERSION = '1.0.0';
  
  function uuid() {
    return typeof crypto !== 'undefined' && crypto.randomUUID 
      ? crypto.randomUUID() 
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  }

  function debounce(fn, ms = 300) {
    let timer;
    return function(...args) { clearTimeout(timer); timer = setTimeout(() => fn.apply(this, args), ms); };
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  }

  return {
    EventBus: new EventBus(),
    Config: new Config(),
    VERSION,
    uuid,
    debounce,
    formatDate,
  };
})();
