/**
 * DragonLearn Framework · UI Components
 * 通用 UI 组件：Toast 通知、Modal 对话框、Tabs 标签页、Badge、Spinner
 * 
 * 用法:
 *   DragonLearn.UI.toast('操作成功', 'success');
 *   DragonLearn.UI.modal({ title: '提示', content: '确定提交？', onConfirm: () => {...} });
 */

DragonLearn.UI = (function() {

  // ==================== Toast ====================
  function toast(message, type = 'info', duration = 3000) {
    const container = document.getElementById('toastContainer') || _ensureToastContainer();
    const el = document.createElement('div');
    el.className = `dl-toast dl-toast-${type}`;
    el.innerHTML = message;
    container.appendChild(el);
    
    // 动画入场
    requestAnimationFrame(() => el.classList.add('dl-toast-show'));
    
    setTimeout(() => {
      el.classList.remove('dl-toast-show');
      el.classList.add('dl-toast-hide');
      setTimeout(() => el.remove(), 300);
    }, duration);
  }

  function _ensureToastContainer() {
    const c = document.createElement('div');
    c.id = 'toastContainer';
    c.className = 'dl-toast-container';
    document.body.appendChild(c);
    return c;
  }

  // Toast 事件监听（框架内部使用）
  DragonLearn.EventBus.on('ui:toast', (data) => {
    toast(data.message, data.type, data.duration);
  });

  // ==================== Modal ====================
  function modal(opts = {}) {
    const id = 'dl-modal-' + Date.now();
    const overlay = document.createElement('div');
    overlay.className = 'dl-modal-overlay';
    overlay.id = id;
    
    overlay.innerHTML = `
      <div class="dl-modal">
        <div class="dl-modal-header">
          <h3>${opts.title || '提示'}</h3>
          <button class="dl-modal-close" onclick="DragonLearn.UI.closeModal('${id}')">&times;</button>
        </div>
        <div class="dl-modal-body">${opts.content || ''}</div>
        <div class="dl-modal-footer">
          ${opts.cancelText !== false ? `<button class="dl-btn dl-btn-ghost" onclick="DragonLearn.UI.closeModal('${id}')">${opts.cancelText || '取消'}</button>` : ''}
          ${opts.confirmText !== false ? `<button class="dl-btn dl-btn-primary" id="${id}-confirm">${opts.confirmText || '确定'}</button>` : ''}
        </div>
      </div>
    `;
    
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('dl-modal-show'));
    
    if (opts.onConfirm) {
      document.getElementById(`${id}-confirm`).addEventListener('click', () => {
        opts.onConfirm();
        closeModal(id);
      });
    }
    
    // 点击遮罩关闭
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal(id);
    });
    
    return id;
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('dl-modal-show');
    el.classList.add('dl-modal-hide');
    setTimeout(() => el.remove(), 300);
  }

  // ==================== Confirm ====================
  function confirm(message, opts = {}) {
    return new Promise((resolve) => {
      modal({
        title: opts.title || '确认操作',
        content: `<p>${message}</p>`,
        confirmText: opts.confirmText || '确定',
        cancelText: opts.cancelText || '取消',
        onConfirm: () => resolve(true),
      });
    });
  }

  // ==================== Loading Overlay ====================
  function showLoading(message = '加载中...') {
    const id = 'dl-loading';
    if (document.getElementById(id)) return;
    const el = document.createElement('div');
    el.id = id;
    el.className = 'dl-loading-overlay';
    el.innerHTML = `
      <div class="dl-loading-box">
        <div class="dl-spinner"></div>
        <p>${message}</p>
      </div>
    `;
    document.body.appendChild(el);
  }

  function hideLoading() {
    const el = document.getElementById('dl-loading');
    if (el) el.remove();
  }

  // ==================== Badge ====================
  function badge(text, type = 'default') {
    const types = {
      default: 'dl-badge',
      cyan: 'dl-badge dl-badge-cyan',
      purple: 'dl-badge dl-badge-purple',
      success: 'dl-badge dl-badge-success',
      warning: 'dl-badge dl-badge-warning',
      danger: 'dl-badge dl-badge-danger',
    };
    return `<span class="${types[type] || types.default}">${text}</span>`;
  }

  // ==================== Score Bar ====================
  function scoreBar(score, maxScore = 100) {
    const pct = Math.min(100, Math.max(0, (score / maxScore) * 100));
    const color = pct >= 80 ? 'var(--success)' : pct >= 60 ? 'var(--warning)' : 'var(--danger)';
    return `<div class="dl-score-bar">
      <div class="dl-score-fill" style="width:${pct}%;background:${color}"></div>
      <span class="dl-score-text">${score}/${maxScore}</span>
    </div>`;
  }

  // ==================== Empty State ====================
  function emptyState(icon, title, desc) {
    return `<div class="dl-empty">
      <div class="dl-empty-icon">${icon || '📭'}</div>
      <div class="dl-empty-title">${title || '暂无数据'}</div>
      <div class="dl-empty-desc">${desc || ''}</div>
    </div>`;
  }

  return {
    toast,
    modal,
    closeModal,
    confirm,
    showLoading,
    hideLoading,
    badge,
    scoreBar,
    emptyState,
  };
})();
