/**
 * 场景引擎：Canvas 实时物理动画 + 虚拟外设绑定
 * 每个场景是一个具有 setup/update/render 的对象，
 * 引擎负责每帧读取 STM32 状态、更新物理、渲染画面。
 */

class ScenarioEngine {
  constructor(canvas, virtualMCU, scenario) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mcu = virtualMCU;
    this.scenario = scenario;
    this.width = canvas.width;
    this.height = canvas.height;
    this.dt = 0;
    this.lastTime = 0;
    this.running = false;
    this.animFrameId = null;
    // 首次加载也需要初始化场景
    if (scenario && scenario.init) scenario.init(this.mcu);
  }

  setScenario(scenario) {
    if (this.running) this.stop();
    this.scenario = scenario;
    if (scenario && scenario.init) scenario.init(this.mcu);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this._loop(this.lastTime);
  }

  stop() {
    this.running = false;
    if (this.animFrameId) { cancelAnimationFrame(this.animFrameId); this.animFrameId = null; }
  }

  _loop(now) {
    if (!this.running) return;
    this.dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    // 1. 先跑学生代码 → MCU 引脚状态更新
    if (this.scenario.studentLoop) {
      try { this.scenario.studentLoop(this.mcu); } catch(e) {}
    }

    // 2. 再读 MCU → 写入传感器（拿到最新的 PWM/GPIO 值）
    if (this.scenario.updateMCUInputs) this.scenario.updateMCUInputs(this.mcu, this.dt);

    // 3. 更新物理
    if (this.scenario.update) this.scenario.update(this.mcu, this.dt);

    // 4. 渲染
    this._render();

    this.animFrameId = requestAnimationFrame((t) => this._loop(t));
  }

  _render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    // 背景
    if (this.scenario.renderBackground) this.scenario.renderBackground(ctx, this.width, this.height, this.dt);
    // 场景物件
    if (this.scenario.render) this.scenario.render(ctx, this.mcu, this.dt);
    // 状态 HUD
    this._renderHUD(ctx);
  }

  _renderHUD(ctx) {
    const pwms = this.mcu.getAllPWMOutputs();
    const outputs = this.mcu.getAllDigitalOutputs();
    const entries = [
      ...Object.entries(pwms).map(([k,v]) => `${k}: PWM ${(v.pct*100).toFixed(0)}%`),
      ...Object.entries(outputs).map(([k,v]) => `${k}: ${v.high?'HIGH':'LOW'}`),
    ];
    if (entries.length === 0) return;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(8, 8, 180, 18 + entries.length * 16);
    ctx.font = '11px monospace';
    ctx.fillStyle = '#0f0';
    ctx.fillText('STM32 引脚状态', 16, 24);
    ctx.fillStyle = '#aaa';
    entries.forEach((e, i) => { ctx.fillText(e, 16, 42 + i * 16); });
    ctx.restore();
  }
}

window.ScenarioEngine = ScenarioEngine;
