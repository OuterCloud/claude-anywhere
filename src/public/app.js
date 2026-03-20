// Claude Anywhere — 前端逻辑

// ── Token 管理 ────────────────────────────────────────────────────────────────
const TOKEN_KEY = "ca_auth_token";

function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

function saveToken(token) {
  localStorage.setItem(TOKEN_KEY, token.trim());
}

function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

/** 统一 fetch 包装，自动携带 Bearer token，401 时清除 token 并显示配置页 */
async function authFetch(url, options) {
  options = options || {};
  const token = getToken();
  const headers = Object.assign({}, options.headers || {}, {
    Authorization: "Bearer " + token,
  });
  const res = await fetch(
    url,
    Object.assign({}, options, { headers: headers }),
  );
  if (res.status === 401) {
    clearToken();
    var spinner = document.getElementById("spinner");
    var sendBtn = document.getElementById("send-btn");
    var statusText = document.getElementById("status-text");
    if (spinner) spinner.style.display = "none";
    if (sendBtn) sendBtn.disabled = false;
    if (statusText) statusText.textContent = "";
    showTokenSetup("Token 已失效，请重新输入");
    throw new Error("未授权");
  }
  return res;
}

/** 显示 token 配置页（覆盖在主界面上） */
function showTokenSetup(hint) {
  hint = hint || "";
  var existing = document.getElementById("token-setup");
  if (existing) existing.remove();

  var overlay = document.createElement("div");
  overlay.id = "token-setup";
  overlay.style.cssText =
    "position:fixed;inset:0;background:var(--bg);z-index:999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;gap:16px";
  overlay.innerHTML =
    '<div style="font-size:28px">🔑</div>' +
    '<div style="font-size:1.1rem;font-weight:600;color:var(--text)">输入访问 Token</div>' +
    '<div style="font-size:13px;color:var(--text-muted);text-align:center;max-width:320px">在服务器 .env 中配置的 AUTH_TOKEN 值，粘贴后保存即可免密访问。</div>' +
    (hint
      ? '<div style="font-size:12px;color:var(--error)">' + hint + "</div>"
      : "") +
    '<input id="token-input" type="password" placeholder="粘贴 Token…" style="width:100%;max-width:360px;padding:12px 14px;background:var(--surface);border:1px solid var(--border);border-radius:10px;color:var(--text);font-size:15px;outline:none;box-sizing:border-box" autocomplete="off" autocorrect="off" spellcheck="false" />' +
    '<button id="token-save-btn" style="width:100%;max-width:360px;padding:12px;background:var(--accent);color:#fff;border:none;border-radius:10px;font-size:15px;font-weight:500;cursor:pointer">保存并进入</button>';

  document.body.appendChild(overlay);
  var input = document.getElementById("token-input");
  var saveBtn = document.getElementById("token-save-btn");
  input.focus();

  function doSave() {
    var val = input.value.trim();
    if (!val) {
      input.style.borderColor = "var(--error)";
      return;
    }
    saveToken(val);
    overlay.remove();
    loadProjects();
    loadHistory();
  }

  saveBtn.addEventListener("click", doSave);
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") doSave();
  });
}

// ── 语音输入（长按触发）──────────────────────────────────────────────────────
var micBtn = document.getElementById("mic-btn");
var micHint = document.getElementById("mic-hint");
var SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;
var recognition = null;
var isRecording = false;
var pressTimer = null;
var isSecure =
  location.protocol === "https:" || location.hostname === "localhost";

function startRecording() {
  if (isRecording || !recognition) return;
  try {
    recognition.start();
    isRecording = true;
    micBtn.classList.add("recording");
    micBtn.textContent = "🔴";
  } catch (_) {
    /* 已在录音中 */
  }
}

function stopRecording() {
  if (!isRecording || !recognition) return;
  recognition.stop();
  isRecording = false;
  micBtn.classList.remove("recording");
  micBtn.textContent = "🎤";
}

