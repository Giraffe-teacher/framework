# DragonLearn Framework - 架构文档

> **版本**: 1.0.0  
> **日期**: 2026-05-27  
> **作者**: CCIT DragonLearn Team

---

## 1. 框架概述

DragonLearn 是一套**核心 + 插件**架构的 AI 游戏化教学框架。核心提供认证、进度管理、AI导师、知识图谱、成就系统、行为分析和教师看板等通用能力；学科插件通过 `manifest.json` 声明配置，实现快速接入新学科。

### 设计原则

- **零侵入接入**：现有项目只需引入框架脚本 + 创建 manifest，无需重构
- **学科无关**：核心模块不包含任何学科特定逻辑
- **可组合**：前端每个 JS 模块可独立引入（全局命名空间 `DragonLearn.*`）
- **数据驱动**：关卡、知识图谱、成就全部由 JSON 配置，无需硬编码

---

## 2. 目录结构

```
framework/
├── server/                        # 后端 Python 模块
│   ├── __init__.py                # 框架入口
│   ├── app.py                     # FastAPI 应用工厂
│   ├── ai_provider.py             # AI 统一调用层（DeepSeek / Ollama）
│   ├── student_service.py         # 学生登录 / 进度 / 成就
│   ├── analytics.py               # 事件采集 / 学习报告 / 数据导出
│   ├── knowledge_service.py       # 知识图谱 / BKT 追踪 / 推荐引擎
│   └── teacher_service.py         # 教师看板 / 班级管理 / 数据导出
│
├── web/                           # 前端 JS + CSS
│   ├── js/
│   │   ├── core.js                # EventBus + Config + 工具函数
│   │   ├── game-state.js          # 统一进度管理（等级/经验/成就）
│   │   ├── ai-adapter.js          # AI 统一接口（chat/evaluate/analyze）
│   │   ├── tracker.js             # 14种事件埋点引擎
│   │   ├── knowledge-engine.js    # 知识图谱加载/推荐/学习路径
│   │   ├── ui.js                  # UI 组件（toast/modal/score-bar/badge）
│   │   ├── auth.js                # 登录/登出/进度同步
│   │   └── chat.js                # AI 对话面板组件
│   └── css/
│       └── design-system.css      # 统一设计系统（变量/组件/响应式）
│
└── plugins/                       # 学科插件
    ├── _template/manifest.json    # 插件模板
    ├── python-ai-game/manifest.json
    └── embedded-ai-game/manifest.json
```

---

## 3. 后端架构

### 3.1 应用工厂模式

```python
from server.app import create_app
app = create_app(
    plugin_dir="./plugins/python-ai-game",
    data_dir="./data",
    deepseek_api_key="sk-xxx",
    deepseek_base_url="https://api.deepseek.com/v1",
    ollama_base_url="http://localhost:11434",
    ollama_model="qwen2.5:9b",
)
```

`create_app()` 启动流程：
1. 加载 manifest.json → 注入学科配置到 `app.state`
2. 初始化数据目录（students/ events.jsonl mastery/ experiments/）
3. 配置 CORS
4. 注册 6 个路由模块
5. 触发 `on_startup` 事件

### 3.2 API 路由总览

| 模块 | 前缀 | 核心端点 |
|------|------|----------|
| AI | `/api/ai` | `POST /chat`, `POST /evaluate`, `POST /analyze-code`, `POST /generate-scenario`, `POST /generate-level` |
| Student | `/api/student` | `POST /login`, `POST /progress`, `GET /{id}/progress`, `POST /achievement`, `GET /ranking` |
| Analytics | `/api/analytics` | `POST /event`, `POST /events/batch`, `GET /dashboard/{id}`, `GET /report/class`, `GET /export/{id}` |
| Knowledge | `/api/knowledge` | `GET /graph`, `POST /recommend`, `POST /update-mastery`, `POST /bkt-observe`, `GET /mastery/{id}`, `GET /learning-path/{id}` |
| Teacher | `/api/teacher` | `GET /overview`, `GET /students`, `GET /student/{id}`, `GET /scenario-analysis`, `GET /export/report`, `GET /knowledge/heatmap` |

### 3.3 AI 统一调用

`call_ai()` 自动选择可用模型：
- 优先 Ollama 本地模型（低延迟、离线可用）
- Ollama 不可用时降级到 DeepSeek API
- 通过 `app.state.config` 动态配置

### 3.4 BKT 知识追踪

贝叶斯知识追踪（BKT）模型参数：
- `p_init`: 初始掌握概率（默认 0.3）
- `p_learn`: 学习转移概率（默认 0.1）
- `p_guess`: 猜对概率（默认 0.25）
- `p_slip`: 失误概率（默认 0.1）

每次提交/答题结果调用 `POST /api/knowledge/bkt-observe` 更新后验概率。

