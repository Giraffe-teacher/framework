/**
 * Python数据处理科目插件
 * 龙城数据站 · 工业物联网传感器数据分析
 */

// 关卡数据
const PYTHON_MISSIONS = [
  {
    id: 'm001', scene: '智慧安防', difficulty: 1, knowledge_point: 'pandas_read_csv',
    title: '温度传感器数据读取与基础统计',
    description: '龙城数据中心3号机房的温度传感器出现异常读数。请读取CSV数据并做基础统计分析。',
    csvFile: 'subjects/python-data/missions/m001-temperature.csv',
    acceptance_criteria: [
      '正确读取CSV文件，显示行数和列名',
      'describe()统计摘要包含所有数值列',
      '温度均值在22-33°C之间',
      '正确统计normal和warning的数量',
    ],
    hints: {
      level_1: '使用 pd.read_csv("文件路径") 读取，然后用 .head() 和 .describe() 查看数据概况。',
      level_2: 'df = pd.read_csv(...); print(df.describe()); print(df["status"].value_counts())',
    },
    starter_code: 'import pandas as pd\nimport numpy as np\n\n# 读取温度传感器数据\ndf = pd.read_csv("m001-temperature.csv")\n\n# 在此编写你的分析代码\nprint(df.head())\n',
  },
  {
    id: 'm002', scene: '智慧安防', difficulty: 2, knowledge_point: 'data_cleaning',
    title: '传感器数据清洗与异常值过滤',
    description: '监控系统导出的数据存在缺失值和异常读数，请先清洗数据再进行分析。',
    csvFile: 'subjects/python-data/missions/m002-cleaning.csv',
    acceptance_criteria: [
      '正确识别并报告缺失值',
      '清洗后数据行数合理',
      '正确过滤异常值（温度>80°C）',
      '输出清洗前后对比报告',
    ],
    hints: {
      level_1: '先用 .isnull().sum() 查看缺失值，用 .dropna() 删除，用布尔索引过滤异常值。',
      level_2: 'clean = df.dropna(); clean = clean[clean["temperature_celsius"] < 80]',
    },
    starter_code: 'import pandas as pd\n\ndf = pd.read_csv("m002-cleaning.csv")\n\n# 1. 检查缺失值\n\n# 2. 清洗数据\n\n# 3. 输出清洗报告\n',
  },
  {
    id: 'm003', scene: '智能制造', difficulty: 3, knowledge_point: 'pandas_groupby_agg',
    title: '产线压力传感器分组聚合分析',
    description: '智能产线部署了3个压力传感器，请按传感器分组生成聚合统计报告。',
    csvFile: 'subjects/python-data/missions/m003-pressure.csv',
    acceptance_criteria: [
      'groupby语法正确',
      '每个传感器输出4项统计指标',
      '告警次数统计正确',
      '找出压力波动最大的传感器',
    ],
    hints: {
      level_1: '使用 df.groupby("sensor_id").agg({"列1": ["mean","max","min","std"]})',
      level_2: 'df.groupby("sensor_id")["pressure_mpa"].apply(lambda x: x.max()-x.min())',
    },
    starter_code: 'import pandas as pd\n\ndf = pd.read_csv("m003-pressure.csv")\n\n# 按传感器分组聚合\n',
  },
  {
    id: 'm004', scene: '智慧农业', difficulty: 3, knowledge_point: 'correlation_analysis',
    title: '温室环境数据关联分析',
    description: '分析温室大棚中温度、湿度、光照、土壤湿度之间的关联关系。',
    csvFile: 'subjects/python-data/missions/m004-greenhouse.csv',
    acceptance_criteria: [
      '正确计算相关系数矩阵',
      '找到与土壤湿度相关性最强的变量',
      '能解释负相关含义',
      '分析结论合理',
    ],
    hints: {
      level_1: '使用 df.corr() 计算相关系数矩阵，.sort_values() 排序。',
      level_2: 'corr_matrix = df.corr(numeric_only=True); soil_corr = corr_matrix["soil_moisture_percent"].sort_values()',
    },
    starter_code: 'import pandas as pd\n\ndf = pd.read_csv("m004-greenhouse.csv")\n\n# 计算相关系数矩阵\n',
  },
  {
    id: 'm005', scene: '智慧安防', difficulty: 4, knowledge_point: 'anomaly_detection',
    title: '振动传感器异常检测与告警标记',
    description: '编写代码自动检测振动异常、标记告警等级，生成巡检报告。',
    csvFile: 'subjects/python-data/missions/m005-vibration.csv',
    acceptance_criteria: [
      '正确应用异常检测规则',
      '异常分级正确（WARN/CRITICAL）',
      '发现异常时温度是否也异常',
      '使用向量化操作而非循环',
    ],
    hints: {
      level_1: '使用 .loc[] 和布尔条件进行向量化操作。',
      level_2: 'anomaly = (df["vibration_mm_s"] < 0.5) | (df["vibration_mm_s"] > 2.5)',
    },
    starter_code: 'import pandas as pd\n\ndf = pd.read_csv("m005-vibration.csv")\n\n# 定义异常规则并标记\n',
  },
  {
    id: 'm006', scene: '智能交通', difficulty: 4, knowledge_point: 'time_series',
    title: '交通流量时序分析与高峰识别',
    description: '分析全天交通流量数据，找出高峰时段，为信号灯配时提供依据。',
    csvFile: 'subjects/python-data/missions/m006-traffic.csv',
    acceptance_criteria: [
      '时间列正确转换',
      '找出早晚高峰时段',
      '滑动平均正确计算',
      '拥堵时段识别正确',
    ],
    hints: {
      level_1: '使用 pd.to_datetime() 转换时间列，.rolling(3).mean() 做滑动平均。',
      level_2: 'df["timestamp"] = pd.to_datetime(df["timestamp"]); df["smooth"] = df["traffic_flow_veh_h"].rolling(3).mean()',
    },
    starter_code: 'import pandas as pd\n\ndf = pd.read_csv("m006-traffic.csv")\n\n# 转换时间列并分析\n',
  },
  {
    id: 'm007', scene: '智慧家居', difficulty: 4, knowledge_point: 'data_visualization',
    title: '智能家居能耗分析',
    description: '分析智能家居全天能耗数据，找出能耗规律并给出节能建议。',
    csvFile: 'subjects/python-data/missions/m007-smarthome.csv',
    acceptance_criteria: [
      '能耗峰谷差计算正确',
      '找出能耗最高的3个时段',
      '分析PM2.5变化规律',
      '节能建议合理',
    ],
    hints: {
      level_1: '用 .nlargest(3, "列名") 找极值，用 .corr() 分析关联。',
      level_2: 'df.nlargest(3, "energy_consumption_kwh"); df[["temperature_celsius","energy_consumption_kwh"]].corr()',
    },
    starter_code: 'import pandas as pd\n\ndf = pd.read_csv("m007-smarthome.csv")\n\n# 能耗分析\n',
  },
  {
    id: 'm008', scene: '智能制造', difficulty: 5, knowledge_point: 'data_merge',
    title: '多点位传感器数据融合分析',
    description: '融合Zone_A和Zone_B两个区域的数据，进行跨区域对比分析。',
    csvFile: 'subjects/python-data/missions/m008-multizone.csv',
    acceptance_criteria: [
      '正确分离两个区域的数据',
      '透视表正确构建',
      'merge操作正确',
      '跨区域对比分析完整',
    ],
    hints: {
      level_1: '分离区域：zone_a = df[df["zone"]=="Zone_A"]。合并：pd.merge(df1, df2, on="timestamp")',
      level_2: 'pd.pivot_table(temp_sensors, values="temperature_celsius", index="timestamp", columns="zone")',
    },
    starter_code: 'import pandas as pd\n\ndf = pd.read_csv("m008-multizone.csv")\n\n# 分离区域并融合分析\n',
  },
];

