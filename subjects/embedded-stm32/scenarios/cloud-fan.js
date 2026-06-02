/**
 * 场景一：乌云风扇 · PWM驱动 + 风力场物理
 * 粒子云系统 + 风力场模拟 + 真实重力雨滴 + 闪电效果 + 空气动力学可视化
 *
 * 硬件映射：PA0(TIM2_CH1)→风扇PWM, PA1(ADC_CH1)→风速传感器, PB0→告警灯
 */

const SCENARIO_CLOUD_FAN = {
  name: '乌云风扇',
  id: 'cloud_fan',
  knowledgePoint: 'gpio_pwm',
  difficulty: 1,
  description: '乌云正在逼近数据站！使用 PWM 驱动大风扇，构建风力场吹散乌云。',
  hardwareMap: {
    'PA0': { role: '风扇 PWM', func: 'TIM2_CH1', range: '0-255', desc: 'PWM 占空比控制风扇转速，占空比越大风力越强' },
    'PA1': { role: '风速传感器', func: 'ADC_CH1', range: '0-4095', desc: '读取当前风速，风力越强读数越高' },
    'PB0': { role: '告警灯', func: 'GPIO Output', desc: 'HIGH亮红灯告警，LOW熄灭' },
  },
  missionPrompt: `// STM32F103C8T6 · 乌云风扇场景
// PA0: TIM2_CH1 → 风扇 PWM (0-255，数值越大风力越强)
// PA1: ADC_CH1  → 风速传感器 (0-4095)
// PB0: GPIO PB0 → 告警指示灯
//
// 可用 API:
//   pinMode(pin, mode) | digitalWrite(pin, value)
//   analogWrite(pin, duty) | analogRead(pin)
//   GPIO_Init(pin, mode) | TIM_SetCompare(pin, duty) | ADC_GetValue(pin)
//   GPIO_WritePin(pin, value) | HAL_Delay(ms)

void setup() {
  GPIO_Init('PA0', PWM);       // 配置 PA0 为 PWM 输出 (TIM2_CH1)
  pinMode('PB0', OUTPUT);       // PB0 告警灯
}

void loop() {
  // 读取风速传感器 (ADC_CH1)
  int wind = ADC_GetValue('PA1');

  // 根据风速调节风扇转速
  if (wind < 500) {
    // 风力不足，乌云逼近 → 风扇全速 + 告警
    TIM_SetCompare('PA0', 255);
    GPIO_WritePin('PB0', 1);
  } else if (wind < 2000) {
    // 中等风力 → 维持中等转速
    TIM_SetCompare('PA0', 150);
    GPIO_WritePin('PB0', 0);
  } else {
    // 风力充足 → 低速维持
    TIM_SetCompare('PA0', 50);
    GPIO_WritePin('PB0', 0);
  }

  HAL_Delay(50);
}`,

  // ==================== 初始化 ====================
  init(mcu) {
    this.physics = new PhysicsWorld();
    this.physics.gravity = 400;

    // 风扇状态
    this.fanAngle = 0;
    this.fanSpeedSmoothed = new Spring(0, 8, 5);
    this.windStrength = 0;
    this.windSensorValue = 0;

    // 风力场粒子发射器（从风扇发出）
    this.windEmitter = new ParticleEmitter({
      pos: new Vec2(170, 520),
      rate: 0,
      particle: { life: 1.2, size: 3, endSize: 1, color: '#aaccff', minSpeed: 80, maxSpeed: 300, gravity: 0, drag: 0.3 },
      spreadAngle: 0.4,
      baseAngle: 0,
      active: true,
      maxParticles: 100,
    });
    this.physics.addEmitter(this.windEmitter);

    // 云朵系统：每朵云由多个粒子组成
    this.clouds = [];
    this.cloudSpawnTimer = 0;
    this.cloudSpawnInterval = 4.0;
    this.cloudsCleared = 0;
    this.totalCloudsSpawned = 0;

    // 雨滴
    this.rainActive = false;

    // 初始生成云朵
    for (let i = 0; i < 6; i++) {
      this._spawnCloud(i * 0.8);
    }

    // 建筑物灯光动画
    this.buildingLights = [];
    for (let b = 0; b < 4; b++) {
      for (let w = 0; w < 6; w++) {
        this.buildingLights.push({ phase: Math.random() * Math.PI * 2, speed: 1 + Math.random() * 3 });
      }
    }
  },

  _spawnCloud(delayOffset) {
    this.clouds.push({
      x: 850 + Math.random() * 80,
      y: 40 + Math.random() * 280,
      w: 70 + Math.random() * 120,
      h: 35 + Math.random() * 55,
      opacity: 0.6 + Math.random() * 0.4,
      vx: -(25 + Math.random() * 35),
      spawnDelay: delayOffset || 0,
      active: false,
      toRemove: false,
      flashTimer: 0,
      flashDuration: 0,
      // 内部湍流
      turbulence: Math.random() * Math.PI * 2,
      turbSpeed: 0.5 + Math.random() * 2,
    });
    this.totalCloudsSpawned++;
  },

  // ==================== 传感器更新 ====================
  updateMCUInputs(mcu, dt) {
    const fanPin = mcu.getPinState('PA0');
    const targetSpeed = fanPin.pwmDuty / 255;

    // 平滑风扇转速
    this.fanSpeedSmoothed.set(targetSpeed);
    this.fanSpeedSmoothed.update(dt);
    const actualSpeed = this.fanSpeedSmoothed.value;

    // 计算风力强度 (0-1) — 非线性，模拟空气动力学
    this.windStrength = Math.pow(actualSpeed, 0.7);

    // 风速传感器读数 = 风力 * 3800 + 湍流噪声
    this.windSensorValue = this.windStrength * 3800 + PhysMath.rand(-150, 150);
    mcu.setADCChannel(1, Math.round(PhysMath.clamp(this.windSensorValue, 0, 4095)));
    mcu.setSensor('windStrength', this.windStrength);
    mcu.setSensor('windSensor', this.windSensorValue);

    // 更新风力场发射器
    this.windEmitter.rate = this.windStrength * 60;
    this.windEmitter.particle.minSpeed = 80 + this.windStrength * 300;
    this.windEmitter.particle.maxSpeed = 300 + this.windStrength * 400;

    // 近场云计数
    const nearClouds = this.clouds.filter(c => c.active && c.x < 450 && c.x > 80 && c.opacity > 0.3);
    mcu.setSensor('cloudNearCenter', nearClouds.length);
    mcu.setSensor('cloudCount', this.clouds.filter(c => c.active).length);
  },

  // ==================== 物理更新 ====================
  update(mcu, dt) {
    // 风扇旋转（转速与 PWM 成正比，带惯性）
    this.fanAngle += this.fanSpeedSmoothed.value * dt * 25;

    // 风力场更新
    this.physics.wind.set(this.windStrength * 600, 0);

    // 云生成
    this.cloudSpawnTimer += dt;
    if (this.cloudSpawnTimer >= this.cloudSpawnInterval) {
      this.cloudSpawnTimer = 0;
      this._spawnCloud(0);
    }

    // 更新云朵
    const activeClouds = this.clouds.filter(c => c.active);
    this.rainActive = activeClouds.length > 3;

    for (const cloud of this.clouds) {
      if (cloud.spawnDelay > 0) { cloud.spawnDelay -= dt; continue; }
      cloud.active = true;
      cloud.turbulence += cloud.turbSpeed * dt;

      // 云的移动 = 自然向左漂移 + 风力向右推 + 湍流上下浮动
      const naturalDrift = cloud.vx;
      const windPush = this.windStrength * 280;
      const turbY = Math.sin(cloud.turbulence) * 15;
      cloud.x += (naturalDrift + windPush) * dt;
      cloud.y += turbY * dt;

      // 风力足够大 → 云被吹散（缩小 + 透明度降低）
      if (this.windStrength > 0.4) {
        cloud.opacity -= this.windStrength * dt * 0.7;
        cloud.w *= 1 - this.windStrength * dt * 0.15;
        cloud.h *= 1 - this.windStrength * dt * 0.1;
      } else if (this.windStrength < 0.2 && cloud.opacity < 0.9) {
        // 风力小 → 云重新凝聚
        cloud.opacity += dt * 0.2;
      }

      // 闪电
      if (cloud.opacity > 0.5 && cloud.flashTimer <= 0 && Math.random() < dt * 0.02) {
        cloud.flashTimer = 0.1 + Math.random() * 0.15;
      }
      cloud.flashTimer -= dt;

      // 清除条件
      if (cloud.x > 950 || cloud.opacity < 0.04 || cloud.w < 10) {
        if (cloud.active && !cloud.toRemove) this.cloudsCleared++;
        cloud.toRemove = true;
      }
    }
    this.clouds = this.clouds.filter(c => !c.toRemove);

    // 维持最少云朵
    if (this.clouds.filter(c => c.active).length < 4) {
      this._spawnCloud(0);
    }

    // 雨滴（活跃云多时下雨）
    if (this.rainActive && Math.random() < dt * 8) {
      const c = this.clouds[Math.floor(Math.random() * this.clouds.length)];
      if (c && c.active && c.opacity > 0.3) {
        const rx = c.x + PhysMath.rand(-c.w * 0.4, c.w * 0.4);
        const ry = c.y + c.h * 0.8;
        this.physics.addParticle({
          pos: new Vec2(rx, ry),
          vel: new Vec2(this.windStrength * 50 - 20, PhysMath.rand(200, 450)),
          life: PhysMath.rand(0.6, 1.5),
          size: 1.5,
          endSize: 0.5,
          color: '#8899dd',
          gravity: 300,
          drag: 0.05,
        });
      }
    }

    // 更新全局物理
    this.physics.update(dt);

    // 风扇全速粒子特效
    if (this.windStrength > 0.7 && Math.random() < dt * 10) {
      this.physics.addParticle({
        pos: new Vec2(220, 520 + PhysMath.rand(-30, 30)),
        vel: Vec2.fromAngle(PhysMath.rand(-0.1, 0.1), PhysMath.rand(50, 150)),
        life: 0.4,
        size: 2,
        endSize: 0,
        color: '#ddeeff',
        gravity: 0,
        drag: 2,
      });
    }
  },

  // ==================== 渲染 ====================
  renderBackground(ctx, w, h, dt) {
    // 动态天空 — 云越多越暗，风力越强越亮
    const cloudCount = this.clouds.filter(c => c.active && c.opacity > 0.4).length;
    const darkness = PhysMath.clamp(cloudCount * 0.08, 0, 0.5);
    const windBrightness = this.windStrength * 0.15;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
    const r1 = Math.round(50 + darkness * 80 - windBrightness * 30);
    const g1 = Math.round(110 + darkness * 40 - windBrightness * 20);
    const b1 = Math.round(200 - darkness * 120 + windBrightness * 20);
    skyGrad.addColorStop(0, `rgb(${r1},${g1},${b1})`);
    skyGrad.addColorStop(0.5, `rgb(${Math.round(r1+80)},${Math.round(g1+60)},${Math.round(b1+30)})`);
    skyGrad.addColorStop(1, `rgb(${Math.round(160+darkness*50)},${Math.round(195-darkness*20)},${Math.round(230-darkness*40)})`);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // 远山轮廓
    ctx.fillStyle = `rgb(${Math.round(80+darkness*40)},${Math.round(120+darkness*30)},${Math.round(80+darkness*20)})`;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.7);
    for (let x = 0; x <= w; x += 30) {
      ctx.lineTo(x, h * 0.7 - 15 - Math.sin(x * 0.008) * 30 - Math.sin(x * 0.02 + 1) * 20);
    }
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();

    // 地面
    const groundGrad = ctx.createLinearGradient(0, h * 0.7, 0, h);
    groundGrad.addColorStop(0, `rgb(${Math.round(100+darkness*30)},${Math.round(140+darkness*20)},${Math.round(90+darkness*10)})`);
    groundGrad.addColorStop(1, `rgb(${Math.round(60+darkness*30)},${Math.round(90+darkness*20)},${Math.round(50+darkness*10)})`);
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, h * 0.7, w, h * 0.3);

    // 数据站建筑群
    this._drawBuilding(ctx, w * 0.18, h * 0.64, 55, h * 0.06, '#556', ' 数据站A');
    this._drawBuilding(ctx, w * 0.30, h * 0.60, 70, h * 0.10, '#667', ' 数据站B');
    this._drawBuilding(ctx, w * 0.44, h * 0.62, 65, h * 0.08, '#5a6a6a', '主控中心');
    this._drawBuilding(ctx, w * 0.58, h * 0.66, 45, h * 0.04, '#667', '仓库');

    // 建筑窗户灯光（根据云量变化）
    const lightAlpha = 0.5 + darkness;
    for (let i = 0; i < 20; i++) {
      const bx = 150 + (i % 4) * 80 + (Math.floor(i / 4) % 2) * 15;
      const by = h * 0.65 + (Math.floor(i / 4)) * 18;
      const on = Math.sin(Date.now() / 2000 + i * 1.7) > -0.2;
      ctx.fillStyle = on ? `rgba(255,220,100,${lightAlpha})` : `rgba(60,60,60,${lightAlpha})`;
      ctx.fillRect(bx, by, 8, 7);
    }

    // 如果多云 → 红色氛围光
    if (darkness > 0.25) {
      const alarmAlpha = (darkness - 0.25) * 0.3;
      const alarmGrad = ctx.createRadialGradient(w / 2, h * 0.3, 100, w / 2, h * 0.3, 500);
      alarmGrad.addColorStop(0, `rgba(255,0,0,${alarmAlpha})`);
      alarmGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = alarmGrad;
      ctx.fillRect(0, 0, w, h);
    }
  },

  _drawBuilding(ctx, x, y, w, h, color, label) {
    // 建筑主体
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    // 屋顶
    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(x - 3, y - 8, w + 6, 12);
    // 天线
    ctx.strokeStyle = '#888'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + w / 2, y - 8); ctx.lineTo(x + w / 2, y - 28); ctx.stroke();
    ctx.fillStyle = '#f44';
    ctx.beginPath(); ctx.arc(x + w / 2, y - 28, 3, 0, Math.PI * 2); ctx.fill();
    // 标签
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = '9px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + h + 14);
    ctx.textAlign = 'start';
  },

  render(ctx, mcu, dt) {
    const w = ctx.canvas.width, h = ctx.canvas.height;

    // === 风力场流线 ===
    if (this.windStrength > 0.03) {
      const streamCount = Math.floor(this.windStrength * 20);
      for (let i = 0; i < streamCount; i++) {
        const sx = 200 + (i * 35) % 600;
        const sy = 490 + (i * 17) % 60 - 30;
        const alpha = 0.08 + this.windStrength * 0.25;
        const len = 30 + this.windStrength * 100;
        ctx.strokeStyle = `rgba(180,210,255,${alpha})`;
        ctx.lineWidth = 0.5 + this.windStrength * 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        const waveY = sy + Math.sin(sx * 0.05 + dt * 3) * 8;
        ctx.lineTo(sx + len, waveY);
        ctx.stroke();
      }
    }

    // === 风扇主体 ===
    this._drawFan(ctx, 160, 510);

    // === 粒子风 ===
    this.physics.renderParticles ? this._renderWindParticles(ctx) : null;
    // 手动渲染 wind emitter 粒子
    for (const p of this.physics.particles) {
      if (p.color === '#aaccff' || p.color === '#ddeeff') {
        ctx.save();
        ctx.globalAlpha = p.alpha * 0.5;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // === 雨滴 ===
    for (const p of this.physics.particles) {
      if (p.color === '#8899dd') {
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.strokeStyle = '#8899dd';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.pos.x, p.pos.y);
        ctx.lineTo(p.pos.x - p.vel.x * 0.02, p.pos.y + 8);
        ctx.stroke();
        ctx.restore();
      }
    }

    // === 云朵（粒子风格） ===
    for (const cloud of this.clouds) {
      if (!cloud.active) continue;
      const alpha = PhysMath.clamp(cloud.opacity, 0, 1);
      if (alpha < 0.03) continue;

      ctx.save();
      ctx.globalAlpha = alpha;

      // 云朵主体 — 多个重叠椭圆模拟 fluffy 效果
      const cx = cloud.x, cy = cloud.y;
      const cw = cloud.w, ch = cloud.h;

      // 阴影层
      ctx.fillStyle = `rgba(80,80,100,${alpha * 0.4})`;
      ctx.beginPath();
      ctx.ellipse(cx + 5, cy + 5, cw * 0.5, ch * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // 主体层
      const bodyGrad = ctx.createRadialGradient(cx + cw * 0.3, cy + ch * 0.3, 5, cx, cy, cw * 0.6);
      bodyGrad.addColorStop(0, `rgba(220,220,230,${alpha})`);
      bodyGrad.addColorStop(0.4, `rgba(180,180,200,${alpha * 0.85})`);
      bodyGrad.addColorStop(0.8, `rgba(130,130,160,${alpha * 0.5})`);
      bodyGrad.addColorStop(1, 'rgba(100,100,130,0)');
      ctx.fillStyle = bodyGrad;

      ctx.beginPath();
      ctx.ellipse(cx + cw * 0.3, cy + ch * 0.45, cw * 0.35, ch * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + cw * 0.55, cy + ch * 0.38, cw * 0.3, ch * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + cw * 0.2, cy + ch * 0.5, cw * 0.28, ch * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + cw * 0.45, cy + ch * 0.3, cw * 0.38, ch * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // 高光
      ctx.fillStyle = `rgba(255,255,255,${alpha * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(cx + cw * 0.35, cy + ch * 0.25, cw * 0.15, ch * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();

      // 闪电效果
      if (cloud.flashTimer > 0 && cloud.opacity > 0.4) {
        const flashAlpha = cloud.flashTimer / 0.15;
        ctx.strokeStyle = `rgba(255,255,150,${flashAlpha})`;
        ctx.lineWidth = 2;
        ctx.shadowColor = `rgba(255,255,200,${flashAlpha})`;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        const fx = cx + cw * 0.4, fy = cy + ch * 0.55;
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + 8, fy + ch * 0.5);
        ctx.lineTo(fx + 3, fy + ch * 0.7);
        ctx.lineTo(fx + 15, fy + ch * 0.75);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      ctx.restore();
    }

    // === 告警灯效果 ===
    const alertPin = mcu.getPinState('PB0');
    const alertOn = alertPin.value > 1.65;
    if (alertOn) {
      const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 250);
      ctx.fillStyle = `rgba(255,0,0,${0.06 + pulse * 0.06})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 告警灯指示器
    const alx = 20, aly = h - 55;
    ctx.fillStyle = '#1a1a1a';
    RenderUtils.roundRect(ctx, alx, aly, 36, 36, 6);
    ctx.fill();
    if (alertOn) {
      const pulse = 0.4 + 0.6 * Math.abs(Math.sin(Date.now() / 300));
      RenderUtils.drawGlow(ctx, alx + 18, aly + 18, 18, '#ff0000', pulse);
    }
    ctx.fillStyle = alertOn ? '#ff2222' : '#3a0000';
    ctx.beginPath(); ctx.arc(alx + 18, aly + 18, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#aaa'; ctx.font = '9px monospace';
    ctx.fillText('告警 PB0', alx - 2, aly + 50);

    // === 传感器仪表 ===
    const gx = w - 210, gy = h - 90;
    RenderUtils.drawHUDPanel(ctx, gx, gy, ' 传感器数据', [
      `风速: ${Math.round(this.windSensorValue)} / 4095`,
      `风力: ${(this.windStrength * 100).toFixed(0)}%`,
      `云量: ${this.clouds.filter(c => c.active && c.opacity > 0.3).length}`,
      `吹散: ${this.cloudsCleared} 朵`,
    ], 195);

    // === 风扇功率条 ===
    RenderUtils.drawGauge(ctx, 70, h - 35, 120, 14, this.fanSpeedSmoothed.value, '#0af', '#222', `风扇 ${(this.fanSpeedSmoothed.value * 100).toFixed(0)}%`);

    // === 标题 ===
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    RenderUtils.roundRect(ctx, w / 2 - 110, 6, 220, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#ffcc44'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(' 乌云风扇 · 风力场模拟', w / 2, 27);
    ctx.textAlign = 'start';
  },

  _drawFan(ctx, cx, cy) {
    // 底座阴影
    RenderUtils.drawShadow(ctx, cx, cy + 80, 60, 12, 0.3);

    // 底座
    const baseGrad = ctx.createLinearGradient(cx - 25, 0, cx + 25, 0);
    baseGrad.addColorStop(0, '#3a3a3a'); baseGrad.addColorStop(0.5, '#666'); baseGrad.addColorStop(1, '#3a3a3a');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(cx - 25, cy + 60, 50, 28);
    RenderUtils.roundRect(ctx, cx - 30, cy + 86, 60, 12, 4);
    ctx.fillStyle = '#555';
    ctx.fill();

    // 支撑柱
    const poleGrad = ctx.createLinearGradient(cx - 5, 0, cx + 5, 0);
    poleGrad.addColorStop(0, '#555'); poleGrad.addColorStop(0.5, '#999'); poleGrad.addColorStop(1, '#555');
    ctx.fillStyle = poleGrad;
    ctx.fillRect(cx - 5, cy - 15, 10, 80);

    // 防护网（金属网格）
    ctx.strokeStyle = '#777'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, 58, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#666'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, 54, 0, Math.PI * 2); ctx.stroke();

    // 网格线
    ctx.lineWidth = 0.8; ctx.strokeStyle = 'rgba(150,150,150,0.4)';
    for (let a = 0; a < 6; a++) {
      const ang = a * Math.PI / 6;
      ctx.beginPath();
      ctx.moveTo(cx - 54 * Math.cos(ang), cy - 54 * Math.sin(ang));
      ctx.lineTo(cx + 54 * Math.cos(ang), cy + 54 * Math.sin(ang));
      ctx.stroke();
    }

    // 扇叶（3片 + 运动模糊效果）
    const bladeLen = 44;
    for (let i = 0; i < 3; i++) {
      const baseAngle = this.fanAngle + (i * Math.PI * 2 / 3);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(baseAngle);

      // 运动模糊（多画几个半透明扇叶）
      if (this.fanSpeedSmoothed.value > 0.3) {
        for (let blur = 1; blur <= 2; blur++) {
          ctx.save();
          ctx.rotate(blur * 0.06);
          ctx.globalAlpha = 0.15 / blur;
          ctx.fillStyle = '#ddd';
          ctx.beginPath();
          ctx.ellipse(bladeLen / 2, 0, bladeLen / 2, 13, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 主扇叶
      ctx.globalAlpha = 1;
      const bladeGrad = ctx.createLinearGradient(0, -13, 0, 13);
      bladeGrad.addColorStop(0, '#f0f0f0');
      bladeGrad.addColorStop(0.5, '#e0e0e0');
      bladeGrad.addColorStop(1, '#c8c8c8');
      ctx.fillStyle = bladeGrad;
      ctx.beginPath();
      ctx.ellipse(bladeLen / 2, 0, bladeLen / 2, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#aaa'; ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.restore();
    }

    // 中心轴
    ctx.fillStyle = '#333';
    ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill();
    const hubGrad = ctx.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, 9);
    hubGrad.addColorStop(0, '#888'); hubGrad.addColorStop(1, '#333');
    ctx.fillStyle = hubGrad;
    ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();

    // 中心螺丝
    ctx.fillStyle = '#555';
    ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
  },
};

window.SCENARIO_CLOUD_FAN = SCENARIO_CLOUD_FAN;
