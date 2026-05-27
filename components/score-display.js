/**
 * 统一教学框架 · 评分展示组件
 */

const ScoreDisplay = {
  /**
   * 创建评分展示HTML
   * @returns {string}
   */
  createHTML() {
    return `
      <div id="scorePanel" class="score-panel" style="display:none">
        <div class="score-header flex items-center justify-between">
          <span class="card-title">  AI评分结果</span>
          <button class="btn btn-sm" onclick="ScoreDisplay.hide()">×</button>
        </div>
        <div class="score-total text-center mt-md">
          <span id="scoreTotal" class="score-number">0</span>
          <span class="text-dim text-sm">/ 100</span>
        </div>
        <div id="scoreDimensions" class="score-dims mt-md"></div>
        <div id="scoreFeedback" class="score-feedback mt-md"></div>
        <div id="scoreWeakPoints" class="score-weak mt-sm"></div>
      </div>
      <style>
        .score-panel { background: var(--bg-card); border: 1px solid var(--border-dim); border-radius: var(--radius-md); padding: var(--gap-lg); }
        .score-number { font-size: 2.5rem; font-weight: 700; color: var(--cyan); font-family: var(--font-mono); }
        .score-dim { margin-bottom: var(--gap-sm); }
        .score-dim .dim-header { display: flex; justify-content: space-between; font-size: 0.82rem; margin-bottom: 4px; }
        .score-dim .dim-bar { height: 6px; background: var(--border-dim); border-radius: 3px; overflow: hidden; }
        .score-dim .dim-fill { height: 100%; border-radius: 3px; transition: width 0.6s ease; }
        .score-feedback { font-size: 0.85rem; line-height: 1.6; color: var(--text-secondary); padding: var(--gap-sm); background: var(--bg-panel); border-radius: var(--radius-sm); }
        .score-weak { display: flex; flex-wrap: wrap; gap: 4px; }
        .score-weak .tag { font-size: 0.72rem; padding: 2px 8px; border-radius: 10px; background: var(--warning-dim); color: var(--warning); }
      </style>
    `;
  },

  /**
   * 展示评分结果
   * @param {object} result - {total_score, dimensions, feedback, weak_points}
   * @param {Array} dimensionDefs - [{id, name, weight}]
   */
  show(result, dimensionDefs = []) {
    const panel = document.getElementById('scorePanel');
    if (!panel) return;
    panel.style.display = 'block';

    // 总分动画
    const totalEl = document.getElementById('scoreTotal');
    if (totalEl) {
      const target = result.total_score || 0;
      this._animateNumber(totalEl, 0, target, 600);
      // 颜色
      if (target >= 90) totalEl.style.color = 'var(--success)';
      else if (target >= 70) totalEl.style.color = 'var(--cyan)';
      else if (target >= 60) totalEl.style.color = 'var(--warning)';
      else totalEl.style.color = 'var(--danger)';
    }

    // 维度得分
    const dimsEl = document.getElementById('scoreDimensions');
    if (dimsEl && result.dimensions) {
      let html = '';
      for (const [dimId, dimData] of Object.entries(result.dimensions)) {
        const def = dimensionDefs.find(d => d.id === dimId);
        const name = def?.name || dimId;
        const score = dimData.score || 0;
        const color = score >= 80 ? 'fill-success' : score >= 60 ? 'fill-cyan' : 'fill-warning';
        html += `
          <div class="score-dim">
            <div class="dim-header">
              <span>${name}</span>
              <span class="text-mono">${score}</span>
            </div>
            <div class="dim-bar"><div class="dim-fill ${color}" style="width:${score}%"></div></div>
            ${dimData.comment ? `<div class="text-xs text-dim mt-sm">${dimData.comment}</div>` : ''}
          </div>`;
      }
      dimsEl.innerHTML = html;
    }

    // 反馈
    const feedbackEl = document.getElementById('scoreFeedback');
    if (feedbackEl) feedbackEl.textContent = result.feedback || '';

    // 薄弱点
    const weakEl = document.getElementById('scoreWeakPoints');
    if (weakEl && result.weak_points && result.weak_points.length > 0) {
      weakEl.innerHTML = '<div class="text-xs text-dim mb-sm">薄弱知识点：</div>' +
        result.weak_points.map(w => `<span class="tag">${w}</span>`).join('');
    }
  },

  hide() {
    const panel = document.getElementById('scorePanel');
    if (panel) panel.style.display = 'none';
  },

  _animateNumber(el, from, to, duration) {
    const start = performance.now();
    const step = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
      el.textContent = Math.round(from + (to - from) * eased);
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },
};

window.ScoreDisplay = ScoreDisplay;
