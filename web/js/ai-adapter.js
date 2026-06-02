/**
 * DragonLearn Framework · AI Adapter
 * 统一的 AI 提供商抽象层 — 支持 DeepSeek API / Ollama 本地 / OpenAI 兼容
 * 
 * 依赖: DragonLearn (core.js)
 * 用法:
 *   DragonLearn.AI.chat('怎么用PWM？', { scenario: 'cloud_fan', code: '...' })
 *   DragonLearn.AI.evaluate(code, { scenario: 'cloud_fan' })
 */

DragonLearn.AI = (function() {
  let _serverUrl = '';
  let _chatHistory = [];
  let _lastModel = '';

  function _updateServerUrl() {
    _serverUrl = DragonLearn.Config.serverUrl || 'http://localhost:8765';
  }

  /**
   * AI 导师对话
   * @param {string} message - 学生消息
   * @param {Object} opts - { scenario, code, history, playerLevel, playerRank }
   * @returns {Promise<{reply, model}>}
   */
  async function chat(message, opts = {}) {
    _updateServerUrl();
    const history = opts.history || _chatHistory.slice(-8);
    
    const body = {
      message,
      chat_history: history.map(h => ({ role: h.role, content: h.content })),
    };
    
    // 场景上下文
    if (opts.scenario) body.current_scenario = opts.scenario;
    if (opts.code) body.current_code = opts.code;
    if (opts.playerLevel) body.player_level = opts.playerLevel;
    if (opts.playerRank) body.player_rank = opts.playerRank;
    
    // Python AI game 兼容字段
    if (opts.mission) body.current_mission = opts.mission;
    if (opts.missionContext) body.mission_context = opts.missionContext;

    try {
      const res = await fetch(_serverUrl + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      const reply = data.reply || '(无回复)';
      _lastModel = data.model || 'unknown';
      
      // 更新聊天历史
      _chatHistory.push({ role: 'user', content: message });
      _chatHistory.push({ role: 'assistant', content: reply });
      
      DragonLearn.EventBus.emit('ai:chat', { message, reply, model: _lastModel });
      DragonLearn.Tracker?.track('AI_CHAT_RECEIVE', { scenario: opts.scenario, model: _lastModel });
      
      return { reply, model: _lastModel };
    } catch(e) {
      DragonLearn.EventBus.emit('ai:error', { type: 'chat', error: e.message });
      return { reply: 'AI 后端未连接。请确保后端服务已启动。', model: 'offline', error: true };
    }
  }

  /**
   * 代码评价
   * @param {string} code - 学生代码
   * @param {Object} opts - { scenario, mission, criteria, executionResult, playerLevel, crossContext }
   * @returns {Promise<{total_score, dimensions, feedback, model}>}
   */
  async function evaluate(code, opts = {}) {
    _updateServerUrl();

    const body = { code };
    if (opts.scenario) body.scenario_id = opts.scenario;
    if (opts.mission) body.mission = opts.mission;
    if (opts.criteria) body.criteria = opts.criteria;
    if (opts.executionResult) body.execution_result = opts.executionResult;
    if (opts.playerLevel) body.player_level = opts.playerLevel;
    if (opts.crossContext) body.cross_context = opts.crossContext;

    try {
      const res = await fetch(_serverUrl + '/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      _lastModel = data.model || 'unknown';
      
      DragonLearn.EventBus.emit('ai:evaluate', { score: data.total_score, model: _lastModel });
      DragonLearn.Tracker?.track('AI_EVALUATION_DONE', { 
        scenario: opts.scenario, 
        score: data.total_score, 
        model: _lastModel 
      });
      
      return data;
    } catch(e) {
      DragonLearn.EventBus.emit('ai:error', { type: 'evaluate', error: e.message });
      return { total_score: 0, feedback: 'AI 评价服务不可用', error: true };
    }
  }

  /**
   * 代码分析（Python AI game 专用）
   */
  async function analyzeCode(code, opts = {}) {
    _updateServerUrl();
    
    const body = { code };
    if (opts.mission) body.mission = opts.mission;
    if (opts.playerLevel) body.player_level = opts.playerLevel;
    if (opts.playerRank) body.player_rank = opts.playerRank;
    if (opts.errorHistory) body.error_history = opts.errorHistory;

    try {
      const res = await fetch(_serverUrl + '/api/analyze-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return await res.json();
    } catch(e) {
      return { errors: [], suggestions: [{ message: '分析服务不可用' }], error: true };
    }
  }

  /**
   * 关卡/场景生成
   */
  async function generate(opts = {}) {
    _updateServerUrl();
    
    const body = {};
    if (opts.knowledgePoint) body.knowledge_point = opts.knowledgePoint;
    if (opts.topic) body.topic = opts.topic;
    if (opts.scene) body.scene = opts.scene;
    if (opts.difficulty) body.difficulty = opts.difficulty;
    if (opts.playerProfile) body.player_profile = opts.playerProfile;

    const endpoint = opts.topic ? '/api/generate-scenario' : '/api/generate-level';
    
    try {
      const res = await fetch(_serverUrl + endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return await res.json();
    } catch(e) {
      return { error: '生成服务不可用' };
    }
  }

  /**
   * 自适应 AI 对话（使用跨学科上下文）
   * @param {string} message - 学生消息
   * @param {Object} opts - 同 chat() + crossProfile
   */
  async function chatAdaptive(message, opts = {}) {
    _updateServerUrl();

    // 如果有跨学科引擎，构建增强 prompt
    let enhancedPrompt = '';
    if (opts.crossProfile && typeof DragonLearn !== 'undefined' && DragonLearn.CrossSubject) {
      try {
        enhancedPrompt = await DragonLearn.CrossSubject.buildAdaptivePrompt(
          opts.studentId || DragonLearn.GameState?.getState()?.studentId,
          opts.subjectId || '',
          ''
        );
      } catch {}
    }

    // 将增强上下文注入到消息中
    if (enhancedPrompt) {
      const contextMsg = `[教学策略: ${opts.crossProfile?.recommended_strategy?.strategy_name || '标准'}]\n${message}`;
      return await chat(contextMsg, opts);
    }

    return await chat(message, opts);
  }

  /**
   * 检查 AI 后端是否在线
   */
  async function healthCheck() {
    _updateServerUrl();
    try {
      const res = await fetch(_serverUrl + '/api/health');
      const data = await res.json();
      _lastModel = data.model || '';
      return { online: true, model: _lastModel };
    } catch(e) {
      return { online: false };
    }
  }

  return {
    chat,
    chatAdaptive,
    evaluate,
    analyzeCode,
    generate,
    healthCheck,
    get lastModel() { return _lastModel; },
    get history() { return _chatHistory; },
    clearHistory() { _chatHistory = []; },
  };
})();
