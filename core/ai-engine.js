/**
 * 统一教学框架 · AI引擎
 * 统一AI接口，支持后端增强和本地回退
 */

const AIEngine = {
  _serverURL: null,
  _mode: 'auto',       // 'auto' | 'server' | 'local'
  _plugin: null,        // 当前科目插件引用
  _chatHistory: [],

  /**
   * 初始化AI引擎
   * @param {string} serverURL - 后端地址
   * @param {SubjectPlugin} plugin - 当前科目插件
   */
  init(serverURL, plugin) {
    this._serverURL = serverURL;
    this._plugin = plugin;
  },

  /**
   * 设置运行模式
   * @param {'auto'|'server'|'local'} mode
   */
  setMode(mode) {
    this._mode = mode;
  },

  /**
   * 检查后端是否可用
   */
  async checkHealth() {
    if (!this._serverURL) return false;
    try {
      const res = await fetch(`${this._serverURL}/api/health`, { signal: AbortSignal.timeout(3000) });
      return res.ok;
    } catch {
      return false;
    }
  },

  // ===== 核心接口 =====

  /**
   * AI导师对话
   * @param {string} message - 用户消息
   * @param {object} context - 上下文
   * @returns {Promise<{reply: string, model: string}>}
   */
  async chat(message, context = {}) {
    const payload = {
      message,
      subject_id: this._plugin?.id,
      player_level: GameState.player.level,
      player_rank: GameState.player.rank,
      current_mission: GameState.currentMission,
      chat_history: GameState.chatHistory.slice(-10),
      system_prompt: this._plugin?.getSystemPrompt('chat', context),
      ...context,
    };

    const result = await this._request('/chat', payload);
    if (result.reply) {
      GameState.addChatMessage('user', message);
      GameState.addChatMessage('assistant', result.reply);
    }
    return result;
  },

  /**
   * 代码评分
   * @param {string} code - 用户代码
   * @param {object} mission - 任务上下文
   * @param {object} executionResult - 执行结果
   * @returns {Promise<{total_score, dimensions, feedback, weak_points}>}
   */
  async evaluate(code, mission, executionResult = {}) {
    const dims = this._plugin?.scoringDimensions || [];
    return await this._request('/evaluate', {
      code,
      mission,
      execution_result: executionResult,
      scoring_dimensions: dims,
      system_prompt: this._plugin?.getSystemPrompt('evaluate', { mission }),
      player_level: GameState.player.level,
    });
  },

  /**
   * 代码分析
   * @param {string} code
   * @param {object} mission
   * @returns {Promise<{errors, suggestions, modified_code}>}
   */
  async analyze(code, mission) {
    return await this._request('/analyze-code', {
      code,
      mission,
      system_prompt: this._plugin?.getSystemPrompt('analyze', { mission }),
      player_level: GameState.player.level,
      error_history: GameState.progress.errorHistory.slice(-20),
    });
  },

  /**
   * AI出题/生成
   * @param {string} type - 生成类型
   * @param {object} params - 生成参数
   * @returns {Promise<object>}
   */
  async generate(type, params) {
    return await this._request('/generate-level', {
      type,
      subject_id: this._plugin?.id,
      system_prompt: this._plugin?.getSystemPrompt('generate', params),
      ...params,
    });
  },

  // ===== 请求层 =====

  async _request(endpoint, data) {
    // 尝试后端
    if (this._mode !== 'local' && this._serverURL) {
      try {
        const res = await fetch(`${this._serverURL}/api${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        if (res.ok) return await res.json();
      } catch (e) {
        if (this._mode === 'server') throw e;
        // auto模式下回退到本地
      }
    }

    // 本地回退
    return this._fallback(endpoint, data);
  },

  // ===== 本地回退 =====

  _fallback(endpoint, data) {
    switch (endpoint) {
      case '/chat': return this._fallbackChat(data);
      case '/evaluate': return this._fallbackEvaluate(data);
      case '/analyze-code': return this._fallbackAnalyze(data);
      case '/generate-level': return this._fallbackGenerate(data);
      default: return { error: '后端未启动，且无本地回退', model: 'none' };
    }
  },

  _fallbackChat(data) {
    const msg = (data.message || '').toLowerCase();
    let reply;
    if (msg.includes('你好') || msg.includes('hello') || msg.includes('hi')) {
      reply = '你好，工程师！我是你的 AI 导师。有什么我可以帮你的？\n\n'
        + '我可以帮你：\n'
        + '🔹 分析代码错误\n'
        + '🔹 提供解题思路（不会直接给答案哦）\n'
        + '🔹 解释知识点\n'
        + '🔹 推荐学习路径';
    } else if (msg.includes('提示') || msg.includes('hint') || msg.includes('怎么做')) {
      reply = '💡 看到你遇到困难了。让我给你一些思路引导：\n\n'
        + '1. 先仔细阅读任务描述中的验收标准\n'
        + '2. 思考需要用到哪些关键方法/函数\n'
        + '3. 一步步来，先实现最基础的功能\n\n'
        + '试试看，相信你能找到方向的！';
    } else if (msg.includes('代码') || msg.includes('错误') || msg.includes('bug')) {
      reply = '🔍 建议你：\n\n'
        + '1. 查看具体的错误信息\n'
        + '2. 检查导入语句和变量名\n'
        + '3. 确认数据类型是否匹配\n\n'
        + '如果需要更详细的分析，请提交代码，我会自动帮你诊断。';
    } else {
      reply = '收到你的消息。作为你的 AI 导师，我可以帮你：\n\n'
        + '🔹 **分析代码** — 提交代码后我会自动诊断\n'
        + '🔹 **解题思路** — 告诉我你卡在哪一步\n'
        + '🔹 **知识点讲解** — 询问任何相关问题\n\n'
        + '记住，我不会直接给你完整答案——那是你的成长空间！💪';
    }
    return { reply, model: 'local-fallback' };
  },

  _fallbackEvaluate(data) {
    return {
      total_score: 75,
      dimensions: {
        correctness: { score: 80, comment: '代码逻辑基本正确' },
        business_logic: { score: 70, comment: '数据处理流程合理' },
        standard: { score: 75, comment: '代码可读性不错' },
      },
      feedback: '做得不错！代码基本满足了任务要求。启动后端可获得更精确的AI评分。',
      weak_points: [],
      model: 'local-fallback',
    };
  },

  _fallbackAnalyze(data) {
    const code = data.code || '';
    const errors = [];
    if (!code.includes('import')) {
      errors.push({ line: 1, type: 'syntax', message: '缺少 import 语句' });
    }
    return {
      errors,
      suggestions: errors.length === 0
        ? [{ type: 'info', message: '未检测到明显错误，请运行查看结果' }]
        : [],
      modified_code: null,
      model: 'local-fallback',
    };
  },

  _fallbackGenerate(data) {
    return {
      mission_title: '自动生成的任务',
      story_background: '后端未启动，使用本地生成的简单任务。',
      acceptance_criteria: ['完成基本功能'],
      hints: { level_1: '仔细阅读任务描述' },
      model: 'local-fallback',
    };
  },
};

window.AIEngine = AIEngine;
