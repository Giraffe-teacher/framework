/**
 * 嵌入式仿真科目插件
 * 龙城嵌入式实验室 · STM32F103C8T6 虚拟仿真
 */

// C-to-JS 编译执行器
class EmbeddedExecutor {
  constructor() {
    this._mcu = null;
    this._scenarios = {};
  }

  get language() { return 'c-like'; }

  setMCU(mcu) { this._mcu = mcu; }
  setScenarios(scenarios) { this._scenarios = scenarios; }

  async run(code, context = {}) {
    const startTime = Date.now();
    const mcu = this._mcu;
    if (!mcu) return { output: '', error: 'MCU未初始化', duration: 0 };

    try {
      // C → JS 预处理
      let js = code
        .replace(/\/\/.*/g, '')
        .replace(/\bvoid\s+setup\s*\(\s*\)/g, 'function setup()')
        .replace(/\bvoid\s+loop\s*\(\s*\)/g, 'function loop()')
        .replace(/\b(int|float|double|char|short|long|unsigned|signed|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|void)\s+/g, 'let ')
        .replace(/let\s+let\s+/g, 'let ')
        .replace(/\bHIGH\b/g, '1').replace(/\bLOW\b/g, '0')
        .replace(/\bOUTPUT\b/g, '1').replace(/\bPWM\b/g, '4').replace(/\bINPUT\b/g, '0')
        .replace(/\bINPUT_PULLUP\b/g, '2').replace(/\bANALOG\b/g, '5');

      // 构建API绑定
      const fnArgs = {};
      const fnNames = ['pinMode','digitalWrite','digitalRead','analogWrite','analogRead','delay','millis'];
      fnNames.forEach(n => { if (mcu[n]) fnArgs[n] = mcu[n].bind(mcu); });
      fnArgs['Serial1'] = mcu.Serial1;
      fnArgs['Serial2'] = mcu.Serial2;
      fnArgs['GPIO_Init'] = mcu.pinMode.bind(mcu);
      fnArgs['GPIO_WritePin'] = mcu.digitalWrite.bind(mcu);
      fnArgs['GPIO_ReadPin'] = mcu.digitalRead.bind(mcu);
      fnArgs['TIM_SetCompare'] = mcu.analogWrite.bind(mcu);
      fnArgs['ADC_GetValue'] = mcu.analogRead.bind(mcu);
      fnArgs['HAL_Delay'] = mcu.delay.bind(mcu);
      fnArgs['HAL_GetTick'] = mcu.millis.bind(mcu);

      const allKeys = Object.keys(fnArgs);
      const sandbox = `const {${allKeys.join(',')}} = this;\n${js}\nreturn {setup:typeof setup==='function'?setup:null,loop:typeof loop==='function'?loop:null};`;
      const compiled = new Function(sandbox).call(fnArgs);

      // 重置MCU
      mcu.reset();
      if (context.scenario?.init) context.scenario.init(mcu);

      // 运行setup
      if (compiled.setup) {
        compiled.setup();
      }

      // 设置loop到场景引擎
      if (context.scenario) {
        context.scenario.studentLoop = compiled.loop;
      }

      // 输出引脚状态
      const pwms = mcu.getAllPWMOutputs ? mcu.getAllPWMOutputs() : {};
      const outputs = mcu.getAllDigitalOutputs ? mcu.getAllDigitalOutputs() : {};
      const parts = [];
      for (const [k, v] of Object.entries(pwms)) {
        if (v.pct > 0.01) parts.push(`${k}: ${(v.pct*100).toFixed(0)}% PWM`);
      }
      for (const [k, v] of Object.entries(outputs)) {
        if (v.high) parts.push(`${k}: HIGH`);
      }

      return {
        output: parts.length > 0 ? '引脚状态:\n' + parts.join('\n') : '代码已编译并上传到STM32',
        error: null,
        duration: Date.now() - startTime,
      };
    } catch (e) {
      return {
        output: '',
        error: '编译错误: ' + e.message,
        duration: Date.now() - startTime,
      };
    }
  }

  abort() {
    if (this._mcu) {
      // 清空所有输出
      for (const pin of ['PA0','PA1','PA2','PA3','PA6','PA7','PA8','PB0','PB1','PB2']) {
        this._mcu.analogWrite(pin, 0);
      }
    }
  }
}

// Canvas渲染器
class EmbeddedRenderer {
  constructor() {
    this._canvas = null;
    this._engine = null;
    this._animFrame = null;
  }

  renderWorkspace(container, mission) {
    // Canvas已在HTML中创建
    this._canvas = document.getElementById('sceneCanvas');
    if (!this._canvas) return;

    // 初始化场景引擎（需要MCU和场景数据）
    // 这部分在init()中完成
  }

  init(canvas, mcu, scenario) {
    this._canvas = canvas;
    if (window.ScenarioEngine && canvas && mcu && scenario) {
      this._engine = new ScenarioEngine(canvas, mcu, scenario);
      this._resizeCanvas();
      this._engine.start();

      window.addEventListener('resize', () => this._resizeCanvas());
    }
  }

  _resizeCanvas() {
    if (!this._canvas) return;
    const parent = this._canvas.parentElement;
    if (parent) {
      this._canvas.width = parent.clientWidth;
      this._canvas.height = parent.clientHeight || 400;
      if (this._engine) {
        this._engine.width = this._canvas.width;
        this._engine.height = this._canvas.height;
      }
    }
  }