// Pyodide执行器
class PythonExecutor {
  constructor() {
    this._pyodide = null;
    this._loading = false;
  }

  get language() { return 'python'; }

  async _ensurePyodide() {
    if (this._pyodide) return this._pyodide;
    if (this._loading) {
      // 等待加载完成
      while (this._loading) await new Promise(r => setTimeout(r, 100));
      return this._pyodide;
    }

    this._loading = true;
    try {
      if (!window.loadPyodide) {
        // 加载Pyodide脚本
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/pyodide/v0.25.0/full/pyodide.js';
          script.onload = resolve;
          script.onerror = reject;
          document.head.appendChild(script);
        });
      }

      this._pyodide = await loadPyodide({
        indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.25.0/full/',
      });

      await this._pyodide.loadPackage(['numpy', 'pandas']);
    } catch (e) {
      console.error('Pyodide load failed:', e);
      throw new Error('Python运行环境加载失败: ' + e.message);
    }
    this._loading = false;
    return this._pyodide;
  }

  async run(code, context = {}) {
    const startTime = Date.now();
    try {
      const pyodide = await this._ensurePyodide();

      // 如果有CSV数据，写入虚拟文件系统
      if (context.csvData) {
        pyodide.FS.writeFile('/home/pyodide/data.csv', context.csvData);
      }

      // 如果有CSV文件路径，尝试从网络加载
      if (context.mission?.csvFile) {
        try {
          const res = await fetch(context.mission.csvFile);
          if (res.ok) {
            const csvText = await res.text();
            const fileName = context.mission.csvFile.split('/').pop();
            pyodide.FS.writeFile('/home/pyodide/' + fileName, csvText);
          }
        } catch {}
      }

      // 执行代码，捕获stdout/stderr
      const result = pyodide.runPython(`
import sys, io
_stdout = io.StringIO()
_stderr = io.StringIO()
_old_stdout, _old_stderr = sys.stdout, sys.stderr
sys.stdout, sys.stderr = _stdout, _stderr
_err = None
try:
    exec(${JSON.stringify(code)})
except Exception as e:
    _err = str(type(e).__name__) + ': ' + str(e)
sys.stdout, sys.stderr = _old_stdout, _old_stderr
{'output': _stdout.getvalue(), 'error': _err, 'stderr': _stderr.getvalue()}
      `);

      const data = result.toJs ? result.toJs() : result;
      return {
        output: (data.output || '') + (data.stderr ? '\n[stderr] ' + data.stderr : ''),
        error: data.error,
        duration: Date.now() - startTime,
      };
    } catch (e) {
      return {
        output: '',
        error: e.message,
        duration: Date.now() - startTime,
      };
    }
  }

  abort() {
    // Pyodide不支持中途终止
  }
}

