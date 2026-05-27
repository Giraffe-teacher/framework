/**
 * DragonLearn Framework · Tracker Module
 * 学习行为埋点 & 批量上报 — 覆盖全学习链路
 * 
 * 事件类型常量:
 *   CODE_RUN, CODE_SUBMIT, HINT_REQUEST, AI_CHAT_SEND, AI_CHAT_RECEIVE,
 *   MISSION_START, MISSION_COMPLETE, PAGE_NAVIGATE, CSV_PREVIEW,
 *   ACHIEVEMENT_UNLOCK, SCENARIO_SWITCH, REPEATED_FAILURE,
 *   AI_EVALUATION_DONE, EMERGENCY_START, EMERGENCY_ORDER_COMPLETE,
 *   EMERGENCY_GAME_OVER
 * 
 * 用法:
 *   DragonLearn.Tracker.track('CODE_RUN', { missionId: 'm001', codeLen: 320 });
 */

DragonLearn.Tracker = (function() {
  let _serverUrl = '';
  let _sessionId = DragonLearn.uuid();
  let _queue = [];
  let _flushTimer = null;
  const FLUSH_BATCH = 10;
  const FLUSH_INTERVAL = 30000;
  const MAX_QUEUE = 500;

  function _updateServerUrl() {
    _serverUrl = DragonLearn.Config.serverUrl || 'http://localhost:8765';
  }

  /** 核心：记录一个行为事件 */
  function track(eventType, payload = {}) {
    _updateServerUrl();
    
    const event = {
      event_id: DragonLearn.uuid(),
      student_id: DragonLearn.GameState.getState().studentId || 'anonymous',
      session_id: _sessionId,
      timestamp: new Date().toISOString(),
      event_type: eventType,
      payload,
      client_ts: Date.now(),
    };
    
    _queue.push(event);
    
    // 批量上报
    if (_queue.length >= FLUSH_BATCH) {
      flush();
    }
  }

  /** 手动强制上报 */
  async function flush() {
    if (_queue.length === 0) return;
    const batch = _queue.splice(0);
    
    try {
      const res = await fetch(_serverUrl + '/api/analytics/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ events: batch }),
      });
      await res.json();
    } catch(e) {
      // 失败时写回队列
      _queue.unshift(...batch.slice(0, MAX_QUEUE));
    }
  }

  /** 记录代码运行 */
  function recordCodeRun(opts = {}) {
    track('CODE_RUN', {
      missionId: opts.missionId || '',
      codeLen: opts.codeLength || 0,
      success: opts.success !== false,
      errorType: opts.errorType || '',
      durationMs: opts.durationMs || 0,
    });
  }

  /** 记录代码提交评分 */
  function recordSubmit(missionId, code, score, durationSec = 0) {
    track('CODE_SUBMIT', {
      missionId,
      codeLen: code.length,
      score,
      durationSec,
    });
    
    // 同时记录到 mission_attempts
    _recordAttempt(missionId, code, score, durationSec);
  }

  /** 记录完整尝试到 mission_attempts */
  async function _recordAttempt(missionId, code, score, durationSec) {
    try {
      const gs = DragonLearn.GameState.getState();
      await fetch(_serverUrl + '/api/analytics/attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attempt_id: 'att-' + DragonLearn.uuid().slice(0, 8),
          student_id: gs.studentId || 'anonymous',
          mission_id: missionId,
          attempt_number: gs.totalAttempts + 1,
          total_duration_sec: durationSec,
          final_code: code.slice(0, 2000),
          final_score: { total: score },
          passed: score >= 60,
        }),
      });
    } catch(e) {}
  }

  /** 记录 AI 交互 */
  function recordAIInteraction(opts = {}) {
    track('AI_CHAT_SEND', {
      missionId: opts.missionId || '',
    });
    
    try {
      fetch(_serverUrl + '/api/analytics/ai-interaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          interaction_id: 'int-' + DragonLearn.uuid().slice(0, 8),
          student_id: DragonLearn.GameState.getState().studentId || 'anonymous',
          mission_id: opts.missionId || '',
          type: opts.type || 'CHAT',
          timestamp: new Date().toISOString(),
        }),
      }).catch(() => {});
    } catch(e) {}
  }

  /** 记录场景/关卡切换 */
  function trackScenarioSwitch(fromId, toId) {
    track('SCENARIO_SWITCH', { from: fromId, to: toId });
  }

  /** 记录页面导航 */
  function trackPageNav(fromPage, toPage) {
    track('PAGE_NAVIGATE', { from: fromPage, to: toPage });
  }

  /** 记录提示请求 */
  function trackHintRequest(missionId, level = 1) {
    track('HINT_REQUEST', { missionId, level });
  }

  /** 记录成就解锁 */
  function trackAchievementUnlock(achievementId) {
    track('ACHIEVEMENT_UNLOCK', { achievementId });
  }

  // 初始化：定时上报 + 页面卸载上报
  if (typeof window !== 'undefined') {
    _flushTimer = setInterval(flush, FLUSH_INTERVAL);
    window.addEventListener('beforeunload', flush);
  }

  return {
    track,
    flush,
    recordCodeRun,
    recordSubmit,
    recordAIInteraction,
    trackScenarioSwitch,
    trackPageNav,
    trackHintRequest,
    trackAchievementUnlock,
    get sessionId() { return _sessionId; },
    get pendingCount() { return _queue.length; },
  };
})();