  setScenario(scenario) {
    if (this._engine) {
      this._engine.setScenario(scenario);
    }
  }

  destroy() {
    if (this._engine) {
      this._engine.stop();
    }
    if (this._animFrame) {
      cancelAnimationFrame(this._animFrame);
    }
  }
}

// 嵌入式仿真科目插件
class EmbeddedSTM32Plugin {
  constructor() {
    this._executor = new EmbeddedExecutor();
    this._renderer = new EmbeddedRenderer();
    this._mcu = null;
    this._currentScenario = null;
    this._scenarios = {};
  }

  get id() { return 'embedded-stm32'; }
  get name() { return '嵌入式仿真'; }
  get description() { return 'STM32F103虚拟仿真，通过代码控制硬件动画'; }
  get icon() { return ' ️'; }
  get executor() { return this._executor; }
  get renderer() { return this._renderer; }

  get missions() {
    return [
      { id: 'cloud_fan', title: '乌云风扇', difficulty: 1, scene: 'GPIO输出+PWM调速', description: '使用PWM控制风扇转速，吹散乌云', knowledge_point: 'gpio_pwm' },
      { id: 'water_pump', title: '水位告警', difficulty: 2, scene: 'ADC采样+阈值判断', description: '读取水位传感器，控制水泵排水', knowledge_point: 'adc_sampling' },
      { id: 'smart_light', title: '智能路灯', difficulty: 2, scene: '传感器+PWM调光', description: '根据光照传感器自动调节路灯亮度', knowledge_point: 'sensor_condition' },
      { id: 'line_car', title: '巡线小车', difficulty: 3, scene: '多传感器协调+状态机', description: '5路红外传感器实现循迹控制', knowledge_point: 'multi_sensor' },
      { id: 'pid_heater', title: '温控孵蛋器', difficulty: 4, scene: 'PID闭环控制', description: '实现PID温度控制算法', knowledge_point: 'pid_control' },
    ];
  }

  get scoringDimensions() {
    return [
      { id: 'correctness', name: '代码正确性', weight: 0.50 },
      { id: 'logic', name: '控制逻辑', weight: 0.30 },
      { id: 'style', name: '代码风格', weight: 0.20 },
    ];
  }

  get achievements() {
    return [
      { id: 'hw_builder', name: '硬件工程师', desc: '完成所有嵌入式场景', icon: ' ️', type: 'mastery' },
      { id: 'pid_tuner', name: 'PID调参师', desc: 'PID孵蛋器场景达到稳定控制', icon: ' ', type: 'skill' },
    ];
  }

  get knowledgeGraph() {
    return 'subjects/embedded-stm32/knowledge-graph.json';
  }

  getSystemPrompt(type, context = {}) {
    const base = '你是龙城嵌入式实验室的AI导师"长颈鹿老师"。你帮助学生学习STM32嵌入式编程。';
    switch (type) {
      case 'chat':
        return base + '使用苏格拉底式提问引导学生理解硬件原理和控制逻辑。不要直接给出完整代码。';
      case 'evaluate':
        return base + '请从代码正确性(50%)、控制逻辑(30%)、代码风格(20%)三个维度评价嵌入式代码。';
      case 'analyze':
        return base + '分析嵌入式代码中的引脚配置错误、逻辑问题和改进建议。';
      default:
        return base;
    }
  }

  async init(container) {
    // 加载STM32模拟器和场景
    if (window.VirtualSTM32F103) {
      this._mcu = new VirtualSTM32F103();
      this._executor.setMCU(this._mcu);
    }

    // 加载场景
    this._scenarios = {
      cloud_fan: window.SCENARIO_CLOUD_FAN,
      water_pump: window.SCENARIO_WATER_PUMP,
      smart_light: window.SCENARIO_SMART_LIGHT,
      line_car: window.SCENARIO_LINE_CAR,
      pid_heater: window.SCENARIO_PID_HEATER,
    };
    this._executor.setScenarios(this._scenarios);

    // 默认场景
    if (this._scenarios.cloud_fan) {
      this._currentScenario = this._scenarios.cloud_fan;
      const canvas = document.getElementById('sceneCanvas');
      if (canvas && this._mcu) {
        this._renderer.init(canvas, this._mcu, this._currentScenario);
      }
    }
  }

  destroy() {
    this._renderer.destroy();
  }

  onLogin(player) {
    // 设置默认代码到编辑器
    if (this._currentScenario?.missionPrompt) {
      CodeEditor.setValue('codeEditor', this._currentScenario.missionPrompt);
    }
  }

  onMissionComplete(missionId, result) {
    if (GameState.progress.completedMissions.length >= 5) {
      GameState.unlockAchievement('hw_builder');
    }
  }

  /**
   * 切换场景
   */
  switchScenario(scenarioId) {
    const scenario = this._scenarios[scenarioId];
    if (!scenario) return;

    this._currentScenario = scenario;
    if (this._mcu) {
      this._mcu.reset();
      this._renderer.setScenario(scenario);
    }

    // 更新编辑器默认代码
    if (scenario.missionPrompt) {
      CodeEditor.setValue('codeEditor', scenario.missionPrompt);
    }
  }
}

window.EmbeddedSTM32Plugin = EmbeddedSTM32Plugin;
