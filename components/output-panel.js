/**
 * 统一教学框架 · 输出/分析面板组件
 */

const OutputPanel = {
  /**
   * 创建输出面板HTML
   * @returns {string}
   */
  createHTML() {
    return `
      <div class="output-panel">
        <div class="output-tabs flex gap-xs mb-sm">
          <button class="btn btn-sm btn-primary" data-tab="output" onclick="OutputPanel.switchTab('output')">运行结果</button>
          <button class="btn btn-sm" data-tab="analysis" onclick="OutputPanel.switchTab('analysis')">AI分析</button>
        </div>
        <div id="tabOutput" class="output-content">
          <pre id="outputText" class="output-text text-mono text-sm">等待运行...</pre>
        </div>
        <div id="tabAnalysis" class="output-content" style="display:none">
          <div id="analysisContent" class="analysis-content text-sm text-dim">提交代码后将显示AI分析结果</div>
        </div>
      </div>
      <style>
        .output-panel { background: var(--bg-deep); border: 1px solid var(--border-dim); border-radius: var(--radius-md); padding: var(--gap-md); min-height: 200px; }
        .output-content { max-height: 400px; overflow: auto; }
        .output-text { white-space: pre-wrap; word-break: break-all; margin: 0; padding: var(--gap-sm); background: var(--bg-panel); border-radius: var(--radius-sm); max-height: 350px; overflow: auto; }
        .output-text.error { color: var(--danger); }
        .output-text.success { color: var(--success); }
        .analysis-content { line-height: 1.6; }
        .analysis-content .error-item { padding: 6px 10px; margin-bottom: 4px; background: var(--danger-dim); border-radius: var(--radius-sm); font-size: 0.82rem; }
        .analysis-content .suggestion-item { padding: 6px 10px; margin-bottom: 4px; background: var(--cyan-glow); border-radius: var(--radius-sm); font-size: 0.82rem; }
      </style>
    `;
  },

  switchTab(tabId) {
    document.querySelectorAll('.output-tabs .btn').forEach(btn => {
      btn.classList.toggle('btn-primary', btn.dataset.tab === tabId);
    });
    const outputEl = document.getElementById('tabOutput');
    const analysisEl = document.getElementById('tabAnalysis');
    if (outputEl) outputEl.style.display = tabId === 'output' ? 'block' : 'none';
    if (analysisEl) analysisEl.style.display = tabId === 'analysis' ? 'block' : 'none';
  },

  /**
   * 显示运行输出
   */
  setOutput(text, isError = false) {
    const el = document.getElementById('outputText');
    if (!el) return;
    el.textContent = text;
    el.className = 'output-text text-mono text-sm ' + (isError ? 'error' : 'success');
    this.switchTab('output');
  },

  /**
   * 显示AI分析结果
   */
  setAnalysis(result) {
    const el = document.getElementById('analysisContent');
    if (!el) return;
    let html = '';
    if (result.errors && result.errors.length > 0) {
      html += '<div class="text-sm text-warning mb-sm">发现的问题：</div>';
      html += result.errors.map(e =>
        `<div class="error-item">  行${e.line || '?'}: ${e.message}${e.fix ? ' → ' + e.fix : ''}</div>`
      ).join('');
    }
    if (result.suggestions && result.suggestions.length > 0) {
      html += '<div class="text-sm text-cyan mt-md mb-sm">建议：</div>';
      html += result.suggestions.map(s =>
        `<div class="suggestion-item">${s.message || s}</div>`
      ).join('');
    }
    if (!html) html = '<div class="text-dim">未发现问题</div>';
    el.innerHTML = html;
    this.switchTab('analysis');
  },

  clear() {
    const outputEl = document.getElementById('outputText');
    if (outputEl) outputEl.textContent = '等待运行...';
    const analysisEl = document.getElementById('analysisContent');
    if (analysisEl) analysisEl.innerHTML = '提交代码后将显示AI分析结果';
  },
};

window.OutputPanel = OutputPanel;
