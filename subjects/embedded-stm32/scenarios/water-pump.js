/**
 * 场景二：水位告警 · ADC采样 + 流体物理模拟
 * 波方程水面 + 飞溅粒子 + 气泡浮力 + 光影反射 + 进水瀑布
 *
 * 硬件映射：PA0(ADC_CH0)→水位传感器, PB0→水泵, PB1→低水位告警, PB2→高水位告警
 */

const SCENARIO_WATER_PUMP = {
  name: '水位告警',
  id: 'water_pump',
  knowledgePoint: 'adc_sampling',
  difficulty: 2,
  description: '水箱水位正在上涨！使用 ADC 读取水位，控制水泵排水。',
  hardwareMap: {
    'PA0': { role: '水位传感器', func: 'ADC_CH0', range: '0-4095', desc: '读取当前水位高度，值越大水位越高' },
    'PB0': { role: '水泵', func: 'GPIO Output', desc: 'HIGH=开启水泵抽水' },
    'PB1': { role: '低水位告警', func: 'GPIO Output', desc: '水位<800时亮灯' },
    'PB2': { role: '高水位告警', func: 'GPIO Output', desc: '水位>3200时亮灯' },
  },
  missionPrompt: `// STM32F103C8T6 · 水位告警场景
// PA0: ADC_CH0  → 水位传感器 (0=干涸, 4095=满水)
// PB0: GPIO PB0 → 水泵控制 (1=开启排水)
// PB1: GPIO PB1 → 低水位告警灯
// PB2: GPIO PB2 → 高水位告警灯

void setup() {
  pinMode('PB0', OUTPUT);
  pinMode('PB1', OUTPUT);
  pinMode('PB2', OUTPUT);
}

void loop() {
  int water = ADC_GetValue('PA0');  // 读取水位

  if (water > 3200) {
    // 水位过高 → 开启水泵 + 高水位告警
    GPIO_WritePin('PB0', 1);
    GPIO_WritePin('PB2', 1);
    GPIO_WritePin('PB1', 0);
  } else if (water < 800) {
    // 水位过低 → 关闭水泵 + 低水位告警
    GPIO_WritePin('PB0', 0);
    GPIO_WritePin('PB1', 1);
    GPIO_WritePin('PB2', 0);
  } else {
    // 安全范围 → 关闭水泵和告警
    GPIO_WritePin('PB0', 0);
    GPIO_WritePin('PB1', 0);
    GPIO_WritePin('PB2', 0);
  }

  HAL_Delay(100);
}`,

  init(mcu) {
    this.physics = new PhysicsWorld();
    this.physics.gravity = 300;

    // 水的状态
    this.waterLevel = 2500;
    this.waterTarget = 2500;
    this.waterInflowRate = 15;
    this.waterOutflowRate = 0;
    this.pumpRunning = false;

    // 水面波动（波方程简化：多个正弦波叠加）
    this.wavePhases = [0, 1.2, 2.4, 3.6, 4.8];
    this.waveSpeeds = [1.5, 2.0, 1.8, 2.2, 1.6];
    this.waveAmps = [3, 2, 4, 2.5, 3.5];

    // 气泡
    this.bubbles = [];
    this.pumpEmitter = new ParticleEmitter({
      pos: new Vec2(650, 0),
      rate: 0,
      particle: { life: 1.5, size: 4, endSize: 1, color: '#88ccff', minSpeed: 30, maxSpeed: 80, gravity: -80, drag: 0.4 },
      spreadAngle: 0.6,
      baseAngle: -Math.PI / 2,
      active: false,
      maxParticles: 40,
    });
    this.physics.addEmitter(this.pumpEmitter);

    // 进水瀑布粒子
    this.inflowEmitter = new ParticleEmitter({
      pos: new Vec2(112, 240),
      rate: 20,
      particle: { life: 0.6, size: 2.5, endSize: 1, color: '#88bbff', minSpeed: 60, maxSpeed: 140, gravity: 400, drag: 0.1 },
      spreadAngle: 0.2,
      baseAngle: Math.PI / 2,
      active: true,
      maxParticles: 50,
    });
    this.physics.addEmitter(this.inflowEmitter);

    // 排水管出口粒子
    this.outflowActive = false;

    // 飞溅粒子
    this.splashParticles = [];

    // 灯光闪烁
    this.warningFlash = 0;
  },

  _waterY() {
    // 水位映射：waterLevel 0→Y=660, 4095→Y=195
    return 660 - (this.waterLevel / 4095) * 465;
  },

  _waterTopY() {
    return this._waterY();
  },

  updateMCUInputs(mcu, dt) {
    const pumpPin = mcu.getPinState('PB0');
    this.pumpRunning = pumpPin.value > 1.65;
    this.waterOutflowRate = this.pumpRunning ? 40 : 0;

    // 水位变化
    const noise = (Math.random() - 0.5) * 8;
    this.waterLevel += (this.waterInflowRate - this.waterOutflowRate + noise) * dt;
    this.waterLevel = PhysMath.clamp(this.waterLevel, 0, 4095);

    mcu.setADCChannel(0, Math.round(this.waterLevel));
    mcu.setSensor('waterLevel', this.waterLevel);
    mcu.setSensor('pumpRunning', this.pumpRunning);

    // 更新水泵发射器位置
    const wy = this._waterTopY();
    this.pumpEmitter.pos.set(650, wy + 20);
    this.pumpEmitter.active = this.pumpRunning;
    this.pumpEmitter.rate = this.pumpRunning ? 25 : 0;

    // 进水发射器
    this.inflowEmitter.active = true;
    this.inflowEmitter.rate = this.waterLevel < 3500 ? 20 : 3;

    // 排水口粒子
    this.outflowActive = this.pumpRunning;
  },

  update(mcu, dt) {
    this.warningFlash += dt;

    // 更新波动相位
    for (let i = 0; i < this.wavePhases.length; i++) {
      this.wavePhases[i] += this.waveSpeeds[i] * dt;
    }

    // 飞溅粒子（水泵开启时水面波动大）
    if (this.pumpRunning && Math.random() < dt * 6) {
      const sy = this._waterTopY();
      const sx = 620 + Math.random() * 60;
      this.physics.addParticle({
        pos: new Vec2(sx, sy),
        vel: new Vec2(PhysMath.rand(-30, 30), PhysMath.rand(-120, -40)),
        life: PhysMath.rand(0.3, 0.7),
        size: 3,
        endSize: 0.5,
        color: '#aaddff',
        gravity: 400,
        drag: 0.3,
      });
    }

    // 进水口飞溅
    if (Math.random() < dt * 4) {
      const sy = this._waterTopY();
      if (sy > 250) {
        this.physics.addParticle({
          pos: new Vec2(112 + PhysMath.rand(-5, 5), sy + PhysMath.rand(0, 15)),
          vel: new Vec2(PhysMath.rand(-20, 20), PhysMath.rand(-60, -20)),
          life: PhysMath.rand(0.2, 0.5),
          size: 2,
          endSize: 0,
          color: '#ccddff',
          gravity: 200,
          drag: 0.5,
        });
      }
    }

    // 排水口粒子
    if (this.outflowActive && Math.random() < dt * 10) {
      this.physics.addParticle({
        pos: new Vec2(660, 680),
        vel: new Vec2(PhysMath.rand(-10, 10), PhysMath.rand(50, 120)),
        life: PhysMath.rand(0.3, 0.6),
        size: 2.5,
        endSize: 0.5,
        color: '#8899cc',
        gravity: 300,
        drag: 0.2,
      });
    }

    this.physics.update(dt);
  },

  renderBackground(ctx, w, h, dt) {
    // 天空
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.5);
    skyGrad.addColorStop(0, '#3a7bd5'); skyGrad.addColorStop(1, '#7ec8e3');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // 地面
    ctx.fillStyle = '#5a8a5a';
    ctx.fillRect(0, h - 80, w, 80);

    // 墙面背景
    const wallGrad = ctx.createLinearGradient(0, 0, w, 0);
    wallGrad.addColorStop(0, '#c8c0b8'); wallGrad.addColorStop(0.5, '#e0d8d0'); wallGrad.addColorStop(1, '#c8c0b8');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(80, 170, 640, 495);

    // 墙面纹理
    ctx.strokeStyle = 'rgba(0,0,0,0.05)';
    ctx.lineWidth = 1;
    for (let by = 180; by < 660; by += 40) {
      ctx.beginPath(); ctx.moveTo(80, by); ctx.lineTo(720, by); ctx.stroke();
    }

    // 刻度尺
    ctx.strokeStyle = '#777'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 11; i++) {
      const y = 190 + i * 46;
      ctx.beginPath(); ctx.moveTo(55, y); ctx.lineTo(80, y); ctx.stroke();
      ctx.fillStyle = '#555'; ctx.font = '9px monospace';
      ctx.fillText(Math.round(4095 - i * 409), 20, y + 4);
    }

    // 水箱边框
    ctx.strokeStyle = '#888'; ctx.lineWidth = 3;
    ctx.strokeRect(82, 172, 636, 491);
  },

  render(ctx, mcu, dt) {
    const w = ctx.canvas.width, h = ctx.canvas.height;
    const waterTopY = this._waterTopY();

    // === 水体积 ===
    // 多层渐变模拟深度
    const depthFactor = (660 - waterTopY) / 465;
    for (let layer = 0; layer < 3; layer++) {
      const ly = waterTopY + layer * (660 - waterTopY) * 0.25;
      const alpha = 0.5 - layer * 0.12;
      const r = Math.round(20 + layer * 15);
      const g = Math.round(100 + layer * 20);
      const b = Math.round(200 - layer * 10);
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.fillRect(85, ly, 630, 660 - ly);
    }

    // === 水面波浪（波方程叠加） ===
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(85, waterTopY);
    for (let x = 85; x <= 715; x += 2) {
      let waveOffset = 0;
      for (let i = 0; i < this.wavePhases.length; i++) {
        waveOffset += Math.sin(x * 0.02 + this.wavePhases[i]) * this.waveAmps[i];
      }
      ctx.lineTo(x, waterTopY + waveOffset);
    }
    ctx.lineTo(715, 660); ctx.lineTo(85, 660); ctx.closePath();

    // 水面渐变
    const surfaceGrad = ctx.createLinearGradient(0, waterTopY - 10, 0, waterTopY + 30);
    surfaceGrad.addColorStop(0, 'rgba(100,180,240,0.5)');
    surfaceGrad.addColorStop(0.3, 'rgba(40,120,210,0.7)');
    surfaceGrad.addColorStop(1, 'rgba(20,60,160,0.85)');
    ctx.fillStyle = surfaceGrad;
    ctx.fill();
    ctx.restore();

    // === 水面高光反射 ===
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(85, waterTopY - 2);
    for (let x = 85; x <= 715; x += 3) {
      let waveOffset = 0;
      for (let i = 0; i < this.wavePhases.length; i++) {
        waveOffset += Math.sin(x * 0.02 + this.wavePhases[i]) * this.waveAmps[i];
      }
      ctx.lineTo(x, waterTopY + waveOffset - 2);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // === 粒子渲染 ===
    for (const p of this.physics.particles) {
      if (p.pos.y > waterTopY && p.pos.y < 660 && p.pos.x > 85 && p.pos.x < 715) {
        // 水中的气泡
        ctx.save();
        ctx.globalAlpha = p.alpha * 0.6;
        ctx.fillStyle = 'rgba(200,230,255,0.6)';
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (p.pos.y < waterTopY && p.pos.y > 160) {
        // 空中的飞溅水滴
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // 排水出口粒子
      if (p.pos.y > 660 && p.pos.color === '#8899cc') {
        ctx.save();
        ctx.globalAlpha = p.alpha * 0.7;
        ctx.fillStyle = '#8899cc';
        ctx.beginPath();
        ctx.arc(p.pos.x, Math.min(p.pos.y, h), p.size / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // === 进水口 ===
    ctx.fillStyle = '#555';
    RenderUtils.roundRect(ctx, 73, 230, 28, 40, 4);
    ctx.fill();

    // 水管
    ctx.strokeStyle = '#777'; ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(87, 170); ctx.lineTo(87, 235); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(60, 170); ctx.lineTo(114, 170); ctx.stroke();
    ctx.lineCap = 'butt';

    // 水流指示
    const flowAlpha = 0.4 + 0.3 * Math.sin(Date.now() / 500);
    ctx.strokeStyle = `rgba(100,180,255,${flowAlpha})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(87, 175); ctx.lineTo(87, 228); ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#8ab'; ctx.font = '10px sans-serif';
    ctx.fillText('进水', 72, 278);

    // === 水泵 ===
    const pumpX = 630, pumpY = waterTopY + 30;
    const pumpGrad = ctx.createLinearGradient(pumpX, 0, pumpX + 60, 0);
    pumpGrad.addColorStop(0, '#4a4a4a'); pumpGrad.addColorStop(0.5, '#777'); pumpGrad.addColorStop(1, '#4a4a4a');
    ctx.fillStyle = pumpGrad;
    RenderUtils.roundRect(ctx, pumpX, pumpY, 60, 45, 5);
    ctx.fill();

    // 水泵指示灯
    const pumpGlow = this.pumpRunning ? (0.5 + 0.5 * Math.sin(Date.now() / 400)) : 0.2;
    ctx.fillStyle = this.pumpRunning ? `rgba(0,255,100,${pumpGlow})` : '#333';
    ctx.beginPath(); ctx.arc(pumpX + 50, pumpY + 12, 7, 0, Math.PI * 2); ctx.fill();
    if (this.pumpRunning) RenderUtils.drawGlow(ctx, pumpX + 50, pumpY + 12, 12, '#00ff44', pumpGlow * 0.5);

    ctx.fillStyle = '#ddd'; ctx.font = '11px sans-serif';
    ctx.fillText('水泵 PB0', pumpX - 2, pumpY + 62);
    ctx.fillStyle = this.pumpRunning ? '#4f8' : '#888';
    ctx.fillText(this.pumpRunning ? '● 运行中' : '○ 待机', pumpX + 2, pumpY + 78);

    // 排水管
    ctx.strokeStyle = '#666'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(pumpX + 30, pumpY + 45); ctx.lineTo(pumpX + 30, h - 30); ctx.stroke();
    ctx.strokeStyle = '#888'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(pumpX + 30, h - 30); ctx.lineTo(pumpX + 60, h - 30); ctx.stroke();

    // === 告警灯 ===
    const lowAlert = mcu.getPinState('PB1');
    const highAlert = mcu.getPinState('PB2');

    [
      { label: '低水位', y: 380, on: lowAlert.value > 1.65, color: '#ff8800' },
      { label: '高水位', y: 440, on: highAlert.value > 1.65, color: '#ff2200' },
    ].forEach(a => {
      const blink = a.on ? (0.4 + 0.6 * Math.abs(Math.sin(this.warningFlash * 8))) : 0.15;
      const cy = a.y, cx = 45;

      // 光晕
      if (a.on) RenderUtils.drawGlow(ctx, cx, cy, 18, a.color, blink);
      ctx.fillStyle = `rgba(0,0,0,0.5)`;
      ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = a.on ? a.color : '#333';
      ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = '#aaa'; ctx.font = '10px sans-serif';
      ctx.fillText(a.label, cx - 16, cy + 24);
    });

    // === 水位数值 ===
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; RenderUtils.roundRect(ctx, 95, 155, 150, 28, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px monospace';
    ctx.fillText(` 水位: ${Math.round(this.waterLevel)} / 4095`, 105, 175);

    // 水位百分比条
    RenderUtils.drawGauge(ctx, 260, 158, 200, 14, this.waterLevel / 4095,
      this.waterLevel > 3200 ? '#f44' : this.waterLevel < 800 ? '#f84' : '#4af',
      '#222',
      `${(this.waterLevel / 4095 * 100).toFixed(0)}%`);

    // 标题
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; RenderUtils.roundRect(ctx, w / 2 - 100, 6, 200, 30, 8); ctx.fill();
    ctx.fillStyle = '#ffcc44'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(' 水位告警 · ADC采样', w / 2, 27);
    ctx.textAlign = 'start';
  },
};

window.SCENARIO_WATER_PUMP = SCENARIO_WATER_PUMP;
