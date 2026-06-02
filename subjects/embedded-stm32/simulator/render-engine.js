/**
 * DragonLearn · Embedded Physics Render Engine
 * 共享物理渲染引擎：粒子系统、缓动函数、光影效果、帧率无关物理
 *
 * 所有嵌入式场景共享此引擎，每个场景只需定义自己的 setup/update/render 逻辑。
 */

// ==================== 数学工具 ====================
const PhysMath = {
  /** 线性插值 */
  lerp(a, b, t) { return a + (b - a) * t; },
  /** 钳制 */
  clamp(v, min, max) { return Math.max(min, Math.min(max, v)); },
  /** 角度差（弧度） */
  angleDist(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; },
  /** 平滑阻尼 */
  damp(current, target, smoothing, dt) { return current + (target - current) * Math.min(smoothing * dt, 1); },
  /** 范围映射 */
  map(v, inMin, inMax, outMin, outMax) { return outMin + (outMax - outMin) * ((v - inMin) / (inMax - inMin)); },
  /** 2D 向量距离 */
  dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); },
  /** 随机范围 */
  rand(min, max) { return min + Math.random() * (max - min); },
  /** 随机整数 */
  randInt(min, max) { return Math.floor(PhysMath.rand(min, max + 1)); },
  /** 角度转弧度 */
  deg2rad(d) { return d * Math.PI / 180; },
  /** 弧度转角度 */
  rad2deg(r) { return r * 180 / Math.PI; },
};

// ==================== 缓动函数库 ====================
const Easing = {
  linear: t => t,
  inQuad: t => t * t,
  outQuad: t => t * (2 - t),
  inOutQuad: t => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t,
  inCubic: t => t * t * t,
  outCubic: t => (--t) * t * t + 1,
  inOutCubic: t => t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1,
  outElastic: t => { const p = 0.3; return Math.pow(2, -10 * t) * Math.sin((t - p / 4) * (2 * Math.PI) / p) + 1; },
  outBounce: t => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    else if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    else if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    else return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  easeInOut: (t, fn) => t < 0.5 ? fn(2 * t) / 2 : 0.5 + fn(2 * (t - 0.5)) / 2,
};

// ==================== 2D 向量 ====================
class Vec2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  add(v) { this.x += v.x; this.y += v.y; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; return this; }
  scale(s) { this.x *= s; this.y *= s; return this; }
  get length() { return Math.hypot(this.x, this.y); }
  get normalized() { const l = this.length; return l > 0 ? new Vec2(this.x / l, this.y / l) : new Vec2(); }
  set(x, y) { this.x = x; this.y = y; return this; }
  clone() { return new Vec2(this.x, this.y); }
  static fromAngle(angle, length = 1) { return new Vec2(Math.cos(angle) * length, Math.sin(angle) * length); }
}

// ==================== 粒子系统 ====================
class Particle {
  constructor(opts = {}) {
    this.pos = opts.pos ? opts.pos.clone() : new Vec2();
    this.vel = opts.vel ? opts.vel.clone() : new Vec2();
    this.acc = opts.acc ? opts.acc.clone() : new Vec2(0, 0);
    this.life = opts.life ?? 1.0;
    this.maxLife = opts.life ?? 1.0;
    this.size = opts.size ?? 4;
    this.startSize = opts.size ?? 4;
    this.endSize = opts.endSize ?? 0;
    this.color = opts.color ?? '#ffffff';
    this.endColor = opts.endColor ?? this.color;
    this.alpha = opts.alpha ?? 1.0;
    this.rotation = opts.rotation ?? 0;
    this.rotSpeed = opts.rotSpeed ?? 0;
    this.gravity = opts.gravity ?? 0;
    this.drag = opts.drag ?? 0;
    this.alive = true;
  }

  update(dt) {
    this.life -= dt;
    if (this.life <= 0) { this.alive = false; return; }
    this.vel.y += this.gravity * dt;
    if (this.drag > 0) this.vel.scale(1 - this.drag * dt);
    this.vel.add(this.acc.clone().scale(dt));
    this.pos.add(this.vel.clone().scale(dt));
    this.rotation += this.rotSpeed * dt;
    const t = 1 - this.life / this.maxLife;
    this.size = PhysMath.lerp(this.startSize, this.endSize, t);
    this.alpha = 1 - t;
  }

