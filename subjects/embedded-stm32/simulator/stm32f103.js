/**
 * 虚拟 STM32F103C8T6 模拟器
 * 提供与 Arduino/STM32 HAL 一致的 API，映射到 JS 运行环境，
 * 由场景引擎每帧读取引脚状态并更新传感器值。
 */

// STM32F103C8T6 引脚映射
const PIN_MODE = { INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, INPUT_PULLDOWN: 3, PWM: 4, ANALOG: 5 };
const PIN_STATE = { LOW: 0, HIGH: 3.3 };

const GPIO_MAP = {
  PA0:0, PA1:1, PA2:2, PA3:3, PA4:4, PA5:5, PA6:6, PA7:7, PA8:8, PA9:9, PA10:10, PA11:11, PA12:12, PA13:13, PA14:14, PA15:15,
  PB0:16, PB1:17, PB2:18, PB3:19, PB4:20, PB5:21, PB6:22, PB7:23, PB8:24, PB9:25, PB10:26, PB11:27, PB12:28, PB13:29, PB14:30, PB15:31,
  PC13:32, PC14:33, PC15:34,
};

const ADC_CHANNELS = [0,1,2,3,4,5,6,7,8,9]; // PA0-PA7 = CH0-7, PB0=CH8, PB1=CH9

const TIMER_PINS = {
  // TIM1 PWM channels on PA8,PA9,PA10,PA11 (advanced timer)
  PA8:  { timer: 'TIM1', ch: 1 }, PA9:  { timer: 'TIM1', ch: 2 },
  PA10: { timer: 'TIM1', ch: 3 }, PA11: { timer: 'TIM1', ch: 4 },
  // TIM2 PWM channels on PA0,PA1,PA2,PA3
  PA0:  { timer: 'TIM2', ch: 1 }, PA1:  { timer: 'TIM2', ch: 2 },
  PA2:  { timer: 'TIM2', ch: 3 }, PA3:  { timer: 'TIM2', ch: 4 },
  // TIM3 PWM channels on PA6,PA7,PB0,PB1
  PA6:  { timer: 'TIM3', ch: 1 }, PA7:  { timer: 'TIM3', ch: 2 },
  PB0:  { timer: 'TIM3', ch: 3 }, PB1:  { timer: 'TIM3', ch: 4 },
  // TIM4 PWM channels on PB6,PB7,PB8,PB9
  PB6:  { timer: 'TIM4', ch: 1 }, PB7:  { timer: 'TIM4', ch: 2 },
};

class VirtualSTM32F103 {
  constructor() {
    this.pins = new Array(35).fill(null).map(() => ({
      mode: PIN_MODE.INPUT,
      value: 0,
      pwmDuty: 0,
      analogVal: 0,
    }));
    this.adcBuffers = new Array(10).fill(0);   // 10 ADC channels
    this.uartRxBuffers = { 1: [], 2: [], 3: [] };
    this.uartTxData = { 1: '', 2: '', 3: '' };
    this.millisStart = performance.now();
    this.interruptCallbacks = {};               // { pinName: [fn, mode] }
    this.timerCallbacks = {};                   // { timerId: fn }
    this.timers = {};                           // timer state
    this.scenarioData = {};                     // 场景注入的传感器数据
  }

  // ==================== 基础 API ====================
  millis() { return performance.now() - this.millisStart; }
  delay(ms) { this._delayMs += (ms || 0); }

  // ==================== GPIO ====================
  pinMode(pinName, mode) {
    const idx = GPIO_MAP[pinName];
    if (idx === undefined) { console.warn(`[STM32] 未知引脚: ${pinName}`); return; }
    this.pins[idx].mode = mode;
    if (mode === PIN_MODE.PWM) {
      const timerInfo = TIMER_PINS[pinName];
      if (timerInfo) this._initPWM(pinName, timerInfo);
    }
  }

  digitalWrite(pinName, value) {
    const idx = GPIO_MAP[pinName];
    if (idx === undefined) return;
    this.pins[idx].value = value ? PIN_STATE.HIGH : PIN_STATE.LOW;
  }

  digitalRead(pinName) {
    const idx = GPIO_MAP[pinName];
    if (idx === undefined) return PIN_STATE.LOW;
    const pin = this.pins[idx];
    if (pin.mode === PIN_MODE.INPUT || pin.mode === PIN_MODE.INPUT_PULLUP) {
      // 场景可以设置 pin 的虚拟电平
      return pin.value >= 1.65 ? 1 : 0;
    }
    return pin.value >= 1.65 ? 1 : 0;
  }

  analogWrite(pinName, duty) {
    const idx = GPIO_MAP[pinName];
    if (idx === undefined) return;
    if (this.pins[idx].mode !== PIN_MODE.PWM) this.pinMode(pinName, PIN_MODE.PWM);
    this.pins[idx].pwmDuty = Math.max(0, Math.min(255, Math.round(duty)));
    this.pins[idx].value = (this.pins[idx].pwmDuty / 255) * PIN_STATE.HIGH;
  }

