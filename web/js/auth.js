/**
 * DragonLearn Framework · Auth Module
 * 学生登录 & 进度同步 — 前后端状态一致
 * 
 * 用法:
 *   await DragonLearn.Auth.login('S2024001', '张三');
 *   DragonLearn.Auth.isLoggedIn(); // true
 */

DragonLearn.Auth = (function() {
  let _serverUrl = '';

  function _updateServerUrl() {
    _serverUrl = DragonLearn.Config.serverUrl || 'http://localhost:8765';
  }

  /**
   * 登录
   * @returns {Promise<{success, student}>}
   */
  async function login(studentId, name) {
    _updateServerUrl();
    
    // 先更新本地状态
    DragonLearn.GameState.login(studentId, name);
    
    // 同步到后端
    try {
      const res = await fetch(_serverUrl + '/api/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ student_id: studentId, name }),
      });
      const data = await res.json();
      
      if (data.success && data.student) {
        // 合并后端数据到本地（后端可能有历史记录）
        const gs = DragonLearn.GameState.getState();
        if (data.student.exp > gs.exp) {
          DragonLearn.GameState.addExp(data.student.exp - gs.exp);
        }
      }
      
      DragonLearn.EventBus.emit('auth:login', { studentId, name });
      return { success: true, student: data.student || null };
    } catch(e) {
      // 后端不可用时，仅使用本地状态
      console.warn('[Auth] 后端不可用，使用本地登录');
      DragonLearn.EventBus.emit('auth:login', { studentId, name, local: true });
      return { success: true, student: null, local: true };
    }
  }

  /** 登出 */
  function logout() {
    DragonLearn.GameState.logout();
    DragonLearn.EventBus.emit('auth:logout', {});
  }

  /** 是否已登录 */
  function isLoggedIn() {
    const gs = DragonLearn.GameState.getState();
    return !!(gs.studentId && gs.studentId !== 'anonymous');
  }

  /** 获取当前学生信息 */
  function getCurrentStudent() {
    return DragonLearn.GameState.getState();
  }

  /** 同步进度到后端 */
  async function syncProgress() {
    _updateServerUrl();
    const gs = DragonLearn.GameState.getState();
    
    if (!gs.studentId || gs.studentId === 'anonymous') return;
    
    // 同步最新的通关记录
    const lastCompleted = gs.completedLevels[gs.completedLevels.length - 1];
    if (lastCompleted) {
      try {
        await fetch(_serverUrl + '/api/student/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            student_id: gs.studentId,
            mission_id: lastCompleted.id,
            score: lastCompleted.score,
          }),
        });
      } catch(e) {}
    }
  }

  // 自动同步：通关后同步
  DragonLearn.EventBus.on('gamestate:complete', (data) => {
    syncProgress();
    
    // 更新知识掌握度
    if (data.id) {
      const scenarios = DragonLearn.Config.scenarios || [];
      const scenario = scenarios.find(s => s.id === data.id || s.id === 'm' + data.id);
      if (scenario) {
        const kpId = scenario.knowledge_point || scenario.knowledgePoint;
        if (kpId) {
          DragonLearn.Knowledge?.updateMastery(
            DragonLearn.GameState.getState().studentId,
            kpId,
            data.score,
            data.score >= 60
          );
        }
      }
    }
  });

  return {
    login,
    logout,
    isLoggedIn,
    getCurrentStudent,
    syncProgress,
  };
})();
