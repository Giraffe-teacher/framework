/**
 * 统一教学框架 · AI对话面板组件
 */

const ChatPanel = {
  _history: [],

  /**
   * 创建对话面板HTML
   * @param {object} opts
   * @returns {string}
   */
  createHTML(opts = {}) {
    const { mentorName = 'AI导师', placeholder = '输入你的问题...' } = opts;
    return `
      <div class="chat-panel card">
        <div class="card-header" style="cursor:pointer" onclick="ChatPanel.toggle()">
          <span class="card-title text-purple">  ${mentorName}</span>
          <span id="chatToggle" class="text-dim text-xs">&#9654; 展开</span>
        </div>
        <div id="chatBody" class="chat-body" style="display:none">
          <div id="chatMessages" class="chat-messages"></div>
          <div class="chat-input-row flex gap-sm mt-sm">
            <input type="text" id="chatInput" placeholder="${placeholder}"
              onkeydown="if(event.key==='Enter')ChatPanel.send()" style="flex:1">
            <button class="btn btn-purple btn-sm" onclick="ChatPanel.send()">发送</button>
          </div>
          <div class="chat-actions flex gap-xs mt-sm">
            <button class="btn btn-sm" onclick="ChatPanel.quickAsk('帮我分析这段代码')">  代码分析</button>
            <button class="btn btn-sm" onclick="ChatPanel.quickAsk('给我一些解题提示')">  提示</button>
            <button class="btn btn-sm" onclick="ChatPanel.quickAsk('解释一下这个知识点')">  讲解</button>
          </div>
        </div>
      </div>
      <style>
        .chat-panel { max-height: 500px; }
        .chat-body { max-height: 400px; display: flex; flex-direction: column; }
        .chat-messages { flex: 1; overflow-y: auto; max-height: 280px; padding: var(--gap-sm) 0; }
        .chat-msg { padding: 6px 10px; margin-bottom: 6px; border-radius: var(--radius-sm); font-size: 0.82rem; line-height: 1.5; }
        .chat-msg.user { background: var(--cyan-glow); border-left: 2px solid var(--cyan); }
        .chat-msg.assistant { background: var(--purple-glow); border-left: 2px solid var(--purple); }
        .chat-msg .name { font-size: 0.72rem; color: var(--text-dim); margin-bottom: 2px; }
        .chat-msg pre { background: var(--bg-deep); padding: 8px; border-radius: var(--radius-sm); margin: 4px 0; overflow-x: auto; font-family: var(--font-mono); font-size: 0.78rem; }
        .chat-input-row input { min-width: 0; }
        .chat-actions { flex-wrap: wrap; }
      </style>
    `;
  },

  toggle() {
    const body = document.getElementById('chatBody');
    const toggle = document.getElementById('chatToggle');
    if (!body) return;
    const open = body.style.display === 'none';
    body.style.display = open ? 'flex' : 'none';
    if (toggle) toggle.innerHTML = open ? '&#9660; 收起' : '&#9654; 展开';
    if (open) {
      const input = document.getElementById('chatInput');
      if (input) input.focus();
    }
  },

  async send() {
    const input = document.getElementById('chatInput');
    if (!input) return;
    const msg = input.value.trim();
    if (!msg) return;
    input.value = '';
    input.disabled = true;

    this.appendMsg('user', msg);

    try {
      const result = await AIEngine.chat(msg, {
        current_code: CodeEditor.getValue('codeEditor'),
      });
      this.appendMsg('assistant', result.reply || '(无回复)');
    } catch (e) {
      this.appendMsg('assistant', '发送失败: ' + e.message);
    }

    input.disabled = false;
    input.focus();
  },

  quickAsk(question) {
    const input = document.getElementById('chatInput');
    if (input) {
      input.value = question;
      this.send();
    }
  },

  appendMsg(role, text) {
    const container = document.getElementById('chatMessages');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'chat-msg ' + role;
    const name = role === 'user' ? '你' : 'AI导师';
    let html = `<div class="name">${name}</div>`;
    html += text
      .replace(/```(\w*)\n([\s\S]*?)```/g, '<pre>$2</pre>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>');
    div.innerHTML = html;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
    this._history.push({ role, content: text, time: Date.now() });
  },

  clear() {
    const container = document.getElementById('chatMessages');
    if (container) container.innerHTML = '';
    this._history = [];
  },
};

window.ChatPanel = ChatPanel;