---

## 4. 前端架构

### 4.1 模块依赖

```
core.js (EventBus, Config, utils)
  ├── auth.js          ← 依赖 core
  ├── game-state.js    ← 依赖 core
  ├── tracker.js       ← 依赖 core
  ├── ai-adapter.js    ← 依赖 core
  ├── knowledge-engine.js ← 依赖 core
  ├── ui.js            ← 依赖 core
  └── chat.js          ← 依赖 core, ai-adapter
```

### 4.2 初始化流程

```html
<!-- 引入顺序 -->
<script src="framework/web/js/core.js"></script>
<script src="framework/web/js/auth.js"></script>
<script src="framework/web/js/game-state.js"></script>
<script src="framework/web/js/tracker.js"></script>
<script src="framework/web/js/ai-adapter.js"></script>
<script src="framework/web/js/knowledge-engine.js"></script>
<script src="framework/web/js/ui.js"></script>
<script src="framework/web/js/chat.js"></script>
<link rel="stylesheet" href="framework/web/css/design-system.css">

<script>
DragonLearn.Config.init({
    apiBase: 'http://localhost:8000',
    pluginId: 'python-ai-game',
});

// 登录
await DragonLearn.Auth.login({ studentId: 'S001', name: '张三' });

// 事件埋点（自动）
DragonLearn.Tracker.init();
</script>
```

### 4.3 14种事件类型

| 事件 | 触发时机 | 数据字段 |
|------|----------|----------|
| `page_view` | 页面切换 | page, referrer |
| `level_start` | 开始关卡 | level_id |
| `code_run` | 运行代码 | code, language, output, error |
| `code_error` | 代码报错 | error_type, error_msg, line |
| `code_submit` | 提交代码 | code, score, passed, time_spent |
| `ai_interaction` | AI对话 | message, role, tokens |
| `hint_requested` | 请求提示 | level_id, hint_index |
| `achievement_unlocked` | 解锁成就 | achievement_id |
| `level_complete` | 通关 | level_id, score, time_spent, hints_used |
| `level_fail` | 失败 | level_id, attempts |
| `scenario_switch` | 场景切换 | from, to |
| `knowledge_update` | 知识更新 | concept_id, mastery_delta |
| `login` | 登录 | student_id |
| `session_end` | 会话结束 | duration, events_count |

---

## 5. 插件系统

### 5.1 Manifest 结构

每个学科插件是一个目录，包含一个 `manifest.json`：

```json
{
  "name": "python-ai-game",
  "display_name": "龙城数据站",
  "version": "1.0.0",
  "subject": { "id": "python", "language": "python", "runtime": "pyodide" },
  "knowledge_graph": { "concepts": [...], "edges": [...] },
  "levels": [...],
  "achievements": [...],
  "ai": { "system_prompt": "...", "evaluation_prompt": "..." },
  "bkt_params": { "p_init": 0.3, ... },
  "ui": { "theme": "cyberpunk", "primary_color": "#00ff88" }
}
```

### 5.2 添加新学科

1. 复制 `plugins/_template/` 目录
2. 修改 `manifest.json` 中的学科配置
3. 创建对应的知识图谱和关卡数据
4. 在 `create_app()` 中指定 plugin_dir

---

## 6. 数据模型

### 6.1 学生数据 (`data/students/{id}.json`)

```json
{
  "id": "S001",
  "name": "张三",
  "level": 3,
  "exp": 450,
  "progress": {
    "level_01": { "status": "completed", "score": 92, "attempts": 2 }
  },
  "achievements": ["first_respond", "data_healer"],
  "knowledge_mastery": { "py_basics": 0.85, "data_structures": 0.45 }
}
```

### 6.2 事件流 (`data/events.jsonl`)

每行一个 JSON 事件，支持按学生ID和时间范围过滤。

### 6.3 知识掌握度 (`data/mastery/{id}.json`)

```json
{
  "py_basics": {
    "mastery": 0.85,
    "history": [{ "score": 1.0, "source": "bkt", "posterior": 0.85, "timestamp": "..." }],
    "last_updated": "2026-05-27T10:00:00"
  }
}
```

---

## 7. 接入指南

### Python AI Game 接入

1. 在 `student/index.html` 中引入框架脚本（替换现有重复代码）
2. 修改 `pages.js` 中的 AI 调用为 `DragonLearn.AI.chat()`
3. 修改 `game-state.js` 为 `DragonLearn.GameState`
4. 在关键交互点添加 `DragonLearn.Tracker.recordXxx()`

### Embedded AI Game 接入

1. 在 `index.html` 中引入框架脚本
2. 提交按钮调用 `DragonLearn.AI.evaluate()` 获取三维评分
3. 添加登录页调用 `DragonLearn.Auth.login()`
4. 知识推荐面板使用 `DragonLearn.Knowledge.getRecommendations()`

