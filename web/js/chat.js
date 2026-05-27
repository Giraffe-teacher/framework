/**
 * DragonLearn Framework · Chat Component
 * 可复用的 AI 对话面板 — 支持嵌入到任意页面
 * 
 * 用法:
 *   DragonLearn.Chat.init({ container: '#chatPanel', serverUrl: 'http://localhost:8766' });
 *   DragonLearn.Chat.open();
 */

DragonLearn.Chat = (function() {
  let _container = null;
  let _isOpen = false;
  let _loading = false;
  let _onSendHook = null; // 学科特定钩子：追加上下文

  /**
   * 初始化聊天面板
   * @param {Object} opts - { container, contextBuilder }
   */
  function init(opts = {}) {
    _container = typeof opts.container === 'string' 
      ? document.querySelector(opts.container) 
      : opts.container;
    
    if (opts.contextBuilder) _onSendHook = opts.contextBuilder;
    
    if (!_container) {
      console.warn('[Chat] 容器不存在，聊天面板不会渲染');
      return;
    }
    
    _render();
  }

  function _render() {
    _container.innerHTML = `
      <div class="dl-chat-header" id="dlChatHeader">
        <div class="dl-chat-title">
          <span class="dl-chat-dot"></span>
          <span>AI 导师</span>
        </div>
        <span class="dl-chat-chevron" id="dlChatChevron">&#9654;</span>
      </div>
      <div class="dl-chat-body" id="dlChatBody">
        <div class="dl-chat-messages" id="dlChatMessages">
          <div class="dl-chat-msg assistant">
            <div class="dl-chat-name">AI 导师</div>
            <div>你好！我是你的 AI 导师。在编程过程中遇到问题，随时向我提问。</div>
          </div>
        </div>
        <div class="dl-chat-input-row">
          <input type="text" id="dlChatInput" placeholder="输入问题..." autocomplete="off">
          <button class="dl-btn dl-btn-primary dl-btn-sm" id="dlChatSend">发送</button>
        </div>
      </div>
    `;

    document.getElementById('dlChatHeader').addEventListener('click', toggle);
    document.getElementById('dlChatSend').addEventListener('click', send);
    document.getElementById('dlChatInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });
  }

  function toggle() {
    _isOpen = !_isOpen;
    const body = document.getElementById('dlChatBody');
    const header = document.getElementById('dlChatHeader');
    const chevron = document.getElementById('dlChatChevron');
    
    if (_isOpen) {
      body.classList.add('open');
      header.classList.add('open');
      chevron.innerHTML = '&#9660;';
      document.getElementById('dlChatInput').focus();
    } else {
      body.classList.remove('open');
      header.classList.remove('open');
      chevron.innerHTML = '&#9654;';
    }
  }

  function open() {
    if (!_isOpen) toggle();
  }

  async function send() {
    if (_loading) return;
    
    const input = document.getElementById('dlChatInput');
    const msg = input.value.trim();
    if (!msg) return;
    
    input.value = '';
    input.disabled = true;
    _loading = true;
    
    _appendMessage('user', msg);
    DragonLearn.Tracker?.track('AI_CHAT_SEND', { message: msg });
    
    // 构建请求体（可由学科钩子扩展）
    let opts = {
      message: msg,
      history: DragonLearn.AI.history,
    };
    
    if (_onSendHook) {
      opts = _onSendHook(opts) || opts;
    }
    
    const { reply, model } = await DragonLearn.AI.chat(opts.message, opts);
    _appendMessage('assistant', reply);
    
    DragonLearn.Tracker?.recordAIInteraction({ type: 'CHAT' });
    
    input.disabled = false;
    input.focus();
    _loading = false;
  }

  function _appendMessage(role, content) {
    const container = document.getElementById('dlChatMessages');
    if (!container) return;
    
    const div = document.createElement('div');
    div.className = `dl-chat-msg ${role}`;
    
    const name = role === 'user' ? (DragonLearn.GameState.getState().name || '学生') : 'AI 导师';
    
    // 简单 Markdown 渲染：代码块
    let html = content
      .replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
      .replace(/`([^`]+)`/g, '<code class="dl-inline-code">$1</code>')
      .replace(/\n/g, '<br>');
    
    div.innerHTML = `<div class="dl-chat-name">${name}</div><div>${html}</div>`;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  }

  function appendSystemMessage(content) {
    _appendMessage('assistant', content);
  }

  function clearMessages() {
    const container = document.getElementById('dlChatMessages');
    if (container) container.innerHTML = '';
  }

  function setContextBuilder(fn) {
    _onSendHook = fn;
  }

  return {
    init,
    toggle,
    open,
    send,
    appendSystemMessage,
    clearMessages,
    setContextBuilder,
    get isOpen() { return _isOpen; },
  };
})();