if (SpeechRecognition && isSecure) {
  recognition = new SpeechRecognition();
  recognition.lang = "zh-CN";
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onresult = function (e) {
    var transcript = Array.from(e.results)
      .map(function (r) {
        return r[0].transcript;
      })
      .join("");
    document.getElementById("cmd").value = transcript;
  };

  recognition.onend = function () {
    isRecording = false;
    micBtn.classList.remove("recording");
    micBtn.textContent = "🎤";
  };

  recognition.onerror = function (e) {
    isRecording = false;
    micBtn.classList.remove("recording");
    micBtn.textContent = "🎤";
    if (e.error === "not-allowed") {
      document.getElementById("status-text").textContent =
        "麦克风权限被拒绝，请在浏览器设置中允许";
    }
  };

  micHint.style.display = "block";

  micBtn.addEventListener("mousedown", function (e) {
    e.preventDefault();
    pressTimer = setTimeout(startRecording, 150);
  });
  micBtn.addEventListener("mouseup", function () {
    clearTimeout(pressTimer);
    stopRecording();
  });
  micBtn.addEventListener("mouseleave", function () {
    clearTimeout(pressTimer);
    stopRecording();
  });
  micBtn.addEventListener(
    "touchstart",
    function (e) {
      e.preventDefault();
      startRecording();
    },
    { passive: false },
  );
  micBtn.addEventListener(
    "touchend",
    function (e) {
      e.preventDefault();
      clearTimeout(pressTimer);
      stopRecording();
    },
    { passive: false },
  );
  micBtn.addEventListener("touchcancel", function () {
    clearTimeout(pressTimer);
    stopRecording();
  });
} else if (SpeechRecognition && !isSecure) {
  micBtn.title = "语音输入需要 HTTPS";
  micBtn.style.opacity = "0.4";
  micBtn.style.cursor = "not-allowed";
  micHint.textContent = "需要 HTTPS";
  micHint.style.display = "block";
  micHint.style.color = "var(--error)";
} else {
  micBtn.classList.add("hidden");
}

// ── 项目 & 快捷指令下拉（从后端 API 动态加载）─────────────────────────────
var PROJECTS = {};
var COMMANDS = [];
var selectedProject = "";
var projectSelect = document.getElementById("project-select");
var cmdSelect = document.getElementById("cmd-select");

async function loadProjects() {
  try {
    var res = await authFetch("/projects");
    if (!res.ok) return;
    var data = await res.json();
    COMMANDS = data.commands || [];
    (data.projects || []).forEach(function (p) {
      PROJECTS[p.id] = p;
      var opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = "🖥️ " + p.label;
      projectSelect.appendChild(opt);
    });
  } catch (_) {
    /* ignore */
  }
}

projectSelect.addEventListener("change", function () {
  selectedProject = this.value;
  cmdSelect.innerHTML = '<option value="">选择快捷指令</option>';
  if (selectedProject) {
    cmdSelect.disabled = false;
    COMMANDS.forEach(function (c) {
      var opt = document.createElement("option");
      opt.value = c.value;
      opt.textContent = c.label;
      cmdSelect.appendChild(opt);
    });
  } else {
    cmdSelect.disabled = true;
  }
});

cmdSelect.addEventListener("change", function () {
  var cmd = COMMANDS.find(function (c) {
    return c.value === cmdSelect.value;
  });
  if (!cmd || !selectedProject) return;
  var ta = document.getElementById("cmd");
  ta.value = cmd.text;
  ta.focus();
  ta.selectionStart = ta.selectionEnd = ta.value.length;
  cmdSelect.value = "";
});

function getProjectPrefix() {
  if (!selectedProject) return "";
  var proj = PROJECTS[selectedProject];
  return "进入" + proj.label + "（" + proj.path + "），";
}

// ── 提交 ─────────────────────────────────────────────────────────────────────
async function submitTask() {
  var rawText = document.getElementById("cmd").value.trim();
  if (!rawText) return;
  var text = getProjectPrefix() + rawText;

  if (recognition && isRecording) stopRecording();

  var sendBtn = document.getElementById("send-btn");
  var spinner = document.getElementById("spinner");
  var statusText = document.getElementById("status-text");
  var resultWrap = document.getElementById("result-wrap");

  sendBtn.disabled = true;
  spinner.style.display = "block";
  resultWrap.style.display = "none";
  statusText.textContent = "提交中…";

  try {
    var res = await authFetch("/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text }),
    });
    var data = await res.json();
    statusText.textContent = "已提交，等待 Worker 执行…";
    await pollResult(data.taskId);
  } catch (e) {
    if (e.message !== "未授权") {
      statusText.textContent = "提交失败：" + e.message;
    }
    spinner.style.display = "none";
    sendBtn.disabled = false;
  }
}

// 快捷键
document.getElementById("cmd").addEventListener("keydown", function (e) {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submitTask();
});
document.getElementById("send-btn").addEventListener("click", submitTask);
document
  .getElementById("history-clear-btn")
  .addEventListener("click", clearHistory);

// ── Worker 状态检测 ──────────────────────────────────────────────────────────
async function checkWorker() {
  var badge = document.getElementById("worker-badge");
  try {
    var res = await fetch("/health");
    if (res.ok) {
      badge.textContent = "Worker 在线";
      badge.style.color = "#34d399";
    }
  } catch (_) {
    badge.textContent = "Worker 离线";
    badge.style.color = "#f87171";
  }
}
checkWorker();

// ── 历史记录 ─────────────────────────────────────────────────────────────────
var historyOffset = 0;
var historyExhausted = false;
var historyLoading = false;

