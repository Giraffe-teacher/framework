/**
 * 场景一：乌云来袭 · PWM 驱动风扇吹散乌云
 *
 * 知识点：GPIO 输出、PWM 调速、ADC 传感器读取
 * 硬件映射：
 *   PA0 (TIM2_CH1) → 风扇 PWM 控制
 *   PA1 (ADC_CH1)   → 风速传感器
 *   PB0 (GPIO)      → 告警指示灯
 */

const SCENARIO_CLOUD_FAN = {
  name: '乌云来袭',
  id: 'cloud_fan',
  knowledgePoint: 'gpio_pwm',
  difficulty: 1,
  description: '乌云正在逼近数据站！使用 PWM 驱动大风扇，把乌云吹走。',
  hardwareMap: {
    'PA0': { role: '风扇 PWM', func: 'TIM2_CH1', range: '0-255', desc: 'PWM 占空比控制风扇转速，0=停转，255=全速' },
    'PA1': { role: '风速传感器', func: 'ADC_CH1', range: '0-4095', desc: '读取当前风速，数值越大风越大' },
    'PB0': { role: '告警灯', func: 'GPIO Output', desc: 'HIGH 亮红灯告警，LOW 熄灭' },
  },
  missionPrompt: `// STM32F103C8T6 · 乌云风扇场景
// PA0: TIM2_CH1 → 风扇 PWM (0-255)
// PA1: ADC_CH1  → 风速传感器 (0-4095)
// PB0: GPIO PB0 → 告警指示灯
//
// 可用 API:
//   Arduino 风格: pinMode, digitalWrite, analogWrite, analogRead
//   STM32 风格:  GPIO_Init, GPIO_WritePin, TIM_SetCompare, ADC_GetValue
void setup() {
  GPIO_Init('PA0', PWM);     // 配置 PA0 为 PWM 输出 (TIM2_CH1)
  pinMode('PB0', OUTPUT);     // PB0 告警灯
}
void loop() {
  // 读取风速传感器 (ADC_CH1)
  int wind = ADC_GetValue('PA1');
  // 根据风速调节风扇转速
  if (wind < 500) {
    TIM_SetCompare('PA0', 255);  // 风力不足，风扇全速
    GPIO_WritePin('PB0', 1);     // 打开告警灯
  } else if (wind < 2000) {
    TIM_SetCompare('PA0', 150);  // 中等转速
    GPIO_WritePin('PB0', 0);
  } else {
    TIM_SetCompare('PA0', 50);   // 风力足够，低速运转
    GPIO_WritePin('PB0', 0);
  }
}`,

  // ==================== 物理模拟 ====================
  init(mcu) {
    this.clouds = [];
    this.raindrops = [];
    this.fanAngle = 0;
    this.fanSpeedActual = 0;      // 平滑后的风扇转速
    this.windStrength = 0;         // 0-1，当前风力
    this.cloudSpawnTimer = 0;
    this.cloudSpawnInterval = 3.0; // 每 3 秒产生一朵新云
    this.thresholdCleared = false;
    this.cloudsCleared = 0;
    this.totalClouds = 0;
    this.windSensorValue = 0;      // 模拟风速传感器读数

    // 初始生成几朵云
    for (let i = 0; i < 5; i++) {
      this._spawnCloud(i * 0.6);
    }
  },

  _spawnCloud(delayOffset) {
    this.clouds.push({
      x: 800 + Math.random() * 100,           // 从右边进场
      y: 50 + Math.random() * 250,             // 高度随机
      w: 80 + Math.random() * 100,             // 宽度
      h: 40 + Math.random() * 60,              // 高度
      speed: 30 + Math.random() * 40,          // 像素/秒，向左侧移动
      opacity: 0.7 + Math.random() * 0.3,
      spawnDelay: delayOffset || 0,            // 延迟生成（秒）
      active: false,
    });
  },

  // 每帧读取 MCU 状态，向传感器注入数据
  updateMCUInputs(mcu, dt) {
    // 从 MCU 读取 PWM 输出
    const fanPin = mcu.getPinState('PA0');
    const fanDuty = fanPin.pwmDuty / 255;  // 0-1

    // 平滑风扇转速
    const targetSpeed = fanDuty;
    this.fanSpeedActual += (targetSpeed - this.fanSpeedActual) * Math.min(dt * 5, 1);

    // 计算风力（0-1）
    this.windStrength = this.fanSpeedActual;

    // 风速传感器读数：风力 * 4095 + 一些噪声
    this.windSensorValue = (this.windStrength * 3800 + Math.random() * 200);

    // 写入 ADC 通道
    mcu.setADCChannel(1, this.windSensorValue);
    mcu.setSensor('windStrength', this.windStrength);
    mcu.setSensor('windSensor', this.windSensorValue);
  },

  // 物理更新
  update(mcu, dt) {
    // 风扇旋转
    this.fanAngle += this.fanSpeedActual * dt * 20;

    // 云生成
    this.cloudSpawnTimer += dt;
    if (this.cloudSpawnTimer >= this.cloudSpawnInterval) {
      this.cloudSpawnTimer = 0;
      this._spawnCloud(0);
      this.totalClouds++;
    }

    // 云移动：自然向左飘，风扇风力向右推
    // windStrength=0 时云正常左移，windStrength=1 时云被吹回右边
    const naturalDriftLeft = 40 + Math.random() * 30;   // 自然漂移（向左）
    for (const cloud of this.clouds) {
      if (cloud.spawnDelay > 0) { cloud.spawnDelay -= dt; continue; }
      cloud.active = true;
      // 云的移动 = 自然向左 + 风扇向右吹
      const netSpeed = -naturalDriftLeft + this.windStrength * 250;
      cloud.x += netSpeed * dt;
      // 风力足够大时云被吹散（透明度降低）
      if (this.windStrength > 0.5 && cloud.opacity > 0.15) {
        cloud.opacity -= this.windStrength * dt * 0.6;
      } else if (this.windStrength < 0.3 && cloud.opacity < 0.9) {
        cloud.opacity += dt * 0.3;  // 风力小时云恢复不透明
      }
      // 云被吹出右边（吹散）或透明度归零 → 清除
      if (cloud.x > 900 || cloud.opacity < 0.05) {
        if (cloud.active) this.cloudsCleared++;
        cloud.active = false; cloud.toRemove = true;
      }
    }

    // 雨滴（乌云多的时候）
    const totalClouds = this.clouds.filter(c => c.active && c.opacity > 0.5).length;
    if (totalClouds > 3 && Math.random() < 0.3) {
      const c = this.clouds[Math.floor(Math.random() * this.clouds.length)];
      if (c && c.active) {
        this.raindrops.push({
          x: c.x + Math.random() * c.w,
          y: c.y + c.h + Math.random() * 20,
          speed: 300 + Math.random() * 200,
          life: 0,
        });
      }
    }

    // 更新雨滴
    for (const drop of this.raindrops) {
      drop.y += drop.speed * dt;
      drop.life += dt;
    }
    this.raindrops = this.raindrops.filter(d => d.life < 1.5 && d.y < 700);

    // 更新告警灯状态
    const alertPin = mcu.getPinState('PB0');
    // 场景判断：如果云太多且风力不够，强制设置一个传感器值提醒学生
    const cloudNearCenter = this.clouds.filter(c => c.active && c.x < 400 && c.x > 100 && c.opacity > 0.4);
    mcu.setSensor('cloudNearCenter', cloudNearCenter.length);
    mcu.setSensor('cloudCount', this.clouds.filter(c => c.active).length);

    // 清理已移除的云
    this.clouds = this.clouds.filter(c => !c.toRemove);
    if (this.clouds.length < 5 && this.totalClouds > 10) {
      this._spawnCloud(Math.random() * 2);
      this.totalClouds++;
    }
  },

  // ==================== 渲染 ====================
  renderBackground(ctx, w, h, dt) {
    // 天空渐变
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.7);
    const cloudCount = this.clouds.filter(c => c.active && c.opacity > 0.4).length;
    const darken = Math.min(0.6, cloudCount * 0.1);
    skyGrad.addColorStop(0, `rgb(${Math.round(60+darken*60)},${Math.round(120-darken*80)},${Math.round(220-darken*100)})`);
    skyGrad.addColorStop(1, `rgb(${Math.round(175+darken*40)},${Math.round(210-darken*30)},${Math.round(245-darken*30)})`);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // 地面 + 建筑
    ctx.fillStyle = '#5a7a5a';
    ctx.fillRect(0, h * 0.7, w, h * 0.3);

    // 数据站建筑
    this._drawBuilding(ctx, w * 0.35, h * 0.62, 80, h * 0.08, '#667');
    this._drawBuilding(ctx, w * 0.45, h * 0.58, 60, h * 0.12, '#556');
    this._drawBuilding(ctx, w * 0.25, h * 0.64, 50, h * 0.06, '#778');

    // 窗户灯光
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = Math.sin(Date.now()/3000 + i) > 0 ? '#ff8' : '#444';
      ctx.fillRect(w * 0.45 + 8 + (i%3)*16, h * 0.6 + 10 + Math.floor(i/3)*14, 10, 8);
    }
  },

  _drawBuilding(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#444';
    ctx.fillRect(x, y - 8, w, 12);
    // 天线
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + w/2, y - 8);
    ctx.lineTo(x + w/2, y - 30);
    ctx.stroke();
  },

  render(ctx, mcu, dt) {
    const w = ctx.canvas.width, h = ctx.canvas.height;

    // 告警灯（PB0 状态指示）
    const alertPin = mcu.getPinState('PB0');
    const alertOn = alertPin.value > 1.65;
    if (alertOn) {
      const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 300);
      ctx.fillStyle = `rgba(255,0,0,${0.1 + pulse * 0.1})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 告警灯 UI 指示
    const lx = 20, ly = h - 50;
    ctx.fillStyle = '#222';
    ctx.fillRect(lx, ly, 30, 30);
    ctx.fillStyle = alertOn ? '#f00' : '#400';
    ctx.shadowColor = alertOn ? '#f00' : 'transparent';
    ctx.shadowBlur = alertOn ? 15 : 0;
    ctx.beginPath(); ctx.arc(lx + 15, ly + 15, 10, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#aaa';
    ctx.font = '10px monospace';
    ctx.fillText('告警灯 PB0', lx - 5, ly + 48);

    // 大风扇
    const fanCx = 150, fanCy = 500;
    this._drawFan(ctx, fanCx, fanCy, this.fanSpeedActual);

    // 风的效果
    if (this.windStrength > 0.05) {
      const windLines = Math.floor(this.windStrength * 15);
      ctx.strokeStyle = `rgba(200,220,255,${0.2 + this.windStrength * 0.3})`;
      ctx.lineWidth = 1 + this.windStrength;
      for (let i = 0; i < windLines; i++) {
        const wx = fanCx + 80 + (i * 30 % 600);
        const wy = fanCy + (i * 23 % 60 - 30);
        const wlen = 40 + this.windStrength * 80;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + wlen, wy + (Math.random() - 0.5) * 15);
        ctx.stroke();
      }
    }

    // 乌云
    for (const cloud of this.clouds) {
      if (cloud.spawnDelay > 0) continue;
      this._drawCloud(ctx, cloud.x, cloud.y, cloud.w, cloud.h, Math.max(0, cloud.opacity));
    }

    // 雨滴
    ctx.strokeStyle = 'rgba(150,180,255,0.6)';
    ctx.lineWidth = 1;
    for (const drop of this.raindrops) {
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x, drop.y + 12);
      ctx.stroke();
    }

    // 标题
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(w/2 - 100, 8, 200, 30);
    ctx.fillStyle = '#ffa';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('乌云来袭 · 驱动风扇！', w/2, 30);
    ctx.textAlign = 'start';
  },

  _drawFan(ctx, cx, cy, speed) {
    // 底座
    ctx.fillStyle = '#555';
    ctx.fillRect(cx - 10, cy + 30, 20, 40);
    ctx.fillStyle = '#777';
    ctx.fillRect(cx - 25, cy + 68, 50, 10);

    // 支撑杆
    ctx.fillStyle = '#888';
    ctx.fillRect(cx - 4, cy - 10, 8, 45);

    // 防护网
    ctx.strokeStyle = '#999';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 55, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1;
    for (let a = 0; a < 4; a++) {
      const ang = a * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(cx - 52 * Math.cos(ang), cy - 52 * Math.sin(ang));
      ctx.lineTo(cx + 52 * Math.cos(ang), cy + 52 * Math.sin(ang));
      ctx.stroke();
    }

    // 扇叶（3 片，随 speed 旋转）
    const bladeLength = 42;
    for (let i = 0; i < 3; i++) {
      const baseAngle = this.fanAngle + (i * Math.PI * 2 / 3);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(baseAngle);

      // 扇叶形状
      ctx.fillStyle = '#e8e8e8';
      ctx.beginPath();
      ctx.ellipse(bladeLength/2, 0, bladeLength/2, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ccc';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.restore();
    }

    // 中心轴
    ctx.fillStyle = '#444';
    ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#666';
    ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();

    // 转速标签
    ctx.fillStyle = '#ccc';
    ctx.font = '11px monospace';
    ctx.fillText(`fan: ${(speed * 100).toFixed(0)}%`, cx - 30, cy + 85);
    ctx.fillText(`PWM: PA0`, cx - 28, cy + 100);
  },

  _drawCloud(ctx, x, y, w, h, opacity) {
    ctx.save();
    ctx.globalAlpha = opacity;
    const grad = ctx.createRadialGradient(x + w/3, y + h/2, 10, x + w/2, y + h/2, w/1.5);
    grad.addColorStop(0, '#ccc');
    grad.addColorStop(0.6, '#999');
    grad.addColorStop(1, '#777');
    ctx.fillStyle = grad;

    // 云朵由多个椭圆组成
    ctx.beginPath();
    ctx.ellipse(x + w*0.35, y + h*0.5, w*0.35, h*0.45, 0, 0, Math.PI*2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + w*0.6, y + h*0.4, w*0.3, h*0.5, 0, 0, Math.PI*2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + w*0.25, y + h*0.55, w*0.25, h*0.35, 0, 0, Math.PI*2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + w*0.5, y + h*0.35, w*0.4, h*0.6, 0, 0, Math.PI*2);
    ctx.fill();

    // 闪电（偶尔）
    if (Math.random() < 0.001 && opacity > 0.5) {
      ctx.strokeStyle = '#ff8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + w*0.4, y + h*0.5);
      ctx.lineTo(x + w*0.55, y + h*1.2);
      ctx.lineTo(x + w*0.5, y + h*1.4);
      ctx.stroke();
    }

    ctx.restore();
  },
};

window.SCENARIO_CLOUD_FAN = SCENARIO_CLOUD_FAN;
