/**
 * 统一教学框架 · 知识图谱引擎
 * BKT知识追踪 + 自适应推荐 + 认知诊断
 */

const KnowledgeEngine = {
  _graph: null,         // 当前科目知识图谱
  _mastery: {},         // { kpId: mastery_probability }
  _serverURL: null,

  // BKT参数
  _bktParams: {
    pInit: 0.3,       // P(L₀) 初始掌握概率
    pTransit: 0.15,   // P(T) 学习概率
    pGuess: 0.2,      // P(G) 猜测概率
    pSlip: 0.1,       // P(S) 失误概率
  },

  /**
   * 初始化并加载知识图谱
   * @param {object|string} graph - 图谱JSON对象或URL
   * @param {string} serverURL - 后端地址
   */
  async init(graph, serverURL) {
    this._serverURL = serverURL;

    if (typeof graph === 'string') {
      try {
        const res = await fetch(graph);
        this._graph = await res.json();
      } catch (e) {
        console.warn('Failed to load knowledge graph:', e);
        this._graph = { knowledge_points: [], edges: [] };
      }
    } else {
      this._graph = graph || { knowledge_points: [], edges: [] };
    }

    // 初始化掌握度
    for (const kp of this._graph.knowledge_points || []) {
      if (!(kp.id in this._mastery)) {
        this._mastery[kp.id] = this._bktParams.pInit;
      }
    }

    // 尝试从后端同步
    await this._syncFromServer();
  },

  /**
   * 加载指定科目的知识图谱
   * @param {object} graph - 知识图谱JSON
   */
  loadGraph(graph) {
    this._graph = graph || { knowledge_points: [], edges: [] };
    for (const kp of this._graph.knowledge_points || []) {
      if (!(kp.id in this._mastery)) {
        this._mastery[kp.id] = this._bktParams.pInit;
      }
    }
  },

  // ===== BKT知识追踪 =====

  /**
   * 根据答题结果更新掌握概率
   * @param {string} kpId - 知识点ID
   * @param {boolean} correct - 是否答对
   * @returns {number} 更新后的掌握概率
   */
  updateMastery(kpId, correct) {
    const { pTransit, pGuess, pSlip } = this._bktParams;
    let pL = this._mastery[kpId] || this._bktParams.pInit;

    if (correct) {
      pL = (pL * (1 - pSlip)) / (pL * (1 - pSlip) + (1 - pL) * pGuess);
    } else {
      pL = (pL * pSlip) / (pL * pSlip + (1 - pL) * (1 - pGuess));
    }
    pL = pL + (1 - pL) * pTransit;

    this._mastery[kpId] = Math.min(0.99, Math.max(0.01, pL));

    // 同步到后端
    this._syncMastery(kpId, this._mastery[kpId]);

    return this._mastery[kpId];
  },

  /**
   * 获取某个知识点的掌握度
   */
  getMastery(kpId) {
    return this._mastery[kpId] || this._bktParams.pInit;
  },

  /**
   * 获取所有知识点的掌握度
   */
  getAllMasteries() {
    const result = [];
    for (const kp of this._graph.knowledge_points || []) {
      result.push({
        id: kp.id,
        name: kp.name || kp.id,
        mastery: this._mastery[kp.id] || this._bktParams.pInit,
        difficulty: kp.difficulty || 1,
      });
    }
    return result;
  },

  // ===== 自适应推荐 =====

  /**
   * 获取推荐的下一个关卡
   * @param {Array} completedMissionIds - 已完成的关卡ID列表
   * @param {number} count - 推荐数量
   * @returns {Array} 推荐列表
   */
  getRecommendations(completedMissionIds = [], count = 3) {
    const kps = this._graph.knowledge_points || [];
    const edges = this._getPrerequisiteEdges();

    const candidates = kps
      .filter(kp => !completedMissionIds.includes(kp.id))
      .filter(kp => this._prerequisitesMet(kp.id, edges))
      .map(kp => ({
        kp_id: kp.id,
        name: kp.name || kp.id,
        difficulty: kp.difficulty || 1,
        mastery: this._mastery[kp.id] || this._bktParams.pInit,
        score: this._recommendScore(kp, edges),
        mission_id: kp.mission_id || kp.id,
      }))
      .sort((a, b) => b.score - a.score);

    return candidates.slice(0, count);
  },

  _getPrerequisiteEdges() {
    const edges = this._graph.edges || this._graph._v2_new?.prerequisite_edges || [];
    return edges.filter(e => e.type === 'prerequisite' || !e.type);
  },

  _prerequisitesMet(kpId, edges) {
    const prereqs = edges.filter(e => e.to === kpId).map(e => e.from);
    return prereqs.every(pid => (this._mastery[pid] || 0) >= 0.65);
  },

  _recommendScore(kp, edges) {
    const mastery = this._mastery[kp.id] || this._bktParams.pInit;
    const w1 = 0.40, w2 = 0.25, w3 = 0.20, w4 = 0.15;

    const needScore = w1 * (1.0 - mastery);
    const avgLevel = this._avgMastery() * 5;
    const diffScore = w2 * (1.0 - Math.abs(avgLevel - (kp.difficulty || 1)) / 5.0);
    const prereqs = edges.filter(e => e.to === kp.id).map(e => e.from);
    const readyScore = prereqs.length > 0
      ? w3 * prereqs.reduce((s, p) => s + (this._mastery[p] || 0), 0) / prereqs.length
      : w3;
    const bloomScore = w4 * ((kp.bloom_level === 'APPLY' || kp.bloom_level === 'ANALYZE') ? 0.8 : 0.5);

    return needScore + diffScore + readyScore + bloomScore;
  },

  _avgMastery() {
    const vals = Object.values(this._mastery);
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0.3;
  },

  // ===== 认知诊断 =====

  /**
   * 根据错误历史诊断薄弱点
   * @param {Array} errors - [{error_type, mission_id}]
   * @returns {{weak_points, recommendations}}
   */
  diagnose(errors) {
    const weakMap = {};
    const kps = this._graph.knowledge_points || [];

    for (const err of errors) {
      // 尝试通过错误类型匹配知识点
      const matched = kps.filter(kp =>
        (kp.typical_mistakes || []).some(m => m.pattern && err.error_type &&
          (err.error_type.toLowerCase().includes(m.pattern.toLowerCase().slice(0, 4)) ||
           m.pattern.toLowerCase().includes(err.error_type.toLowerCase().slice(0, 4))))
      );
      for (const kp of matched) {
        weakMap[kp.id] = (weakMap[kp.id] || 0) + 1;
      }
    }

    // 补充：掌握度最低的知识点
    for (const kp of kps) {
      if (this._mastery[kp.id] < 0.4) {
        weakMap[kp.id] = (weakMap[kp.id] || 0) + Math.round((1 - this._mastery[kp.id]) * 5);
      }
    }

    const sorted = Object.entries(weakMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      weak_points: sorted.map(([id, count]) => {
        const kp = kps.find(k => k.id === id);
        return {
          knowledge_point: id,
          name: kp?.name || id,
          score: count,
          mastery: this._mastery[id] || 0,
        };
      }),
      recommendations: sorted.slice(0, 3).map(([id]) => {
        const kp = kps.find(k => k.id === id);
        return {
          knowledge_point: id,
          action: `建议重新练习「${kp?.name || id}」相关关卡`,
        };
      }),
    };
  },

  // ===== 雷达图数据 =====

  getRadarData() {
    return (this._graph.knowledge_points || []).map(kp => ({
      axis: kp.name || kp.id,
      value: this._mastery[kp.id] || this._bktParams.pInit,
    }));
  },

  // ===== 后端同步 =====

  async _syncFromServer() {
    if (!this._serverURL) return;
    try {
      const res = await fetch(`${this._serverURL}/api/knowledge-graph/mastery`);
      if (res.ok) {
        const data = await res.json();
        if (data.masteries) {
          Object.assign(this._mastery, data.masteries);
        }
      }
    } catch {}
  },

  async _syncMastery(kpId, mastery) {
    if (!this._serverURL) return;
    try {
      await fetch(`${this._serverURL}/api/knowledge-graph/update-mastery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kp_id: kpId, mastery }),
      });
    } catch {}
  },
};

window.KnowledgeEngine = KnowledgeEngine;