  /** 解析颜色字符串为 rgba */
  static parseColor(colorStr, alpha = 1.0) {
    if (colorStr.startsWith('#')) {
      const hex = colorStr.slice(1);
      let r, g, b;
      if (hex.length === 3) { r = parseInt(hex[0] + hex[0], 16); g = parseInt(hex[1] + hex[1], 16); b = parseInt(hex[2] + hex[2], 16); }
      else { r = parseInt(hex.slice(0, 2), 16); g = parseInt(hex.slice(2, 4), 16); b = parseInt(hex.slice(4, 6), 16); }
      return { r, g, b, a: alpha };
    }
    return { r: 255, g: 255, b: 255, a: alpha };
  }
}

class ParticleEmitter {
  constructor(opts = {}) {
    this.pos = opts.pos ? opts.pos.clone() : new Vec2();
    this.rate = opts.rate ?? 10;              // 每秒发射粒子数
    this.particleConfig = opts.particle ?? {};
    this.spreadAngle = opts.spreadAngle ?? Math.PI * 2;
    this.baseAngle = opts.baseAngle ?? -Math.PI / 2;
    this.active = opts.active ?? true;
    this._accum = 0;
    this.maxParticles = opts.maxParticles ?? 200;
  }

  emit(particles, dt) {
    if (!this.active) return;
    this._accum += this.rate * dt;
    while (this._accum >= 1 && particles.length < this.maxParticles) {
      this._accum -= 1;
      const angle = this.baseAngle + (Math.random() - 0.5) * this.spreadAngle;
      const speed = PhysMath.rand(this.particleConfig.minSpeed ?? 50, this.particleConfig.maxSpeed ?? 200);
      const cfg = { ...this.particleConfig };
      cfg.pos = this.pos.clone();
      cfg.vel = Vec2.fromAngle(angle, speed);
      particles.push(new Particle(cfg));
    }
  }
}

