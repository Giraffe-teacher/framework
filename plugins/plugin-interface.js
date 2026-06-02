/**
 * 统一教学框架 · 科目插件接口定义
 * 每个科目在 subjects/<name>/plugin.js 中实现此接口
 */

// ===== 科目插件基类 =====
class SubjectPlugin {
  constructor(config = {}) {
    this.config = config;
  }

  /** 科目ID: 'python-data' | 'embedded-stm32' | ... */
  get id() { throw new Error('Plugin must implement get id()'); }

  /** 科目显示名 */
  get name() { throw new Error('Plugin must implement get name()'); }

  /** 科目简介 */
  get description() { return ''; }

  /** 科目图标 (emoji或SVG路径) */
  get icon() { return ' '; }

  /** 代码执行引擎 — 返回 CodeExecutor 实例 */
  get executor() { throw new Error('Plugin must implement get executor()'); }

  /** 渲染引擎 — 返回 Renderer 实例，DOM渲染返回null */
  get renderer() { return null; }

  /** 知识图谱JSON对象或路径 */
  get knowledgeGraph() { return null; }

  /** 关卡/场景列表 [{id, title, difficulty, ...}] */
  get missions() { return []; }

  /** 评分维度 [{id, name, weight}, ...] */
  get scoringDimensions() { return []; }

  /** 额外的科目特定成就定义 */
  get achievements() { return []; }

  /**
   * 获取AI系统提示词
   * @param {'chat'|'evaluate'|'generate'|'analyze'} type
   * @param {object} context - 当前上下文
   * @returns {string} 系统提示词
   */
  getSystemPrompt(type, context = {}) {
    return '';
  }

  /**
   * 初始化科目（加载资源、设置环境）
   * @param {HTMLElement} container - 主内容区DOM元素
   */
  async init(container) {}

  /** 销毁（清理资源） */
  destroy() {}

  /** 自定义登录后逻辑 */
  onLogin(player) {}

  /** 自定义任务完成后的处理 */
  onMissionComplete(missionId, result) {}
}

// ===== 代码执行器接口 =====
class CodeExecutor {
  /**
   * 执行代码
   * @param {string} code - 用户代码
   * @param {object} context - 执行上下文 {csvData, mission, ...}
   * @returns {Promise<{output: string, error: string|null, duration: number}>}
   */
  async run(code, context = {}) {
    throw new Error('Executor must implement run()');
  }

  /** 终止正在执行的代码 */
  abort() {}

  /** 支持的语言标识 */
  get language() { return 'unknown'; }
}

// ===== 渲染器接口 =====
class Renderer {
  /**
   * 渲染工作区布局
   * @param {HTMLElement} container - 主内容区
   * @param {object} mission - 当前关卡数据
   */
  renderWorkspace(container, mission) {}

  /** 渲染场景/可视化 */
  renderScene(data) {}

  /**
   * 每帧更新（用于动画类科目）
   * @param {number} dt - 距上一帧的时间(秒)
   */
  update(dt) {}

  /** 清理 */
  destroy() {}
}

// ===== 成就定义格式 =====
class AchievementDef {
  constructor(id, name, desc, icon, type) {
    this.id = id;
    this.name = name;
    this.desc = desc;
    this.icon = icon;
    this.type = type;
  }
}
