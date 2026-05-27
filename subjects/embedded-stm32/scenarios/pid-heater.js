/**
 * 场景五：温控孵蛋器 · PID 闭环控制
 *
 * 知识点：PID 控制、PWM、ADC、闭环反馈
 * 硬件映射：
 *   PA0 (ADC_CH0)   → 温度传感器（0=0°C, 4095=50°C）
 *   PA8 (TIM1_CH1)  → 加热器 PWM
 *   PB0 (GPIO)      → 温度正常指示灯
 *   PB1 (GPIO)      → 温度过高告警
 */

const SCENARIO_PID_HEATER = {
  name: '温控孵蛋器',
  id: 'pid_heater',
  knowledgePoint: 'pid_control',
  difficulty: 4,
  description: '孵蛋器温度波动太大！用 PID 算法精准维持 37.5°C。',
  hardwareMap: {
    'PA0': { role: '温度传感器', func: 'ADC_CH0', range: '0-4095', desc: '0-4095 对应 0°C-50°C' },
    'PA8': { role: '加热器 PWM', func: 'TIM1_CH1', range: '0-255', desc: 'PWM 控制加热器功率' },
    'PB0': { role: '温度正常', func: 'GPIO Output', desc: '温度在 37.5±0.5°C 内亮绿灯' },
    'PB1': { role: '温度过高', func: 'GPIO Output', desc: '超过 38°C 亮红灯' },
  },
  missionPrompt: `// STM32F103C8T6 · 温控孵蛋器 PID 场景
// PA0: ADC_CH0  → NTC 温度传感器 (0-4095→0-50°C)
// PA8: TIM1_CH1 → 加热器 PWM (0-255)
// PB0: GPIO PB0 → 温度正常灯  PB1: GPIO PB1 → 过热告警
float Kp = 250, Ki = 15, Kd = 40;
float setpoint = 37.5, integral = 0, lastError = 0;

void setup() {
  GPIO_Init('PA8', PWM); pinMode('PB0', OUTPUT); pinMode('PB1', OUTPUT);
}
void loop() {
  float temp = ADC_GetValue('PA0') * 50.0 / 4095;
  float error = setpoint - temp;
  integral += error * 0.1;
  float derivative = (error - lastError) / 0.1;
  lastError = error;
  float out = Kp*error + Ki*integral + Kd*derivative;
  if (out<0) out=0; if (out>255) out=255;
  TIM_SetCompare('PA8', (int)out);
  GPIO_WritePin('PB0', (error<0.5 && error>-0.5) ? 1 : 0);
  GPIO_WritePin('PB1', temp>38 ? 1 : 0);
  HAL_Delay(100);
}`,

  init(mcu) {
    this.currentTemp = 25.0;       // 当前温度（室温起步）
    this.heaterPower = 0;          // 0-1
    this.setpoint = 37.5;
    this.tempHistory = new Array(200).fill(this.currentTemp);
    this.envTemp = 22.0;           // 环境温度
    this.eggColor = 0;             // 蛋的颜色变化（表示加热程度）
    this.alarmState = 0;
  },

  updateMCUInputs(mcu, dt) {
    // 读取加热器 PWM
    const heaterPin = mcu.getPinState('PA8');
    this.heaterPower = heaterPin.pwmDuty / 255;

    // 物理模拟：加热器升温，环境散热
    const heatingRate = this.heaterPower * 3.0;   // 最大升温 3°C/s
    const coolingRate = (this.currentTemp - this.envTemp) * 0.08;  // 散热系数
    const noise = (Math.random() - 0.5) * 0.02;
    this.currentTemp += (heatingRate - coolingRate + noise) * dt;
    this.currentTemp = Math.max(this.envTemp, Math.min(45, this.currentTemp));

    // 温度历史
    this.tempHistory.push(this.currentTemp);
    if (this.tempHistory.length > 200) this.tempHistory.shift();

    // ADC 映射
    const adcVal = Math.round((this.currentTemp / 50.0) * 4095);
    mcu.setADCChannel(0, adcVal);
    mcu.setSensor('currentTemp', this.currentTemp);
    mcu.setSensor('heaterPower', this.heaterPower);

    // 蛋的颜色
    this.eggColor = Math.min(1, Math.max(0, (this.currentTemp - 35) / 5));
  },

  update(mcu, dt) {},

  renderBackground(ctx, w, h, dt) {
    // 实验室背景
    ctx.fillStyle = '#f5f0e8'; ctx.fillRect(0, 0, w, h);
    // 地板
    ctx.fillStyle = '#d4c9b8'; ctx.fillRect(0, h - 60, w, 60);
    // 工作台
    ctx.fillStyle = '#8B7355'; ctx.fillRect(60, h - 120, w - 120, 60);

    // 温度曲线背景网格
    ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1;
    for (let ty = 100; ty < 300; ty += 40) {
      ctx.beginPath(); ctx.moveTo(450, ty); ctx.lineTo(800, ty); ctx.stroke();
    }
    for (let tx = 450; tx < 810; tx += 50) {
      ctx.beginPath(); ctx.moveTo(tx, 100); ctx.lineTo(tx, 280); ctx.stroke();
    }
    // 目标温度线
    ctx.strokeStyle = 'rgba(0,180,0,0.5)'; ctx.lineWidth = 1;
    ctx.setLineDash([6, 4]);
    const targetY = 280 - (this.setpoint / 50) * 180;
    ctx.beginPath(); ctx.moveTo(450, targetY); ctx.lineTo(800, targetY); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#2a7'; ctx.font = '10px sans-serif';
    ctx.fillText('37.5°C 目标线', 720, targetY - 4);
  },

  render(ctx, mcu, dt) {
    const w = ctx.canvas.width, h = ctx.canvas.height;

    // 孵蛋器
    const boxX = 200, boxY = 320;
    ctx.fillStyle = '#ddd'; ctx.fillRect(boxX, boxY, 160, 120);
    ctx.fillStyle = '#ccc'; ctx.fillRect(boxX - 5, boxY - 5, 170, 130);
    ctx.strokeStyle = '#aaa'; ctx.lineWidth = 3; ctx.strokeRect(boxX - 5, boxY - 5, 170, 130);

    // 观察窗
    const hotGrad = ctx.createRadialGradient(boxX + 80, boxY + 60, 20, boxX + 80, boxY + 60, 60);
    hotGrad.addColorStop(0, `rgba(255,${Math.round(200-this.eggColor*150)},${Math.round(100-this.eggColor*50)},0.3)`);
    hotGrad.addColorStop(1, 'rgba(255,200,100,0.05)');
    ctx.fillStyle = hotGrad;
    ctx.beginPath(); ctx.arc(boxX + 80, boxY + 60, 55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#999'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(boxX + 80, boxY + 60, 55, 0, Math.PI * 2); ctx.stroke();

    // 蛋
    for (let i = 0; i < 3; i++) {
      const ex = boxX + 40 + i * 40;
      const ey = boxY + 70;
      const heatColor = this.eggColor;
      ctx.fillStyle = `rgb(${Math.round(255)})`;
      ctx.fillStyle = `rgb(${Math.round(230+heatColor*25)},${Math.round(210-heatColor*60)},${Math.round(180-heatColor*80)})`;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 16, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ccc'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(ex, ey, 16, 22, 0, 0, Math.PI * 2); ctx.stroke();
    }

    // 加热器指示灯
    const heaterGlow = this.heaterPower;
    ctx.fillStyle = `rgba(255,${Math.round(80*(1-heaterGlow))},0,${0.4+heaterGlow*0.6})`;
    ctx.beginPath(); ctx.arc(boxX + 120, boxY + 15, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#444'; ctx.font = '11px sans-serif';
    ctx.fillText(`加热器: ${(heaterGlow*100).toFixed(0)}%`, boxX + 135, boxY + 20);

    // 告警灯
    const okPin = mcu.getPinState('PB0');
    const alarmPin = mcu.getPinState('PB1');
    if (okPin.value > 1.65) {
      ctx.fillStyle = '#0f0'; ctx.beginPath(); ctx.arc(380, 340, 10, 0, Math.PI * 2); ctx.fill();
    }
    if (alarmPin.value > 1.65) {
      ctx.fillStyle = '#f00'; ctx.beginPath(); ctx.arc(380, 370, 10, 0, Math.PI * 2); ctx.fill();
    }

    // 温度曲线图
    ctx.strokeStyle = '#e74c3c'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < this.tempHistory.length; i++) {
      const tx = 450 + i * ((800 - 450) / 200);
      const ty = 280 - (this.tempHistory[i] / 50) * 180;
      if (i === 0) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    ctx.stroke();

    // 当前温度
    ctx.fillStyle = '#333'; ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`${this.currentTemp.toFixed(1)}°C`, boxX + 20, boxY - 15);
    ctx.fillStyle = '#888'; ctx.font = '12px sans-serif';
    ctx.fillText(`目标: ${this.setpoint}°C`, boxX + 25, boxY + 8);

    // PID 状态面板
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(460, 290, 180, 70);
    ctx.fillStyle = '#333'; ctx.font = '12px monospace';
    const error = this.currentTemp - this.setpoint;
    ctx.fillText(`误差: ${error.toFixed(2)}°C`, 468, 312);
    ctx.fillText(`加热: ${(this.heaterPower*100).toFixed(0)}%`, 468, 332);
    ctx.fillText(`稳定度: ${error < 0.3 ? '精确' : error < 0.8 ? '良好' : '波动'}`, 468, 352);
  },
};

window.SCENARIO_PID_HEATER = SCENARIO_PID_HEATER;
