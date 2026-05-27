/**
 * 场景二：水位告警 · ADC 采样控制水泵
 *
 * 知识点：ADC 采样（analogRead）、条件判断、GPIO 输出
 * 硬件映射：
 *   PA0 (ADC_CH0)   → 水位传感器（0=干涸, 4095=满水）
 *   PB0 (GPIO)      → 水泵开关（HIGH=开启抽水）
 *   PB1 (GPIO)      → 低水位告警灯
 *   PB2 (GPIO)      → 高水位告警灯
 */

const SCENARIO_WATER_PUMP = {
  name: '水位告警',
  id: 'water_pump',
  knowledgePoint: 'adc_sampling',
  difficulty: 2,
  description: '水箱水位正在上涨！使用 ADC 读取水位，控制水泵排水。',
  hardwareMap: {
    'PA0': { role: '水位传感器', func: 'ADC_CH0', range: '0-4095', desc: '读取当前水位高度，0=干涸，4095=满水' },
    'PB0': { role: '水泵', func: 'GPIO Output', desc: 'HIGH=开启水泵抽水，LOW=关闭' },
    'PB1': { role: '低水位告警', func: 'GPIO Output', desc: 'HIGH=亮灯，低于阈值时告警' },
    'PB2': { role: '高水位告警', func: 'GPIO Output', desc: 'HIGH=亮灯，高于阈值时告警' },
  },
  missionPrompt: `// STM32F103C8T6 · 水位告警场景
// PA0: ADC_CH0  → 水位传感器 (0=干涸, 4095=满水)
// PB0: GPIO PB0 → 水泵控制 (1=开启排水)
// PB1: GPIO PB1 → 低水位告警灯
// PB2: GPIO PB2 → 高水位告警灯
void setup() {
  pinMode('PB0', OUTPUT); pinMode('PB1', OUTPUT); pinMode('PB2', OUTPUT);
}
void loop() {
  int water = ADC_GetValue('PA0');  // 读取水位
  if (water > 3200) {               // 水位过高
    GPIO_WritePin('PB0', 1); GPIO_WritePin('PB2', 1); GPIO_WritePin('PB1', 0);
  } else if (water < 800) {         // 水位过低
    GPIO_WritePin('PB0', 0); GPIO_WritePin('PB1', 1); GPIO_WritePin('PB2', 0);
  } else {                          // 安全范围
    GPIO_WritePin('PB0', 0); GPIO_WritePin('PB1', 0); GPIO_WritePin('PB2', 0);
  }
}`,

  init(mcu) {
    this.waterLevel = 2500;          // 初始水位（模拟值 0-4095）
    this.waterInflowRate = 12;       // 进水速度（/秒）
    this.waterOutflowRate = 0;       // 排水速度
    this.pumpRunning = false;
    this.warningFlash = 0;
    this.ripples = [];
    this.bubbles = [];
  },

  updateMCUInputs(mcu, dt) {
    // 读取水泵状态
    const pumpPin = mcu.getPinState('PB0');
    this.pumpRunning = pumpPin.value > 1.65;

    // 计算排水速度
    this.waterOutflowRate = this.pumpRunning ? 35 : 0;

    // 水位变化 = 进水 - 排水 + 随机扰动
    const noise = (Math.random() - 0.5) * 10;
    this.waterLevel += (this.waterInflowRate - this.waterOutflowRate + noise) * dt;
    this.waterLevel = Math.max(0, Math.min(4095, this.waterLevel));

    // 写入 ADC
    mcu.setADCChannel(0, Math.round(this.waterLevel));
    mcu.setSensor('waterLevel', this.waterLevel);
    mcu.setSensor('pumpRunning', this.pumpRunning);
  },

  update(mcu, dt) {
    // 警报闪烁计时器
    this.warningFlash += dt;

    // 水面波纹
    if (Math.random() < 0.2) {
      this.ripples.push({ x: 150 + Math.random() * 500, y: 0, life: 0, speed: 15 + Math.random() * 10, size: 5 + Math.random() * 8 });
    }
    for (const r of this.ripples) { r.life += dt; r.y = this._waterY() + r.life * r.speed * 0.5; }
    this.ripples = this.ripples.filter(r => r.life < 1.5);

    // 水泵气泡
    if (this.pumpRunning && Math.random() < 0.4) {
      this.bubbles.push({ x: 400 + Math.random() * 30, y: this._waterY() + 20, life: 0, vy: -60 - Math.random() * 40 });
    }
    for (const b of this.bubbles) { b.y += b.vy * dt; b.life += dt; }
    this.bubbles = this.bubbles.filter(b => b.life < 2);
  },

  _waterY() {
    return 650 - (this.waterLevel / 4095) * 450;  // 水位越高 Y 越小
  },

  renderBackground(ctx, w, h, dt) {
    // 天空
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, '#4a90d9'); skyGrad.addColorStop(0.6, '#87ceeb');
    ctx.fillStyle = skyGrad; ctx.fillRect(0, 0, w, h);

    // 地面
    ctx.fillStyle = '#5a8a5a'; ctx.fillRect(0, h - 80, w, 80);

    // 水箱背景墙
    ctx.fillStyle = '#d5d0c8';
    ctx.fillRect(120, 180, 560, 470);

    // 水箱刻度线
    ctx.strokeStyle = '#888'; ctx.lineWidth = 1;
    for (let i = 0; i < 11; i++) {
      const y = 200 + i * 44;
      ctx.beginPath(); ctx.moveTo(90, y); ctx.lineTo(120, y); ctx.stroke();
      ctx.fillStyle = '#666'; ctx.font = '10px monospace';
      ctx.fillText(Math.round(4095 - i * 409), 48, y + 4);
    }
  },

  render(ctx, mcu, dt) {
    const w = ctx.canvas.width, h = ctx.canvas.height;
    const waterY = this._waterY();

    // 水箱里的水
    const waterGrad = ctx.createLinearGradient(0, h, 0, waterY);
    waterGrad.addColorStop(0, 'rgba(30,120,220,0.6)');
    waterGrad.addColorStop(0.5, 'rgba(50,150,240,0.7)');
    waterGrad.addColorStop(1, 'rgba(20,80,180,0.8)');
    ctx.fillStyle = waterGrad;
    ctx.beginPath(); ctx.roundRect(122, waterY, 556, 650 - waterY, 0); ctx.fill();

    // 水面波纹
    for (const r of this.ripples) {
      if (r.y < waterY) continue;
      ctx.strokeStyle = `rgba(200,230,255,${1 - r.life/1.5})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, r.size, r.size * 0.3, 0, 0, Math.PI * 2); ctx.stroke();
    }

    // 气泡
    for (const b of this.bubbles) {
      ctx.fillStyle = `rgba(200,230,255,${1 - b.life/2})`;
      ctx.beginPath(); ctx.arc(b.x, b.y, 3, 0, Math.PI * 2); ctx.fill();
    }

    // 水泵
    const pumpX = 650, pumpY = waterY + 40;
    ctx.fillStyle = '#555';
    ctx.fillRect(pumpX - 15, pumpY - 10, 50, 40);
    ctx.fillStyle = this.pumpRunning ? '#2e7' : '#644';
    ctx.beginPath(); ctx.arc(pumpX + 10, pumpY + 10, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ccc'; ctx.font = '12px sans-serif';
    ctx.fillText('水泵 PB0', pumpX - 15, pumpY + 60);
    ctx.fillText(this.pumpRunning ? '排水中...' : '待机', pumpX - 10, pumpY + 76);

    // 水管
    ctx.strokeStyle = '#888'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(pumpX + 10, pumpY); ctx.lineTo(pumpX + 10, waterY + 80); ctx.stroke();

    // 进水口（左侧）
    ctx.fillStyle = '#666';
    ctx.fillRect(100, 250, 22, 30);
    ctx.fillStyle = '#88b';
    ctx.font = '11px sans-serif';
    ctx.fillText('进水', 90, 298);

    // 告警灯
    const lowAlert = mcu.getPinState('PB1');
    const highAlert = mcu.getPinState('PB2');

    [{ pin: 'PB1', x: 40, y: 400, label: '低水位', on: lowAlert.value > 1.65 },
     { pin: 'PB2', x: 40, y: 460, label: '高水位', on: highAlert.value > 1.65 },
    ].forEach(alert => {
      const pulse = alert.on ? (0.5 + 0.5 * Math.sin(this.warningFlash * 8)) : 0;
      ctx.fillStyle = alert.on ? `rgba(255,${Math.round(80+100*pulse)},0,${0.6+0.4*pulse})` : '#333';
      ctx.beginPath(); ctx.arc(alert.x, alert.y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#aaa'; ctx.font = '10px sans-serif';
      ctx.fillText(alert.label, alert.x - 18, alert.y + 22);
    });

    // 水位数值
    ctx.fillStyle = '#fff'; ctx.font = 'bold 16px monospace';
    ctx.fillText(`水位: ${Math.round(this.waterLevel)} / 4095`, 140, 160);

    // 标题
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(w/2 - 100, 8, 200, 30);
    ctx.fillStyle = '#ffa'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('水位告警 · ADC 采样', w/2, 30); ctx.textAlign = 'start';
  },
};

window.SCENARIO_WATER_PUMP = SCENARIO_WATER_PUMP;
