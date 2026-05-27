/**
 * 场景四：巡线小车 · 多传感器协调循迹
 *
 * 知识点：多传感器读取、状态机、GPIO 方向控制
 * 硬件映射：
 *   PA0-PA4 (ADC_CH0-4) → 5 路红外传感器（0=白线, 4095=黑底）
 *   PB0-PB1 (GPIO)      → 左电机正转/反转
 *   PB2-PB3 (GPIO)      → 右电机正转/反转
 *   PA6 (TIM3_CH1)      → 左电机 PWM
 *   PA7 (TIM3_CH2)      → 右电机 PWM
 */

const SCENARIO_LINE_CAR = {
  name: '巡线小车',
  id: 'line_car',
  knowledgePoint: 'multi_sensor',
  difficulty: 3,
  description: '小车偏离了黑色轨道！用 5 路红外传感器让它自动循迹。',
  hardwareMap: {
    'PA0': { role: '红外左2', func: 'ADC_CH0', desc: '最左传感器，读白线(0)/黑底(4095)' },
    'PA1': { role: '红外左1', func: 'ADC_CH1', desc: '左传感器' },
    'PA2': { role: '红外中央', func: 'ADC_CH2', desc: '中央传感器' },
    'PA3': { role: '红外右1', func: 'ADC_CH3', desc: '右传感器' },
    'PA4': { role: '红外右2', func: 'ADC_CH4', desc: '最右传感器' },
    'PA6': { role: '左电机 PWM', func: 'TIM3_CH1', desc: '左轮转速' },
    'PA7': { role: '右电机 PWM', func: 'TIM3_CH2', desc: '右轮转速' },
  },
  missionPrompt: `// STM32F103C8T6 · 巡线小车场景
// PA0-PA4: ADC_CH0-4 → 5路红外传感器 (0=白线, 4095=黑底)
// PA6: TIM3_CH1 → 左电机 PWM (0-255)
// PA7: TIM3_CH2 → 右电机 PWM (0-255)
void setup() {
  GPIO_Init('PA6', PWM); GPIO_Init('PA7', PWM);
}
void loop() {
  int l2 = ADC_GetValue('PA0'); int l1 = ADC_GetValue('PA1');
  int c  = ADC_GetValue('PA2');
  int r1 = ADC_GetValue('PA3'); int r2 = ADC_GetValue('PA4');
  // 中央传感器在白线上 → 直行
  if (c < 500) { TIM_SetCompare('PA6',200); TIM_SetCompare('PA7',200); }
  // 左侧偏向白线 → 左转
  else if (l1 < 500) { TIM_SetCompare('PA6',100); TIM_SetCompare('PA7',200); }
  // 右侧偏向白线 → 右转
  else if (r1 < 500) { TIM_SetCompare('PA6',200); TIM_SetCompare('PA7',100); }
  // 完全偏出 → 慢速找线
  else { TIM_SetCompare('PA6',80); TIM_SetCompare('PA7',120); }
}`,

  init(mcu) {
    this.carX = 400; this.carY = 120;
    this.carAngle = 0;        // 弧度
    this.carSpeed = 0;        // 前进速度
    this.turnRate = 0;        // 转向速度
    this.trackPoints = this._generateTrack();
    this.carTrackIdx = 0;
  },

  _generateTrack() {
    const pts = [];
    // 生成一条蜿蜒的赛道
    for (let t = 0; t < Math.PI * 4; t += 0.05) {
      pts.push({
        x: 250 + t * 30 + Math.sin(t * 1.3) * 150,
        y: 200 + Math.cos(t * 0.7) * 200 + Math.sin(t * 0.5) * 100,
      });
    }
    return pts;
  },

  updateMCUInputs(mcu, dt) {
    // 读取 MCU 电机状态
    const leftMotor = mcu.getPinState('PA6');
    const rightMotor = mcu.getPinState('PA7');
    const leftSpeed = leftMotor.pwmDuty / 255;
    const rightSpeed = rightMotor.pwmDuty / 255;

    // 移动小车
    this.carSpeed = (leftSpeed + rightSpeed) / 2 * 1.5;
    this.turnRate = (rightSpeed - leftSpeed) * 1.5;
    this.carAngle += this.turnRate * dt;
    this.carX += Math.cos(this.carAngle) * this.carSpeed * dt * 60;
    this.carY += Math.sin(this.carAngle) * this.carSpeed * dt * 60;

    // 限制在画布内
    this.carX = Math.max(30, Math.min(770, this.carX));
    this.carY = Math.max(30, Math.min(640, this.carY));

    // 模拟 5 路红外传感器：计算小车相对轨道的位置
    const carOnTrack = this._findClosestTrackPoint();
    const distFromTrack = this._distToTrack(this.carX, this.carY);

    // 传感器模拟：小车偏离越远，传感器读数越高（越偏离白线）
    const sensorSpacing = 20;
    const sensors = [];
    for (let i = -2; i <= 2; i++) {
      const sx = this.carX + Math.cos(this.carAngle + Math.PI/2) * i * sensorSpacing;
      const sy = this.carY + Math.sin(this.carAngle + Math.PI/2) * i * sensorSpacing;
      const sd = this._distToTrack(sx, sy);
      // 偏离白线越远，读数越高
      const reading = Math.round(Math.min(4095, sd * 50 + Math.random() * 50));
      sensors.push(reading);
      mcu.setADCChannel(2 + i, reading);
    }

    mcu.setSensor('sensors', sensors);
    mcu.setSensor('distFromTrack', distFromTrack);
    mcu.setSensor('carOnTrack', distFromTrack < 30);
  },

  _findClosestTrackPoint() {
    let bestDist = Infinity, bestIdx = 0;
    for (let i = 0; i < this.trackPoints.length; i++) {
      const p = this.trackPoints[i];
      const d = Math.hypot(this.carX - p.x, this.carY - p.y);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    return bestIdx;
  },

  _distToTrack(x, y) {
    let minDist = Infinity;
    for (const p of this.trackPoints) {
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < minDist) minDist = d;
    }
    return minDist;
  },

  update(mcu, dt) {},

  renderBackground(ctx, w, h, dt) {
    ctx.fillStyle = '#e8e8d8'; ctx.fillRect(0, 0, w, h);

    // 赛道（黑色，宽 40px）
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 36;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(this.trackPoints[0].x, this.trackPoints[0].y);
    for (let i = 1; i < this.trackPoints.length; i += 4) {
      ctx.lineTo(this.trackPoints[i].x, this.trackPoints[i].y);
    }
    ctx.stroke();

    // 赛道中心白线
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 15]);
    ctx.beginPath();
    ctx.moveTo(this.trackPoints[0].x, this.trackPoints[0].y);
    for (let i = 1; i < this.trackPoints.length; i += 6) {
      ctx.lineTo(this.trackPoints[i].x, this.trackPoints[i].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  },

  render(ctx, mcu, dt) {
    // 小车
    ctx.save();
    ctx.translate(this.carX, this.carY);
    ctx.rotate(this.carAngle);

    // 车身
    ctx.fillStyle = '#3a6fc5';
    ctx.fillRect(-18, -12, 36, 24);
    ctx.fillStyle = '#2a5aa5';
    ctx.fillRect(-20, -10, 4, 20);
    ctx.fillRect(16, -10, 4, 20);

    // 5 个红外传感器
    const sensors = mcu.getSensor('sensors') || [0,0,0,0,0];
    for (let i = -2; i <= 2; i++) {
      const vy = i * 9;
      const val = sensors[i+2] || 0;
      const brightness = 1 - (val / 4095);
      ctx.fillStyle = brightness > 0.5 ? '#fff' : '#444';
      ctx.fillRect(20, vy - 3, 8, 6);
      ctx.fillStyle = brightness > 0.5 ? '#ff0' : '#333';
      ctx.beginPath(); ctx.arc(30, vy, 2, 0, Math.PI * 2); ctx.fill();
    }

    // 轮子
    ctx.fillStyle = '#111';
    ctx.fillRect(-14, -15, 8, 6); ctx.fillRect(6, -15, 8, 6);
    ctx.fillRect(-14, 9, 8, 6); ctx.fillRect(6, 9, 8, 6);

    // 天线
    ctx.strokeStyle = '#888'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(0, -22); ctx.stroke();

    ctx.restore();

    // 传感器值显示
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(10, 10, 220, 55);
    ctx.fillStyle = '#0f0'; ctx.font = '11px monospace';
    ctx.fillText(`L2:${sensors[4]} L1:${sensors[3]} C:${sensors[2]} R1:${sensors[1]} R2:${sensors[0]}`, 18, 30);
    ctx.fillText(`左电机:${mcu.getPinState('PA6').pwmDuty}  右电机:${mcu.getPinState('PA7').pwmDuty}`, 18, 48);

    // 赛道偏离状态
    const dist = mcu.getSensor('distFromTrack') || 0;
    const onTrack = dist < 30;
    ctx.fillStyle = onTrack ? '#0f0' : '#f00';
    ctx.font = '14px bold';
    ctx.fillText(onTrack ? '循迹中' : '偏离轨道！', 18, 68);
  },
};

window.SCENARIO_LINE_CAR = SCENARIO_LINE_CAR;
