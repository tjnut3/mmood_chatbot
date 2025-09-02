// MMood Chatbot Frontend – minimal, pretty, and framework-free

(() => {
  const thread = document.getElementById('chatThread');
  const composer = document.getElementById('composer');
  const input = document.getElementById('messageInput');
  const sendBtn = document.getElementById('sendBtn');
  const clearBtn = document.getElementById('clearBtn');
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsDialog = document.getElementById('settingsDialog');
  const apiBaseInput = document.getElementById('apiBaseInput');
  const userIdInput = document.getElementById('userIdInput');
  const botLogoInput = document.getElementById('botLogoInput');
  const botLogoLocalInput = document.getElementById('botLogoLocalInput');

  // --- Config & State ---
  const STORAGE_KEY = 'mmood_chatbot';
  const DEFAULT_API_BASE = 'https://mmood-backend.onrender.com/api/chatbot/chat'; // default API endpoint
  const state = loadState();

  // If URL has ?api= override
  const urlParams = new URLSearchParams(window.location.search);
  const apiFromQuery = urlParams.get('api');
  const userIdFromQuery = urlParams.get('userId');
  if (apiFromQuery) {
    state.apiBase = apiFromQuery;
    saveState();
  }
  if (userIdFromQuery) {
    state.userId = userIdFromQuery;
    saveState();
  }
  const logoFromQuery = urlParams.get('botLogo');
  if (logoFromQuery) {
    state.botLogo = logoFromQuery;
    saveState();
  }
  const logoLocalFromQuery = urlParams.get('botLogoLocal');
  if (logoLocalFromQuery) {
    state.botLogoLocal = logoLocalFromQuery;
    saveState();
  }
  apiBaseInput.value = state.apiBase || '';
  if (userIdInput) userIdInput.value = state.userId || '';
  if (botLogoInput) botLogoInput.value = state.botLogo || '';
  if (botLogoLocalInput) botLogoLocalInput.value = state.botLogoLocal || '';

  // Set the required userId and persist it
  state.userId = '68b27398b5c2965ec1a99993';
  saveState();
  if (userIdInput) userIdInput.value = state.userId;

  // Initial greeting
  if (state.messages.length === 0) {
    pushBot({
      text: 'สวัสดี! ฉันคือ MMood Chatbot\nพิมพ์ข้อความของคุณได้เลย แล้วฉันจะตอบกลับให้ 😊',
    });
  } else {
    state.messages.forEach(renderMessage);
    scrollToBottom();
  }

  // --- Events ---
  composer.addEventListener('submit', async (e) => {
    e.preventDefault();
    await handleSend();
  });

  // Enter to send, Shift+Enter to newline
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      composer.requestSubmit();
    }
  });

  input.addEventListener('input', autoResize);
  window.addEventListener('load', autoResize);

  clearBtn.addEventListener('click', () => {
    state.messages = [];
    saveState();
    thread.innerHTML = '';
    pushBot({ text: 'เริ่มแชตใหม่แล้วค่ะ/ครับ ฉันพร้อมคุยเสมอ!' });
  });

  settingsBtn.addEventListener('click', () => settingsDialog.showModal());
  document.getElementById('saveSettingsBtn').addEventListener('click', () => {
    state.apiBase = apiBaseInput.value.trim() || '';
    const customUserId = (userIdInput && userIdInput.value.trim()) || '';
    if (customUserId) state.userId = customUserId;
  const logo = (botLogoInput && botLogoInput.value.trim()) || '';
  if (logo) state.botLogo = logo;
  const logoLocal = (botLogoLocalInput && botLogoLocalInput.value.trim()) || '';
  if (logoLocal) state.botLogoLocal = logoLocal;
    saveState();
  });

  // --- Core ---
  async function handleSend() {
    const message = input.value.trim();
    if (!message) return;

    // Append user message
    const userMsg = pushUser({ text: message });
    input.value = '';
    autoResize();

    // Typing indicator
    const typingId = showTyping();

    try {
      const payload = {
        userId: state.userId,
        message,
      };

      const url = resolveUrl('/api/chatbot/chat');
      console.debug('[MMood] POST', url, payload);

      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!resp.ok) {
        const detail = await readErrorBody(resp);
        hideTyping(typingId);
        pushSystem({
          text: `API มีปัญหา (HTTP ${resp.status} ${resp.statusText})\nURL: ${url}\n${detail}`,
        });
        return;
      }

      const data = await resp.json();

      hideTyping(typingId);
      const replyText = data?.reply || 'ขอโทษค่ะ/ครับ ตอนนี้ไม่สามารถตอบได้';
      pushBot({ text: replyText });
    } catch (err) {
      hideTyping(typingId);
      const hint = /(Failed to fetch|NetworkError|load failed)/i.test(String(err && err.message || ''))
        ? '\nโปรดตรวจสอบการเชื่อมต่อ, CORS, และ URL ของ API'
        : '';
      pushSystem({ text: `เกิดข้อผิดพลาดในการเชื่อมต่อ API: ${err.message}${hint}` });
      console.error(err);
    }
  }

  function resolveUrl(path) {
    const baseRaw = (state.apiBase || '').trim();
    if (!baseRaw) return path; // same-origin

    // If baseRaw looks like a full URL to the endpoint already, just return it
    if (/^https?:\/\//i.test(baseRaw) && /\/api\/chatbot\/chat\/?$/i.test(baseRaw)) {
      return baseRaw;
    }

    // If path is an absolute URL (someone passed full URL), just return it as-is
    if (/^https?:\/\//i.test(path)) return path;

    // Otherwise join base + path safely
    const base = baseRaw.replace(/\/$/, '');
    return base + path;
  }

  // --- Rendering helpers ---
  function renderMessage(msg) {
    const el = document.createElement('div');
    el.className = `msg ${msg.role}`;
    el.innerHTML = `
      <div class="avatar">${avatarFor(msg.role)}</div>
      <div>
        <div class="bubble ${msg.kind || ''}">${formatText(msg.text)}</div>
        <div class="meta">${timeFrom(msg.time)}</div>
      </div>
    `;
    thread.appendChild(el);
  }

  function pushUser({ text }) {
    const msg = { id: uid(), role: 'user', text, time: Date.now() };
    state.messages.push(msg);
    saveState();
    renderMessage(msg);
    scrollToBottom();
    return msg;
  }

  function pushBot({ text }) {
    const msg = { id: uid(), role: 'bot', text, time: Date.now() };
    state.messages.push(msg);
    saveState();
    renderMessage(msg);
    scrollToBottom();
    return msg;
  }

  function pushSystem({ text }) {
    const msg = { id: uid(), role: 'system', text, kind: 'error', time: Date.now() };
    state.messages.push(msg);
    saveState();
    renderMessage(msg);
    scrollToBottom();
    return msg;
  }

  function showTyping() {
    const id = uid();
    const el = document.createElement('div');
    el.className = 'msg bot';
    el.id = id;
    el.innerHTML = `
      <div class="avatar">🤖</div>
      <div>
        <div class="bubble">
          <span class="typing"><span class="dot"></span><span class="dot"></span><span class="dot"></span></span>
        </div>
        <div class="meta">กำลังพิมพ์…</div>
      </div>
    `;
    thread.appendChild(el);
    scrollToBottom();
    return id;
  }
  function hideTyping(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
  }

  // --- Utils ---
  function autoResize() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 160) + 'px';
  }

  function scrollToBottom() {
    thread.scrollTo({ top: thread.scrollHeight, behavior: 'smooth' });
  }

  function avatarFor(role) {
    if (role === 'user') return '🧑';
    if (role === 'bot') {
      // Prefer local filename if provided (same folder)
      if (state.botLogoLocal) {
        return `<img src="./${escapeAttr(state.botLogoLocal)}" alt="bot" onerror="this.style.display='none'"/>`;
      }
      if (state.botLogo) {
        // return an <img> tag as HTML string
        return `<img src="${escapeAttr(state.botLogo)}" alt="bot" onerror="this.style.display='none'"/>`;
      }
      return '🤖';
    }
    return 'ℹ️';
  }

  function escapeAttr(s) {
    return String(s).replace(/"/g, '%22');
  }

  function formatText(text) {
    const safe = String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    // linkify basic URLs
    const linked = safe.replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" rel="noopener">$1<\/a>');
    return linked.replace(/\n/g, '<br/>');
  }

  function timeFrom(ts) {
    const d = new Date(ts);
    return d.toLocaleString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function uid() {
    return 'id_' + Math.random().toString(36).slice(2, 10);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        userId: parsed.userId || cryptoId(),
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        // Default to your API server; can be changed in Settings or via ?api=
        apiBase: parsed.apiBase || DEFAULT_API_BASE,
      };
    } catch {
      return { userId: cryptoId(), messages: [], apiBase: DEFAULT_API_BASE };
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function cryptoId() {
    try {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      return Math.random().toString(36).slice(2);
    }
  }

  // Attempt to extract useful error detail from a non-2xx response
  async function readErrorBody(resp) {
    try {
      const ct = resp.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const j = await resp.json();
        const msg = j.message || j.error || j.detail || j.msg || JSON.stringify(j);
        return `รายละเอียดจากเซิร์ฟเวอร์: ${truncate(msg, 600)}`;
      }
      const t = await resp.text();
      return truncate(t, 600);
    } catch (e) {
      return 'ไม่พบรายละเอียดเพิ่มเติมจากเซิร์ฟเวอร์';
    }
  }

  function truncate(s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
})();