// Python数据处理科目插件
class PythonDataPlugin {
  constructor() {
    this._executor = new PythonExecutor();
    this._missions = PYTHON_MISSIONS;
  }

  get id() { return 'python-data'; }
  get name() { return 'Python数据处理'; }
  get description() { return '工业物联网传感器数据分析，掌握pandas数据处理技能'; }
  get icon() { return ' '; }
  get executor() { return this._executor; }
  get renderer() { return null; } // 使用框架默认DOM渲染
  get missions() { return this._missions; }

  get scoringDimensions() {
    return [
      { id: 'correctness', name: '代码正确性', weight: 0.40 },
      { id: 'business_logic', name: '业务逻辑', weight: 0.35 },
      { id: 'standard', name: '工业规范', weight: 0.25 },
    ];
  }

  get achievements() {
    return [
      { id: 'pandas_master', name: 'Pandas大师', desc: '完成所有Pandas相关关卡', icon: ' ', type: 'mastery' },
      { id: 'data_detective', name: '数据侦探', desc: '成功检测出所有异常值', icon: ' ️', type: 'skill' },
    ];
  }

  get knowledgeGraph() {
    return 'subjects/python-data/knowledge-graph.json';
  }

  getSystemPrompt(type, context = {}) {
    const base = '你是龙城数据站的AI导师"长颈鹿老师"。你帮助学生学习Python数据处理。';
    switch (type) {
      case 'chat':
        return base + '使用苏格拉底式提问引导学生思考，不要直接给出完整答案。鼓励学生自己尝试。';
      case 'evaluate':
        return base + '请从代码正确性(40%)、业务逻辑(35%)、工业规范(25%)三个维度评价代码。给出具体分数和改进建议。';
      case 'analyze':
        return base + '分析代码中的错误和改进空间，给出具体的行号和修复建议。';
      default:
        return base;
    }
  }

  async init(container) {
    // Python科目不需要额外初始化
  }

  destroy() {
    // 清理
  }

  onMissionComplete(missionId, result) {
    // 检查Python特定成就
    const completed = GameState.progress.completedMissions;
    if (completed.length >= 8) {
      GameState.unlockAchievement('pandas_master');
    }
  }
}

// 注册到全局
window.PythonDataPlugin = PythonDataPlugin;
