/**
 * DragonLearn Framework · Cross-Subject Engine (Frontend)
 * 前端跨学科适配引擎：加载跨学科画像、注入教学上下文、自适应UI调整
 *
 * 用法:
 *   const profile = await DragonLearn.CrossSubject.loadProfile('S001');
 *   const aiContext = await DragonLearn.CrossSubject.getAIContext('S001', 'embedded-stm32');
 *   const difficulty = await DragonLearn.CrossSubject.getDifficulty('S001', 'embedded-stm32');
 */

DragonLearn.CrossSubject = (function() {
  let _serverUrl = '';
  let _profileCache = null;
  let _cacheTime = 0;
  const CACHE_TTL = 5 * 60 * 1000; // 5 分钟

  function _updateServerUrl() {
    _serverUrl = DragonLearn.Config.serverUrl || 'http://localhost:8765';
  }

  function _isCacheValid() {
    return _profileCache && (Date.now() - _cacheTime) < CACHE_TTL;
  }

  /**
   * 加载学生跨学科画像
   * @param {string} studentId
   * @param {boolean} forceRefresh - 是否强制刷新
   * @returns {Promise<Object>} 跨学科统一画像
   */
  async function loadProfile(studentId, forceRefresh = false) {
    if (!forceRefresh && _isCacheValid() && _profileCache?.student_id === studentId) {
      return _profileCache;
    }

    _updateServerUrl();
    try {
      const res = await fetch(`${_serverUrl}/api/cross-subject/profile/${studentId}`);
      const data = await res.json();
      _profileCache = data;
      _cacheTime = Date.now();
      DragonLearn.EventBus.emit('cross-subject:profile-loaded', data);
      return data;
    } catch (e) {
      console.warn('[CrossSubject] 画像加载失败:', e);
      return null;
    }
  }

  /**
   * 获取特定学科的跨学科AI上下文（用于注入到聊天/评分中）
   * @param {string} studentId
   * @param {string} targetSubject - 目标学科ID
   * @returns {Promise<Object>} AI 上下文
   */
  async function getAIContext(studentId, targetSubject) {
    _updateServerUrl();
    try {
      const res = await fetch(
        `${_serverUrl}/api/cross-subject/ai-context/${studentId}?target_subject=${targetSubject}`
      );
      return await res.json();
    } catch (e) {
      console.warn('[CrossSubject] AI上下文获取失败:', e);
      return null;
    }
  }

  /**
   * 获取自适应难度系数
   * @param {string} studentId
   * @param {string} subjectId
   * @param {number} baseDifficulty - 基础难度(1.0)
   * @returns {Promise<Object>} 难度系数
   */
  async function getDifficulty(studentId, subjectId, baseDifficulty = 1.0) {
    _updateServerUrl();
    try {
      const res = await fetch(`${_serverUrl}/api/cross-subject/adaptive-difficulty`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: studentId,
          subject_id: subjectId,
          base_difficulty: baseDifficulty,
        }),
      });
      return await res.json();
    } catch (e) {
      return { adaptive_modifier: 1.0, adjusted_difficulty: 1.0 };
    }
  }

  /**
   * 获取跨学科迁移加成
   * @param {string} studentId
   * @param {string} targetSubject
   * @param {string} targetConcept - 可选，指定概念
   * @returns {Promise<Object>}
   */
  async function getTransferBonus(studentId, targetSubject, targetConcept = null) {
    _updateServerUrl();
    try {
      const body = {
        student_id: studentId,
        target_subject: targetSubject,
      };
      if (targetConcept) body.target_concept = targetConcept;

      const res = await fetch(`${_serverUrl}/api/cross-subject/transfer-bonus`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return await res.json();
    } catch (e) {
      return { transfer_bonus: 0, overall_transfer_strength: 0 };
    }
  }

  /**
   * 获取跨学科学习路径推荐
   * @param {string} studentId
   * @returns {Promise<Object>}
   */
  async function getLearningPath(studentId) {
    _updateServerUrl();
    try {
      const res = await fetch(`${_serverUrl}/api/cross-subject/learning-path/${studentId}`);
      return await res.json();
    } catch (e) {
      return { recommendations: [] };
    }
  }

  /**
   * 构建自适应 System Prompt（前端版，用于直接拼接）
   * @param {string} studentId
   * @param {string} targetSubject
   * @param {string} basePrompt - 原始系统提示词
   * @returns {Promise<string>} 增强后的系统提示词
   */
  async function buildAdaptivePrompt(studentId, targetSubject, basePrompt = '') {
    _updateServerUrl();
    try {
      const res = await fetch(`${_serverUrl}/api/adaptive-ai/build-prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: studentId,
          target_subject: targetSubject,
          base_prompt: basePrompt,
        }),
      });
      const data = await res.json();
      return data.system_prompt || basePrompt;
    } catch (e) {
      return basePrompt;
    }
  }

  /**
   * 获取出行题上下文推荐
   * @param {string} studentId
   * @param {string} targetSubject
   * @param {string} conceptId
   * @returns {Promise<Object>}
   */
  async function getQuestionContext(studentId, targetSubject, conceptId) {
    _updateServerUrl();
    try {
      const res = await fetch(`${_serverUrl}/api/adaptive-ai/question-context`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: studentId,
          target_subject: targetSubject,
          concept_id: conceptId,
        }),
      });
      return await res.json();
    } catch (e) {
      return null;
    }
  }

  /**
   * 上报 AI 交互结果
   */
  async function reportInteraction(studentId, targetSubject, conceptId, type, correct) {
    _updateServerUrl();
    try {
      const res = await fetch(`${_serverUrl}/api/adaptive-ai/analyze-interaction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: studentId,
          target_subject: targetSubject,
          concept_id: conceptId,
          interaction_type: type,
          student_response_correct: correct,
        }),
      });
      return await res.json();
    } catch (e) {
      return null;
    }
  }

  /**
   * 获取教学的策略标签（用于 UI 展示）
   */
  function getStrategyLabel(strategyId) {
    const labels = {
      dual_master: '  挑战模式',
      python_strong: '  类比引导',
      embedded_strong: '  硬件比喻',
      dual_beginner: '  基础搭建',
    };
    return labels[strategyId] || '标准模式';
  }

  /**
   * 获取学习风格标签
   */
  function getStyleLabel(tag) {
    const labels = {
      ai_dependent: '偏好AI辅助',
      independent_solver: '独立思考型',
      balanced_learner: '均衡学习',
      uneven_mastery: '掌握不均',
      fast_learner: '快速学习',
      typical_learner: '标准节奏',
    };
    return labels[tag] || tag;
  }

  return {
    loadProfile,
    getAIContext,
    getDifficulty,
    getTransferBonus,
    getLearningPath,
    buildAdaptivePrompt,
    getQuestionContext,
    reportInteraction,
    getStrategyLabel,
    getStyleLabel,
    clearCache() { _profileCache = null; _cacheTime = 0; },
    get profile() { return _profileCache; },
  };
})();