  analogRead(pinNameOrCh) {
    if (typeof pinNameOrCh === 'number') {
      return this.adcBuffers[pinNameOrCh] || 0;
    }
    const idx = GPIO_MAP[pinNameOrCh];
    if (idx === undefined) return 0;
    return this.pins[idx].analogVal || 0;
  }

  // ==================== ADC ====================
  /** 场景引擎调用：设置 ADC 通道的值（0-4095, 12-bit） */
  setADCChannel(ch, value) {
    if (ch >= 0 && ch < 10) this.adcBuffers[ch] = Math.round(Math.max(0, Math.min(4095, value)));
  }

  // ==================== UART ====================
  Serial1 = { print: (s) => { this.uartTxData[1] += String(s); }, println: (s) => { this.uartTxData[1] += String(s) + '\n'; }, available: () => this.uartRxBuffers[1].length, read: () => this.uartRxBuffers[1].shift() || -1 };
  Serial2 = { print: (s) => { this.uartTxData[2] += String(s); }, println: (s) => { this.uartTxData[2] += String(s) + '\n'; }, available: () => this.uartRxBuffers[2].length, read: () => this.uartRxBuffers[2].shift() || -1 };
  uartWrite(port, data) { this.uartRxBuffers[port].push(...data); }
  uartRead(port) { return this.uartTxData[port]; }
  uartClear(port) { this.uartTxData[port] = ''; }

  // ==================== 中断 ====================
  attachInterrupt(pinName, callback, mode) {
    this.interruptCallbacks[pinName] = [callback, mode]; // mode: RISING/FALLING/CHANGE
  }
  detachInterrupt(pinName) { delete this.interruptCallbacks[pinName]; }

  /** 场景引擎调用：模拟外部中断触发 */
  triggerInterrupt(pinName, edge) {
    const cb = this.interruptCallbacks[pinName];
    if (cb && (cb[1] === edge || cb[1] === 'CHANGE')) cb[0]();
  }

  // ==================== 场景数据接口 ====================
  /** 场景引擎写入传感器读数 */
  setSensor(name, value) { this.scenarioData[name] = value; }
  getSensor(name) { return this.scenarioData[name]; }

  /** 获取引脚状态（场景引擎渲染用） */
  getPinState(pinName) {
    const idx = GPIO_MAP[pinName];
    if (idx === undefined) return { mode: 0, value: 0, pwm: 0, analog: 0 };
    const p = this.pins[idx];
    return { mode: p.mode, value: p.value, pwmDuty: p.pwmDuty, analogVal: p.analogVal };
  }

  /** 获取所有 PWM 输出引脚及其占空比 */
  getAllPWMOutputs() {
    const result = {};
    for (const [name, info] of Object.entries(TIMER_PINS)) {
      const idx = GPIO_MAP[name];
      if (idx !== undefined && this.pins[idx].mode === PIN_MODE.PWM) {
        result[name] = { duty: this.pins[idx].pwmDuty, pct: this.pins[idx].pwmDuty / 255 };
      }
    }
    return result;
  }

  /** 获取所有 Digital Output 引脚状态 */
  getAllDigitalOutputs() {
    const result = {};
    for (const [name, idx] of Object.entries(GPIO_MAP)) {
      if (this.pins[idx].mode === PIN_MODE.OUTPUT) {
        result[name] = { value: this.pins[idx].value, high: this.pins[idx].value > 1.65 };
      }
    }
    return result;
  }

  // ==================== 内部 ====================
  _initPWM(pinName, timerInfo) {
    if (!this.timers[timerInfo.timer]) {
      this.timers[timerInfo.timer] = { channels: {}, freq: 1000, running: false };
    }
    this.timers[timerInfo.timer].channels[timerInfo.ch] = pinName;
  }

  _delayMs = 0;
  _getDelay() { const d = this._delayMs; this._delayMs = 0; return d; }

  /** 重置模拟器（关卡切换时调用） */
  reset() {
    for (const p of this.pins) {
      p.mode = PIN_MODE.INPUT; p.value = 0; p.pwmDuty = 0; p.analogVal = 0;
    }
    this.adcBuffers.fill(0);
    this.uartRxBuffers = { 1: [], 2: [], 3: [] };
    this.uartTxData = { 1: '', 2: '', 3: '' };
    this.millisStart = performance.now();
    this.interruptCallbacks = {};
    this._delayMs = 0;
  }
}

// 导出全局
window.VirtualSTM32F103 = VirtualSTM32F103;
window.PIN_MODE = PIN_MODE;
window.GPIO_MAP = GPIO_MAP;
window.ADC_CHANNELS = ADC_CHANNELS;