// ==================== 弹簧物理（用于平滑跟随） ====================
class Spring {
  constructor(target = 0, stiffness = 100, damping = 10) {
    this.value = target;
    this.target = target;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  update(dt) {
    const force = (this.target - this.value) * this.stiffness;
    this.velocity += force * dt;
    this.velocity *= Math.exp(-this.damping * dt);
    this.value += this.velocity * dt;
    return this.value;
  }

  set(v) { this.target = v; }
  snap(v) { this.value = this.target = v; this.velocity = 0; }
}

// ==================== 渲染工具 ====================
class RenderUtils {
  /**
   * 绘制发光光晕
   */
  static drawGlow(ctx, x, y, radius, color, intensity = 0.5) {
    const c = Particle.parseColor(color, 1);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, `rgba(${c.r},${c.g},${c.b},${intensity})`);
    grad.addColorStop(0.3, `rgba(${c.r},${c.g},${c.b},${intensity * 0.5})`);
    grad.addColorStop(0.6, `rgba(${c.r},${c.g},${c.b},${intensity * 0.1})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  }

  /**
   * 绘制阴影（地面投影）
   */
  static drawShadow(ctx, x, y, w, h, opacity = 0.3) {
    ctx.fillStyle = `rgba(0,0,0,${opacity})`;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * 绘制闪烁效果
   */
  static drawBlink(ctx, x, y, radius, color, frequency = 4) {
    const alpha = 0.3 + 0.7 * Math.abs(Math.sin(performance.now() / 1000 * frequency));
    const c = Particle.parseColor(color, alpha);
    ctx.fillStyle = `rgba(${c.r},${c.g},${c.b},${c.a})`;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  }

  /**
   * 画圆角矩形
   */
  static roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  /**
   * 绘制仪表盘/进度条
   */
  static drawGauge(ctx, x, y, w, h, value, color, bgColor = '#333', label = '') {
    RenderUtils.roundRect(ctx, x, y, w, h, 3);
    ctx.fillStyle = bgColor; ctx.fill();
    if (value > 0) {
      RenderUtils.roundRect(ctx, x, y, w * Math.min(1, value), h, 3);
      ctx.fillStyle = color; ctx.fill();
    }
    if (label) {
      ctx.fillStyle = '#fff'; ctx.font = '10px monospace'; ctx.textAlign = 'center';
      ctx.fillText(label, x + w / 2, y + h / 2 + 3);
      ctx.textAlign = 'start';
    }
  }

  /**
   * 绘制 HUD 数据面板
   */
  static drawHUDPanel(ctx, x, y, title, items, w = 180) {
    const h = 20 + items.length * 16;
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; RenderUtils.roundRect(ctx, x, y, w, h, 6); ctx.fill();
    ctx.fillStyle = '#0f0'; ctx.font = 'bold 11px monospace'; ctx.fillText(title, x + 8, y + 16);
    ctx.fillStyle = '#ccc'; ctx.font = '10px monospace';
    items.forEach((item, i) => ctx.fillText(item, x + 8, y + 34 + i * 16));
  }
}

// ==================== 物理世界（帧率无关） ====================
class PhysicsWorld {
  constructor() {
    this.gravity = 980;          // px/s²
    this.wind = new Vec2(0, 0);  // 全局风力
    this.particles = [];
    this.emitters = [];
    this._fixedStep = 1 / 120;   // 固定物理步长
    this._accumulator = 0;
  }

  addEmitter(emitter) { this.emitters.push(emitter); }
  removeEmitter(emitter) { this.emitters = this.emitters.filter(e => e !== emitter); }

  addParticle(opts) {
    if (this.particles.length < 500) {
      this.particles.push(new Particle(opts));
    }
  }

  /** 在物理空间中产生爆炸效果 */
  explode(x, y, count = 15, color = '#ff8800', power = 150, life = 0.8) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + PhysMath.rand(-0.3, 0.3);
      const speed = PhysMath.rand(power * 0.5, power);
      this.addParticle({
        pos: new Vec2(x, y),
        vel: Vec2.fromAngle(angle, speed),
        life: PhysMath.rand(life * 0.5, life),
        size: PhysMath.rand(2, 6),
        endSize: 0,
        color: color,
        gravity: 200,
        drag: 0.5,
      });
    }
  }

  update(dt) {
    // 固定步长物理
    this._accumulator += dt;
    while (this._accumulator >= this._fixedStep) {
      this._accumulator -= this._fixedStep;
      this._fixedUpdate(this._fixedStep);
    }
  }

  _fixedUpdate(dt) {
    // 更新粒子
    for (const p of this.particles) p.update(dt);
    this.particles = this.particles.filter(p => p.alive);

    // 更新发射器
    for (const em of this.emitters) em.emit(this.particles, dt);
  }

  /** 获取用于渲染的插值因子 */
  get alpha() { return this._accumulator / this._fixedStep; }

  clear() {
    this.particles = [];
    this.emitters = [];
  }
}

// ==================== 场景基类 ====================
class ScenarioBase {
  constructor() {
    this.physics = new PhysicsWorld();
    this.animTimers = {};       // { name: { elapsed, duration, from, to, easing } }
    this.springs = {};          // { name: Spring }
  }

  init(mcu) { /* override */ }

  /** 添加动画计时器 */
  addTimer(name, duration, easing = Easing.linear) {
    this.animTimers[name] = { elapsed: 0, duration, easing, active: true };
  }

  /** 获取动画进度 0-1 */
  getTimerProgress(name) {
    const t = this.animTimers[name];
    if (!t || !t.active) return 1;
    return Math.min(1, t.elapsed / t.duration);
  }

  /** 更新所有计时器 */
  updateTimers(dt) {
    for (const [name, t] of Object.entries(this.animTimers)) {
      if (t.active) t.elapsed += dt;
    }
  }

  /** 绘制粒子 */
  renderParticles(ctx) {
    for (const p of this.physics.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha * 0.8;
      if (p.rotation) {
        ctx.translate(p.pos.x, p.pos.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /** 在场景画布上绘制标题横幅 */
  renderTitle(ctx, text, w) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    RenderUtils.roundRect(ctx, w / 2 - 140, 6, 280, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#ffcc44'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(text, w / 2, 28);
    ctx.textAlign = 'start';
  }
}

// 导出
window.PhysMath = PhysMath;
window.Easing = Easing;
window.Vec2 = Vec2;
window.Particle = Particle;
window.ParticleEmitter = ParticleEmitter;
window.Spring = Spring;
window.RenderUtils = RenderUtils;
window.PhysicsWorld = PhysicsWorld;
window.ScenarioBase = ScenarioBase;
