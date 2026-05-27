/**
 * 统一教学框架 · 任务大厅组件
 * 通用的任务大厅模板，科目插件提供关卡数据
 */

const Lobby = {
  _missions: [],
  _filter: 'all',

  /**
   * 创建大厅HTML
   * @param {object} opts
   * @returns {string}
   */
  createHTML(opts = {}) {
    const { welcomeText = '欢迎回到学习平台', showStats = true } = opts;
    return `
      <div class="lobby">
        <div class="lobby-banner card mb-md">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="text-lg">${welcomeText}</h2>
              <p class="text-sm text-dim mt-sm">
                <span id="lobbyPlayerRank">${GameState.player.rank}</span>
                <span class="text-cyan">Lv.<span id="lobbyPlayerLevel">${GameState.player.level}</span></span>
                · 已通关 <span id="lobbyCleared">0</span> 关
                · 经验值 <span id="lobbyExp">${GameState.player.exp}</span>
              </p>
            </div>
            <div class="lobby-stats flex gap-lg" ${showStats ? '' : 'style="display:none"'}>
              <div class="text-center">
                <div class="text-xl text-cyan" id="lobbyTotalAttempts">0</div>
                <div class="text-xs text-dim">总尝试</div>
              </div>
              <div class="text-center">
                <div class="text-xl text-success" id="lobbySuccessRate">0%</div>
                <div class="text-xs text-dim">通过率</div>
              </div>
            </div>
          </div>
        </div>

        <div class="lobby-filters flex gap-sm mb-md">
          <button class="btn btn-sm btn-primary" data-filter="all" onclick="Lobby.filter('all')">全部</button>
          <button class="btn btn-sm" data-filter="easy" onclick="Lobby.filter('easy')">简单</button>
          <button class="btn btn-sm" data-filter="medium" onclick="Lobby.filter('medium')">中等</button>
          <button class="btn btn-sm" data-filter="hard" onclick="Lobby.filter('hard')">困难</button>
        </div>

        <div id="missionGrid" class="grid-3">
          <!-- 动态渲染 -->
        </div>

        <div id="recommendSection" class="mt-lg" style="display:none">
          <div class="card-title text-cyan mb-sm">  智能推荐</div>
          <div id="recommendList" class="flex gap-md"></div>
        </div>
      </div>
    `;
  },

  /**
   * 初始化大厅
   * @param {Array} missions - 关卡列表
   */
  init(missions) {
    this._missions = missions || [];
    this._updateStats();
    this._renderMissions();
    this._loadRecommendations();
  },

  _updateStats() {
    const el = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };
    el('lobbyPlayerRank', GameState.player.rank);
    el('lobbyPlayerLevel', GameState.player.level);
    el('lobbyExp', GameState.player.exp);
    el('lobbyCleared', GameState.progress.completedMissions.length);
    el('lobbyTotalAttempts', GameState.progress.totalAttempts);
    const rate = GameState.progress.totalAttempts > 0
      ? Math.round(GameState.progress.totalSuccesses / GameState.progress.totalAttempts * 100)
      : 0;
    el('lobbySuccessRate', rate + '%');
  },

  _renderMissions() {
    const grid = document.getElementById('missionGrid');
    if (!grid) return;

    let filtered = this._missions;
    if (this._filter === 'easy') filtered = filtered.filter(m => m.difficulty <= 2);
    else if (this._filter === 'medium') filtered = filtered.filter(m => m.difficulty === 3);
    else if (this._filter === 'hard') filtered = filtered.filter(m => m.difficulty >= 4);

    grid.innerHTML = filtered.map(m => {
      const completed = GameState.progress.completedMissions.find(c => c.id === m.id);
      const statusClass = completed ? 'completed' : '';
      const statusBadge = completed
        ? `<span class="badge badge-success">✓ ${completed.score}分</span>`
        : `<span class="badge badge-cyan">待完成</span>`;
      const diffStars = '  '.repeat(m.difficulty) + '⚪'.repeat(Math.max(0, 5 - m.difficulty));

      return `
        <div class="card mission-card ${statusClass}" onclick="Lobby.startMission('${m.id}')">
          <div class="flex items-center justify-between mb-sm">
            <span class="badge badge-purple">${m.scene || m.category || '通用'}</span>
            ${statusBadge}
          </div>
          <h3 class="text-sm font-semibold mb-sm">${m.title}</h3>
          <p class="text-xs text-dim mb-sm">${(m.description || '').slice(0, 60)}...</p>
          <div class="flex items-center justify-between">
            <span class="text-xs">${diffStars}</span>
            <span class="text-xs text-dim">${m.knowledge_point || ''}</span>
          </div>
        </div>
      `;
    }).join('');

    // 添加样式
    if (!document.getElementById('lobby-styles')) {
      const style = document.createElement('style');
      style.id = 'lobby-styles';
      style.textContent = `
        .mission-card { cursor: pointer; transition: all var(--transition); }
        .mission-card:hover { border-color: var(--cyan); transform: translateY(-2px); }
        .mission-card.completed { border-left: 3px solid var(--success); }
        .font-semibold { font-weight: 600; }
      `;
      document.head.appendChild(style);
    }
  },

  filter(level) {
    this._filter = level;
    document.querySelectorAll('.lobby-filters .btn').forEach(btn => {
      btn.classList.toggle('btn-primary', btn.dataset.filter === level);
    });
    this._renderMissions();
  },

  startMission(missionId) {
    const mission = this._missions.find(m => m.id === missionId);
    if (!mission) return;

    GameState.currentMission = mission;
    Analytics.track(EventTypes.MISSION_START, { mission_id: missionId });

    // 通知外部（由具体的页面处理器接管）
    if (window.onMissionStart) {
      window.onMissionStart(mission);
    }
  },

  async _loadRecommendations() {
    try {
      const completed = GameState.progress.completedMissions.map(m => m.id);
      const recs = KnowledgeEngine.getRecommendations(completed, 3);
      if (recs.length === 0) return;

      const section = document.getElementById('recommendSection');
      const list = document.getElementById('recommendList');
      if (!section || !list) return;

      section.style.display = 'block';
      list.innerHTML = recs.map(r => `
        <div class="card" style="flex:1;cursor:pointer" onclick="Lobby.startMission('${r.mission_id}')">
          <div class="text-sm text-cyan">${r.name}</div>
          <div class="text-xs text-dim">掌握度: ${Math.round(r.mastery * 100)}%</div>
        </div>
      `).join('');
    } catch {}
  },

  refresh() {
    this._updateStats();
    this._renderMissions();
    this._loadRecommendations();
  },
};

window.Lobby = Lobby;