function formatTime(iso) {
  var d = new Date(iso);
  var now = new Date();
  var isToday = d.toDateString() === now.toDateString();
  return isToday
    ? d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("zh-CN", {
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function escHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function makeHistoryItem(item, uid) {
  var div = document.createElement("div");
  div.className = "history-item";
  div.id = "hi-" + uid;
  div.innerHTML =
    '<div class="history-item-header">' +
    '<div class="history-dot ' +
    (item.success ? "success" : "error") +
    '"></div>' +
    '<span class="history-prompt">' +
    escHtml(item.prompt) +
    "</span>" +
    '<span class="history-time">' +
    formatTime(item.completedAt) +
    "</span>" +
    "</div>" +
    '<pre class="history-output">' +
    escHtml(item.output) +
    "</pre>";
  div.addEventListener("click", function () {
    div.classList.toggle("expanded");
  });
  return div;
}

async function loadHistory() {
  historyOffset = 0;
  historyExhausted = false;
  document.getElementById("history-list").innerHTML = "";
  var noMore = document.getElementById("history-no-more");
  if (noMore) noMore.remove();
  await loadMoreHistory();
}

async function loadMoreHistory() {
  if (historyExhausted || historyLoading) return;
  historyLoading = true;
  try {
    var res = await authFetch("/history?limit=10&offset=" + historyOffset);
    if (!res.ok) return;
    var items = await res.json();
    var section = document.getElementById("history-section");
    var list = document.getElementById("history-list");

    if (!items.length) {
      historyExhausted = true;
      if (
        list.children.length > 0 &&
        !document.getElementById("history-no-more")
      ) {
        var el = document.createElement("div");
        el.id = "history-no-more";
        el.style.cssText =
          "text-align:center;font-size:11px;color:var(--text-muted);padding:6px 0";
        el.textContent = "没有更多记录了";
        list.appendChild(el);
      }
      return;
    }

    section.style.display = "flex";
    items.forEach(function (item, i) {
      list.appendChild(makeHistoryItem(item, historyOffset + i));
    });
    historyOffset += items.length;

    if (items.length < 10) {
      historyExhausted = true;
      if (!document.getElementById("history-no-more")) {
        var tip = document.createElement("div");
        tip.id = "history-no-more";
        tip.style.cssText =
          "text-align:center;font-size:11px;color:var(--text-muted);padding:6px 0";
        tip.textContent = "没有更多记录了";
        list.appendChild(tip);
      }
    }
  } catch (_) {
    // ignore
  } finally {
    historyLoading = false;
  }
}

async function clearHistory() {
  try {
    await authFetch("/history", { method: "DELETE" });
    historyOffset = 0;
    historyExhausted = false;
    document.getElementById("history-list").innerHTML = "";
    document.getElementById("history-section").style.display = "none";
  } catch (_) {
    /* ignore */
  }
}

// 向下滚动加载更多
document.querySelector("main").addEventListener("scroll", function () {
  if (this.scrollHeight - this.scrollTop - this.clientHeight < 50)
    loadMoreHistory();
});

// ── 轮询结果 ─────────────────────────────────────────────────────────────────
async function pollResult(taskId) {
  var sendBtn = document.getElementById("send-btn");
  var spinner = document.getElementById("spinner");
  var statusText = document.getElementById("status-text");
  var resultWrap = document.getElementById("result-wrap");
  var resultEl = document.getElementById("result");
  var resultDot = document.getElementById("result-dot");
  var resultLabel = document.getElementById("result-label");
  var resultTime = document.getElementById("result-time");
  var start = Date.now();
  var MAX_WAIT_MS = 600000;
  var FAST_INTERVAL = 500;
  var SLOW_INTERVAL = 2000;
  var FAST_PHASE_MS = 10000;

  while (Date.now() - start < MAX_WAIT_MS) {
    var elapsed = Date.now() - start;
    var interval = elapsed < FAST_PHASE_MS ? FAST_INTERVAL : SLOW_INTERVAL;
    await new Promise(function (r) {
      setTimeout(r, interval);
    });

    statusText.textContent =
      "执行中… " + Math.round((Date.now() - start) / 1000) + "s";
    try {
      var res = await authFetch("/tasks/" + taskId + "/result");
      if (res.status === 404) continue;
      var data = await res.json();

      resultEl.textContent = data.output;
      resultDot.className =
        "result-dot " + (data.success ? "success" : "error");
      resultLabel.textContent = data.success ? "执行成功" : "执行失败";
      resultTime.textContent = new Date(data.completedAt).toLocaleTimeString();
      resultWrap.style.display = "block";
      resultWrap.scrollIntoView({ behavior: "smooth", block: "start" });

      spinner.style.display = "none";
      statusText.textContent = "";
      sendBtn.disabled = false;
      await loadHistory();
      return;
    } catch (_) {
      /* ignore */
    }
  }

  spinner.style.display = "none";
  statusText.textContent = "等待超时，请稍后手动刷新";
  sendBtn.disabled = false;
}

// ── 初始化 ───────────────────────────────────────────────────────────────────
if (!getToken()) {
  showTokenSetup();
} else {
  loadProjects();
  loadHistory();
}
