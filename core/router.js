/**
 * 统一教学框架 · SPA路由器
 * 基于 hash 的单页应用路由，支持页面切换动画和生命周期
 */

const Router = {
  _routes: {},       // { pageId: { render: fn, init: fn, destroy: fn } }
  _currentPage: null,
  _container: null,
  _onNavigate: [],   // 导航回调

  /**
   * 初始化路由器
   * @param {HTMLElement} container - 页面内容挂载容器
   */
  init(container) {
    this._container = container;
    window.addEventListener('hashchange', () => this._handleRoute());
  },

  /**
   * 注册页面
   * @param {string} pageId
   * @param {object} handlers - { render(), init(), destroy() }
   */
  register(pageId, handlers) {
    this._routes[pageId] = handlers;
  },

  /**
   * 导航到指定页面
   * @param {string} pageId
   * @param {object} [params] - 传递给页面的参数
   */
  navigate(pageId, params = {}) {
    const query = Object.keys(params).length
      ? '?' + new URLSearchParams(params).toString()
      : '';
    window.location.hash = `#/${pageId}${query}`;
  },

  /**
   * 添加导航监听
   */
  onNavigate(callback) {
    this._onNavigate.push(callback);
  },

  /**
   * 处理路由变化
   */
  async _handleRoute() {
    const hash = window.location.hash.slice(1) || '/';
    const [path, queryStr] = hash.split('?');
    const pageId = path.replace(/^\//, '') || 'home';
    const params = queryStr ? Object.fromEntries(new URLSearchParams(queryStr)) : {};

    // 销毁当前页面
    if (this._currentPage && this._routes[this._currentPage]?.destroy) {
      try { this._routes[this._currentPage].destroy(); } catch (e) { console.warn('Page destroy error:', e); }
    }

    // 加载新页面
    const route = this._routes[pageId];
    if (!route) {
      this._container.innerHTML = `<div class="p-md text-dim">页面未找到: ${pageId}</div>`;
      return;
    }

    // 渲染
    if (route.render) {
      const html = await route.render(params);
      if (typeof html === 'string') {
        this._container.innerHTML = html;
      }
    }

    // 初始化
    if (route.init) {
      try { await route.init(params); } catch (e) { console.error('Page init error:', e); }
    }

    this._currentPage = pageId;

    // 触发回调
    this._onNavigate.forEach(fn => {
      try { fn(pageId, params); } catch (e) { console.warn('Navigate callback error:', e); }
    });
  },

  /**
   * 启动路由（处理初始hash）
   */
  start() {
    this._handleRoute();
  },

  /**
   * 获取当前页面ID
   */
  get currentPage() {
    return this._currentPage;
  },

  /**
   * 解析当前URL参数
   */
  get currentParams() {
    const hash = window.location.hash.slice(1) || '/';
    const [, queryStr] = hash.split('?');
    return queryStr ? Object.fromEntries(new URLSearchParams(queryStr)) : {};
  },
};

window.Router = Router;
