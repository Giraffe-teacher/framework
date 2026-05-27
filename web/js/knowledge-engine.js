/**
 * DragonLearn Framework · Knowledge Engine
 * 知识图谱客户端 + 自适应推荐 + 掌握度追踪
 * 
 * 用法:
 *   const rec = await DragonLearn.Knowledge.getRecommendations('S2024001');
 *   const mastery = await DragonLearn.Knowledge.getMastery('S2024001', 'gpio_pwm');
 */

DragonLearn.Knowledge = (function() {
  let _serverUrl = '';
  let _graphCache = null;

  function _updateServerUrl() {
    _serverUrl = DragonLearn.Config.serverUrl || 'http://localhost:8765';
  }

  /**
   * 加载知识图谱
   * @returns {Promise<Object>} 知识图谱 JSON
   */
  async function loadGraph() {
    if (_graphCache) return _graphCache;
    
    // 优先从后端加载
    _updateServerUrl();
    try {
      const res = await fetch(_serverUrl + '/api/knowledge-graph');
      _graphCache = await res.json();
      return _graphCache;
    } catch(e) {}
    
    // 后备：直接加载 JSON 文件
    const kgFile = DragonLearn.Config.knowledgeGraphFile;
    if (kgFile) {
      try {
        const res = await fetch(kgFile);
        _graphCache = await res.json();
        return _graphCache;
      } catch(e) {}
    }
    
    return { knowledge_points: [], edges: [] };
  }

  /** 获取完整知识图谱 */
  async function getGraph() {
    return await loadGraph();
  }

  /** 根据知识点ID查找知识点详情 */
  async function getKnowledgePoint(kpId) {
    const graph = await loadGraph();
    return (graph.knowledge_points || []).find(kp => kp.id === kpId) || null;
  }

  /** 获取某个学生的自适应推荐列表 */
  async function getRecommendations(studentId) {
    _updateServerUrl();
    try {
      const res = await fetch(_serverUrl + '/api/knowledge-graph/recommend/' + studentId);
      const data = await res.json();
      return data.recommendations || [];
    } catch(e) {
      return [];
    }
  }

  /** 获取某个学生对某个知识点的掌握度 */
  async function getMastery(studentId, kpId) {
    _updateServerUrl();
    try {
      const res = await fetch(_serverUrl + '/api/knowledge-graph/recommend/' + studentId);
      const data = await res.json();
      const overview = data.mastery_overview || {};
      const value = overview[kpId] || 0;
      return {
        estimated: value,
        level: _masteryLevel(value),
        knowledge_point_id: kpId,
      };
    } catch(e) {
      return { estimated: 0, level: 'NEW', knowledge_point_id: kpId };
    }
  }

  /** 更新掌握度（答题后调用） */
  async function updateMastery(studentId, kpId, score, passed) {
    _updateServerUrl();
    try {
      const res = await fetch(_serverUrl + '/api/knowledge-graph/update-mastery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: studentId,
          knowledge_point_id: kpId,
          score,
          passed,
        }),
      });
      const data = await res.json();
      DragonLearn.EventBus.emit('knowledge:mastery-updated', data);
      return data;
    } catch(e) {
      return { success: false };
    }
  }

  /** 获取知识点的先决知识点 */
  async function getPrerequisites(kpId) {
    const graph = await loadGraph();
    const kp = (graph.knowledge_points || []).find(k => k.id === kpId);
    return kp?.prerequisites || [];
  }

  /** 获取知识点关联的关卡/场景 */
  async function getRelatedScenarios(kpId) {
    const scenarios = DragonLearn.Config.scenarios || [];
    return scenarios.filter(s => s.knowledge_point === kpId || s.knowledgePoint === kpId);
  }

  /** 获取学习路径（拓扑排序） */
  async function getLearningPath() {
    const graph = await loadGraph();
    const kps = graph.knowledge_points || [];
    const edges = graph.edges || [];
    
    // 构建 prerequisites map
    const prereqMap = {};
    for (const kp of kps) {
      prereqMap[kp.id] = kp.prerequisites || [];
    }
    
    // 拓扑排序
    const visited = new Set();
    const order = [];
    
    function visit(id) {
      if (visited.has(id)) return;
      visited.add(id);
      for (const pre of prereqMap[id] || []) {
        visit(pre);
      }
      order.push(id);
    }
    
    for (const kp of kps) {
      visit(kp.id);
    }
    
    return order.map(id => kps.find(k => k.id === id)).filter(Boolean);
  }

  /** 本地计算：根据掌握度判断掌握等级 */
  function _masteryLevel(value) {
    if (value >= 0.9) return 'MASTERED';
    if (value >= 0.7) return 'PRACTICING';
    if (value >= 0.4) return 'LEARNING';
    if (value > 0) return 'EXPOSED';
    return 'NEW';
  }

  /** 掌握等级的中文标签 */
  const MASTERY_LABELS = {
    'NEW': '未接触',
    'EXPOSED': '初步了解',
    'LEARNING': '学习中',
    'PRACTICING': '练习中',
    'MASTERED': '已掌握',
  };

  const MASTERY_COLORS = {
    'NEW': 'var(--text-dim)',
    'EXPOSED': 'var(--warning)',
    'LEARNING': 'var(--cyan)',
    'PRACTICING': 'var(--success)',
    'MASTERED': 'var(--purple)',
  };

  return {
    loadGraph,
    getGraph,
    getKnowledgePoint,
    getRecommendations,
    getMastery,
    updateMastery,
    getPrerequisites,
    getRelatedScenarios,
    getLearningPath,
    MASTERY_LABELS,
    MASTERY_COLORS,
    clearCache() { _graphCache = null; },
  };
})();
