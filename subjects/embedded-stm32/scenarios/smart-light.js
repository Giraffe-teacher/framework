/**
 * 场景三：智能路灯 · 光敏传感器自动调光
 *
 * 知识点：ADC 传感器读取、条件控制、PWM 调光
 * 硬件映射：
 *   PA1 (ADC_CH1)   → 光敏传感器（0=全黑, 4095=烈日）
 *   PA6 (TIM3_CH1)  → 路灯 PWM（亮度 0-255）
 *   PB0 (GPIO)      → 低光照告警
 */

const SCENARIO_SMART_LIGHT = {
  name: '智能路灯',
  id: 'smart_light',
  knowledgePoint: 'sensor_condition',
  difficulty: 2,
  description: '天色渐暗，用光敏传感器自动调节路灯亮度，节能又安全。',
  hardwareMap: {
    'PA1': { role: '光敏传感器', func: 'ADC_CH1', range: '0-4095', desc: '读取环境光照度，值越小越暗' },
    'PA6': { role: '路灯 PWM', func: 'TIM3_CH1', range: '0-255', desc: 'PWM 控制路灯亮度，0=关，255=最亮' },
    'PB0': { role: '低光照告警', func: 'GPIO Output', desc: '光照<500时亮红灯' },
  },
  missionPrompt: `// STM32F103C8T6 · 智能路灯场景
// PA1: ADC_CH1  → 光敏传感器 (0=全黑, 4095=烈日)
// PA6: TIM3_CH1 → 路灯 PWM (0-255)
// PB0: GPIO PB0 → 低光照告警灯
void setup() {
  GPIO_Init('PA6', PWM);
  pinMode('PB0', OUTPUT);
}
void loop() {
  int light = ADC_GetValue('PA1');  // 读取光照
  if (light < 500) {                // 极暗：告警 + 全亮
    GPIO_WritePin('PB0', 1); TIM_SetCompare('PA6', 255);
  } else if (light < 1500) {        // 偏暗：高亮度
    GPIO_WritePin('PB0', 0);
    int b = 255 - (light - 500) * 128 / 1000;
    TIM_SetCompare('PA6', b);
  } else if (light < 3000) {        // 阴天：低亮度
    TIM_SetCompare('PA6', 64);
  } else {                           // 白天：关灯
    TIM_SetCompare('PA6', 0);
  }
}`,

  init(mcu) {
    this.dayPhase = 0;              // 0-1 昼夜周期
    this.streetLamps = [
      { x: 120, y: 360, h: 100 },
      { x: 320, y: 350, h: 100 },
      { x: 520, y: 355, h: 100 },
      { x: 700, y: 360, h: 100 },
    ];
    this.buildings = [];
    for (let i = 0; i < 12; i++) {
      this.buildings.push({ x: i * 75 + 5, w: 55 + Math.random() * 30, h: 100 + Math.random() * 200 });
    }
    this.stars = [];
    for (let i = 0; i < 50; i++) {
      this.stars.push({ x: Math.random() * 850, y: Math.random() * 250, twinkle: Math.random() * Math.PI * 2 });
    }
  },

  updateMCUInputs(mcu, dt) {
    // 昼夜周期：90 秒一个完整周期
    this.dayPhase = (this.dayPhase + dt / 90) % 1;
    // 用正弦模拟光照曲线（0=正午（光照最强），0.5=午夜（最暗））
    const angle = this.dayPhase * Math.PI * 2;
    const sinVal = Math.cos(angle);  // 1=正午, -1=午夜
    const lightLevel = Math.round(Math.max(50, Math.min(4095, 2047 + sinVal * 2000)));

    mcu.setADCChannel(1, lightLevel);
    mcu.setSensor('lightLevel', lightLevel);
    mcu.setSensor('dayPhase', this.dayPhase);
  },

  update(mcu, dt) {
    this.stars.forEach(s => s.twinkle += dt * (0.5 + Math.random()));
  },

  renderBackground(ctx, w, h, dt) {
    const angle = this.dayPhase * Math.PI * 2;
    const darkness = Math.max(0, -Math.cos(angle)); // 0=白天, 1=黑夜

    // 天空颜色
    const r = Math.round(60 + darkness * 55);
    const g = Math.round(120 + darkness * 40 - Math.cos(angle) * 40);
    const b = Math.round(180 - darkness * 150);
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, `rgb(${r},${g},${b})`);
    skyGrad.addColorStop(0.6, `rgb(${Math.round(r+50)},${Math.round(g+50)},${Math.round(b+40)})`);
    ctx.fillStyle = skyGrad; ctx.fillRect(0, 0, w, h);

    // 星星（只在夜晚可见）
    if (darkness > 0.4) {
      for (const s of this.stars) {
        const alpha = (darkness - 0.4) / 0.6 * (0.5 + 0.5 * Math.sin(s.twinkle));
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.fillRect(s.x, s.y, 2, 2);
      }
    }

    // 月亮
    if (darkness > 0.3) {
      const moonAlpha = (darkness - 0.3) / 0.7;
      ctx.fillStyle = `rgba(255,255,200,${moonAlpha})`;
      ctx.beginPath(); ctx.arc(680, 60, 35, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
      ctx.beginPath(); ctx.arc(695, 50, 28, 0, Math.PI * 2); ctx.fill();
    }

    // 太阳
    if (darkness < 0.7) {
      const sunAlpha = (0.7 - darkness) / 0.7;
      const sunY = 80 + darkness * 200;
      ctx.fillStyle = `rgba(255,240,100,${sunAlpha})`;
      ctx.beginPath(); ctx.arc(150, sunY, 30, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(255,255,200,${sunAlpha * 0.3})`;
      ctx.beginPath(); ctx.arc(150, sunY, 50, 0, Math.PI * 2); ctx.fill();
    }

    // 建筑剪影
    for (const b of this.buildings) {
      ctx.fillStyle = `rgb(${Math.round(40 * darkness)},${Math.round(40 * darkness)},${Math.round(50 * darkness)})`;
      ctx.fillRect(b.x, h - 120 - b.h, b.w, b.h + 40);
      // 窗户灯光
      if (darkness > 0.6) {
        for (let wy = h - 120 - b.h + 15; wy < h - 120; wy += 20) {
          for (let wx = b.x + 8; wx < b.x + b.w - 10; wx += 15) {
            ctx.fillStyle = Math.random() > 0.3 ? '#ff8' : '#333';
            ctx.fillRect(wx, wy, 8, 10);
          }
        }
      }
    }

    // 地面
    ctx.fillStyle = `rgb(${Math.round(80+darkness*30)},${Math.round(120+darkness*20)},${Math.round(60-darkness*30)})`;
    ctx.fillRect(0, h - 80, w, 80);

    // 道路
    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(0, h - 60, w, 30);
    ctx.setLineDash([20, 15]);
    ctx.strokeStyle = '#ccc';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, h - 45); ctx.lineTo(w, h - 45); ctx.stroke();
    ctx.setLineDash([]);
  },

  render(ctx, mcu, dt) {
    const w = ctx.canvas.width, h = ctx.canvas.height;
    const lampPin = mcu.getPinState('PA6');
    const lampBrightness = lampPin.pwmDuty / 255;
    const alertPin = mcu.getPinState('PB0');
    const alertOn = alertPin.value > 1.65;

    // 路灯
    for (const lamp of this.streetLamps) {
      // 灯柱
      ctx.strokeStyle = '#666'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(lamp.x, h - 80); ctx.lineTo(lamp.x, h - 120 - lamp.h); ctx.stroke();
      // 灯罩
      ctx.fillStyle = '#777';
      ctx.fillRect(lamp.x - 12, h - 120 - lamp.h - 12, 24, 18);
      // 灯光光晕
      if (lampBrightness > 0.02) {
        const glowGrad = ctx.createRadialGradient(lamp.x, h - 120 - lamp.h, 5, lamp.x, h - 130 - lamp.h, 40 + lampBrightness * 60);
        glowGrad.addColorStop(0, `rgba(255,240,150,${lampBrightness * 0.9})`);
        glowGrad.addColorStop(0.5, `rgba(255,220,100,${lampBrightness * 0.4})`);
        glowGrad.addColorStop(1, 'rgba(255,200,50,0)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath(); ctx.arc(lamp.x, h - 120 - lamp.h, 40 + lampBrightness * 60, 0, Math.PI * 2); ctx.fill();
      }
    }

    // 告警灯
    if (alertOn) {
      ctx.fillStyle = `rgba(255,0,0,${0.08 + 0.04 * Math.sin(Date.now()/300)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 光照仪表
    const lightLevel = mcu.getSensor('lightLevel') || 0;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(10, 100, 160, 55);
    ctx.fillStyle = '#ffa'; ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`光照: ${lightLevel}`, 20, 124);
    ctx.fillText(`路灯: ${(lampBrightness*100).toFixed(0)}%`, 20, 148);
  },
};

window.SCENARIO_SMART_LIGHT = SCENARIO_SMART_LIGHT;