---

## 8. 论文支撑

框架设计直接支撑双论文策略：

- **论文A（教改方向）**：知识图谱 + BKT 追踪 + 自适应推荐 → 个性化学习路径实验
- **论文B（技术方向）**：插件化架构 + C-like 转译 + Canvas 物理引擎 + 多模型 AI 调度

共享数据：`POST /api/analytics/export` 和 `POST /api/teacher/export/report` 可导出完整实验数据。

---

## 9. 跨学科自适应教学系统 (v2.0 新增)

### 9.1 设计动机

学生在学习不同学科时，AI 应感知其在其他相关课程中的表现，并据此调整教学策略、答疑深度和出题难度。例如：
- Python 掌握良好的学生在学习嵌入式 C 语言时，可用 Python 概念做类比桥梁
- 嵌入式硬件思维强的学生在学 Python 抽象概念时，可用底层原理帮助理解

### 9.2 新增模块

```
server/
├── skill_mapping.json              # 跨学科技能迁移映射表
├── cross_subject_service.py        # 跨学科迁移引擎核心
├── cross_subject_router.py         # 跨学科 API 路由 (/api/cross-subject/*)
├── adaptive_ai_service.py          # 自适应 AI 教学服务
└── adaptive_ai_router.py           # 自适应 AI 路由 (/api/adaptive-ai/*)

web/js/
└── cross-subject-engine.js         # 前端跨学科适配引擎
```

### 9.3 跨学科技能迁移映射

`skill_mapping.json` 定义了学科间的概念对应关系，每条规则包含：
- `source_subject` / `source_concept`：源学科和概念
- `target_subject` / `target_concept`：目标学科和概念
- `similarity`：概念相似度 (0-1)
- `threshold`：源概念掌握度阈值（超过才触发迁移）
- `transfer_coefficient`：迁移系数（影响 BKT 先验加成）

### 9.4 BKT 跨学科先验调整

```
adjusted_p_init = base_p_init + Σ(source_mastery × transfer_coefficient)
```

当学生在 Python 中掌握 `control_flow`(0.85) 时，学习嵌入式的 `sensor_read` 可获得 0.25 × 0.85 = 0.2125 的先验加成，即初始掌握概率从 0.3 提升到 0.5125。

### 9.5 四种自适应教学策略

| 策略ID | 触发条件 | 教学调整 |
|--------|----------|----------|
| `dual_master` | 两科掌握度均 > 0.8 | 增加挑战性、开放性工程问题、创新解法鼓励 |
| `python_strong` | Python > 0.7, 嵌入式 < 0.4 | Python 类比引导、先展示 Python 代码再转换 C |
| `embedded_strong` | 嵌入式 > 0.7, Python < 0.4 | 硬件比喻解释 Python 抽象、从底层原理过渡 |
| `dual_beginner` | 两科均 < 0.4 | 降低难度、更多提示、手把手引导、高频鼓励 |

### 9.6 API 端点

| 模块 | 前缀 | 核心端点 |
|------|------|----------|
| Cross-Subject | `/api/cross-subject` | `GET /profile/{id}`, `POST /transfer-bonus`, `POST /adaptive-difficulty`, `GET /learning-path/{id}`, `POST /ai-context/{id}` |
| Adaptive AI | `/api/adaptive-ai` | `POST /build-prompt`, `POST /question-context`, `POST /analyze-interaction`, `GET /strategy/{id}` |

### 9.7 前端使用

```javascript
// 加载跨学科画像
const profile = await DragonLearn.CrossSubject.loadProfile('S001');

// 获取自适应难度
const diff = await DragonLearn.CrossSubject.getDifficulty('S001', 'embedded-stm32');

// 获取增强的 AI 系统提示词
const prompt = await DragonLearn.CrossSubject.buildAdaptivePrompt('S001', 'embedded-stm32', basePrompt);

// 获取出行题上下文（难度、题型偏好、提示策略）
const ctx = await DragonLearn.CrossSubject.getQuestionContext('S001', 'embedded-stm32', 'gpio_basics');
```

### 9.8 论文支撑扩展

新增跨学科模块后，论文支撑扩展为：

- **论文A（教改方向）**：知识图谱 + BKT 追踪 + 自适应推荐 + **跨学科迁移学习** → 多学科个性化学习路径实验
- **论文B（技术方向）**：插件化架构 + C-like 转译 + Canvas 物理引擎 + 多模型 AI 调度 + **跨学科画像引擎**
- **论文C（新增 - 认知科学方向）**：技能迁移映射 + BKT 跨学科先验调整 + 自适应教学策略匹配 → 认知诊断与知识迁移效果研究
