/**
 * 统一教学框架 · 代码编辑器组件
 * 封装 textarea，支持行号、快捷键、主题
 */

const CodeEditor = {
  /**
   * 创建代码编辑器HTML
   * @param {object} opts
   * @returns {string} HTML字符串
   */
  createHTML(opts = {}) {
    const { id = 'codeEditor', language = 'python', placeholder = '在此编写代码...', rows = 20 } = opts;
    return `
      <div class="code-editor-wrap">
        <div class="code-editor-header flex items-center justify-between">
          <span class="text-xs text-dim text-mono">${language.toUpperCase()}</span>
          <div class="flex gap-xs">
            <button class="btn btn-sm" onclick="CodeEditor.formatCode('${id}')" title="格式化">  格式化</button>
          </div>
        </div>
        <div class="code-editor-body">
          <div class="line-numbers" id="${id}-lines">1</div>
          <textarea id="${id}" class="code-textarea" spellcheck="false"
            placeholder="${placeholder}" rows="${rows}"></textarea>
        </div>
      </div>
      <style>
        .code-editor-wrap { border: 1px solid var(--border-dim); border-radius: var(--radius-md); overflow: hidden; }
        .code-editor-header { padding: 4px 12px; background: var(--bg-panel); border-bottom: 1px solid var(--border-dim); }
        .code-editor-body { display: flex; background: var(--bg-deep); position: relative; }
        .line-numbers { padding: 12px 8px; text-align: right; font-family: var(--font-mono); font-size: 0.82rem; color: var(--text-dim); line-height: 1.6; user-select: none; min-width: 40px; background: var(--bg-panel); border-right: 1px solid var(--border-dim); overflow: hidden; }
        .code-textarea { flex: 1; padding: 12px; font-family: var(--font-mono); font-size: 0.85rem; line-height: 1.6; background: transparent; border: none; color: var(--text-primary); resize: vertical; outline: none; tab-size: 2; white-space: pre; overflow-wrap: normal; overflow-x: auto; min-height: 300px; }
        .code-textarea:focus { box-shadow: inset 0 0 0 1px var(--cyan-dim); }
      </style>
    `;
  },

  /**
   * 初始化编辑器事件
   * @param {string} editorId
   */
  init(editorId) {
    const textarea = document.getElementById(editorId);
    const lineEl = document.getElementById(editorId + '-lines');
    if (!textarea || !lineEl) return;

    const updateLines = () => {
      const lines = textarea.value.split('\n').length;
      lineEl.innerHTML = Array.from({ length: Math.max(lines, 1) }, (_, i) => i + 1).join('<br>');
    };

    textarea.addEventListener('input', updateLines);
    textarea.addEventListener('scroll', () => {
      lineEl.style.top = -textarea.scrollTop + 'px';
    });

    // Tab键支持
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = textarea.value.substring(0, start) + '  ' + textarea.value.substring(end);
        textarea.selectionStart = textarea.selectionEnd = start + 2;
        updateLines();
      }
    });

    updateLines();
  },

  /**
   * 获取编辑器内容
   */
  getValue(editorId) {
    const el = document.getElementById(editorId);
    return el ? el.value : '';
  },

  /**
   * 设置编辑器内容
   */
  setValue(editorId, value) {
    const el = document.getElementById(editorId);
    if (el) {
      el.value = value;
      el.dispatchEvent(new Event('input'));
    }
  },

  /**
   * 简单格式化（自动缩进）
   */
  formatCode(editorId) {
    const el = document.getElementById(editorId);
    if (!el) return;
    // 基础格式化：清理多余空行
    el.value = el.value.replace(/\n{3,}/g, '\n\n');
    el.dispatchEvent(new Event('input'));
  },
};

window.CodeEditor = CodeEditor;
