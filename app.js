(function () {
  'use strict';

  const STORAGE_KEY = 'daily-desk-v1';
  const RING_LENGTH = 326.73;
  const $ = (selector) => document.querySelector(selector);

  const pad = (n) => String(n).padStart(2, '0');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const dateKey = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const weekLabel = (date) => ['日', '一', '二', '三', '四', '五', '六'][date.getDay()];
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));

  function dayOffset(offset) {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    return dateKey(date);
  }

  const defaults = {
    tasks: [
      { id: uid(), text: '梳理今天最重要的三件事', done: false },
      { id: uid(), text: '专注工作 90 分钟', done: false },
      { id: uid(), text: '睡前复盘 10 分钟', done: false }
    ],
    note: '',
    habits: [
      { id: 'read', name: '阅读 20 分钟', days: [] },
      { id: 'move', name: '运动 30 分钟', days: [] },
      { id: 'sleep', name: '23:30 前睡觉', days: [] },
      { id: 'water', name: '喝够 8 杯水', days: [] }
    ],
    links: [
      { id: uid(), name: 'GitHub', url: 'https://github.com' },
      { id: uid(), name: '腾讯文档', url: 'https://docs.qq.com' },
      { id: uid(), name: '腾讯会议', url: 'https://meeting.tencent.com' },
      { id: uid(), name: '邮箱', url: 'https://mail.qq.com' }
    ],
    theme: 'light',
    focusMinutes: 25
  };

  function loadState() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (error) { saved = null; }
    return {
      tasks: Array.isArray(saved && saved.tasks) ? saved.tasks : defaults.tasks,
      note: typeof (saved && saved.note) === 'string' ? saved.note : defaults.note,
      habits: Array.isArray(saved && saved.habits) && saved.habits.length ? saved.habits : defaults.habits,
      links: Array.isArray(saved && saved.links) ? saved.links : defaults.links,
      theme: saved && saved.theme === 'dark' ? 'dark' : 'light',
      focusMinutes: saved && [5, 15, 25].indexOf(saved.focusMinutes) !== -1 ? saved.focusMinutes : 25
    };
  }

  const state = loadState();
  let activeFilter = 'all';
  let focusRemaining = state.focusMinutes * 60;
  let focusRunning = false;
  let focusTimer = null;
  let noteTimer = null;

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (error) { /* 隐私模式下忽略 */ }
  }

  function renderClock() {
    const now = new Date();
    const hour = now.getHours();
    const greeting = hour < 5 ? '夜深了' : hour < 11 ? '早上好' : hour < 13 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    $('#greeting').textContent = `${greeting}，今天也从容一点。`;
    $('#heroDate').textContent = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 · 星期${weekLabel(now)}`;
    $('#topDate').textContent = `${now.getMonth() + 1}月${now.getDate()}日 周${weekLabel(now)}`;
    $('#clock').textContent = `${pad(hour)}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }

  function renderProgress() {
    const total = state.tasks.length;
    const done = state.tasks.filter((task) => task.done).length;
    const percent = total ? Math.round((done / total) * 100) : 0;
    $('#heroPercent').textContent = `${percent}%`;
    $('#heroRing').style.strokeDashoffset = String(RING_LENGTH * (1 - percent / 100));
    $('#taskCount').textContent = `${done} / ${total}`;
    $('#taskSummary').textContent = total === 0
      ? '先做最重要的事'
      : done === total ? '今天全部完成，做得漂亮。' : `还有 ${total - done} 件事等你`;
  }

  function renderTasks() {
    const list = $('#taskList');
    const visible = state.tasks.filter((task) => {
      if (activeFilter === 'todo') return !task.done;
      if (activeFilter === 'done') return task.done;
      return true;
    });

    list.innerHTML = visible.map((task) => `
      <li class="task-item ${task.done ? 'is-done' : ''}" data-id="${task.id}">
        <button class="task-check" type="button" data-action="toggle" aria-label="${task.done ? '标记为未完成' : '标记为完成'}" aria-pressed="${task.done}"><svg class="icon"><use href="#i-check"/></svg></button>
        <span class="task-text">${escapeHtml(task.text)}</span>
        <button class="task-del" type="button" data-action="delete" aria-label="删除待办"><svg class="icon"><use href="#i-trash"/></svg></button>
      </li>`).join('');

    const empty = $('#taskEmpty');
    empty.hidden = visible.length > 0;
    empty.textContent = activeFilter === 'done' ? '还没有完成的待办。' : activeFilter === 'todo' ? '待办都清空了，轻松一下。' : '这里空着，正好装下今天最重要的事。';
    renderProgress();
  }

  function updateNoteCount() {
    $('#noteCount').textContent = `${$('#noteInput').value.length} 字`;
  }

  function streakOf(days) {
    const checked = new Set(days || []);
    const cursor = new Date();
    cursor.setHours(12, 0, 0, 0);
    if (!checked.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    let count = 0;
    while (checked.has(dateKey(cursor))) {
      count += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  }

  function renderHabits() {
    const days = Array.from({ length: 7 }, (_, index) => dayOffset(index - 6));
    const today = dateKey();
    $('#weekDays').innerHTML = days.map((key) => {
      const date = new Date(`${key}T12:00:00`);
      return `<span class="${key === today ? 'is-today-label' : ''}">${weekLabel(date)}</span>`;
    }).join('');

    $('#habitList').innerHTML = state.habits.map((habit) => {
      const checked = new Set(habit.days || []);
      const dots = days.map((key) => `
        <button class="day-dot ${checked.has(key) ? 'is-checked' : ''} ${key === today ? 'is-today' : ''}"
          type="button" data-date="${key}" aria-pressed="${checked.has(key)}"
          aria-label="${key} ${checked.has(key) ? '已打卡' : '未打卡'}"></button>`).join('');
      return `<li class="habit-row" data-id="${habit.id}">
        <span class="habit-name" title="${escapeHtml(habit.name)}">${escapeHtml(habit.name)}</span>
        <div class="habit-days">${dots}</div>
        <span class="streak">${streakOf(habit.days)} 天</span>
      </li>`;
    }).join('');
  }

  function normalizedUrl(value) {
    if (typeof value !== 'string') return null;
    const raw = value.trim();
    if (!raw) return null;
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      return parsed.href;
    } catch (error) { return null; }
  }

  function renderLinks() {
    $('#linkList').innerHTML = state.links.map((link) => {
      const url = normalizedUrl(link.url) || '#';
      const name = escapeHtml(link.name);
      const initial = escapeHtml((link.name || '?').trim().charAt(0).toUpperCase() || '?');
      return `<div class="link-item" data-id="${link.id}">
        <a class="link-anchor" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
          <span class="link-mark">${initial}</span>
          <span class="link-name" title="${name}">${name}</span>
          <svg class="icon link-external"><use href="#i-external"/></svg>
        </a>
        <button class="link-del" type="button" aria-label="删除链接"><svg class="icon"><use href="#i-trash"/></svg></button>
      </div>`;
    }).join('');
  }

  function formatTime(seconds) {
    return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
  }

  function updateFocusUI() {
    $('#focusClock').textContent = formatTime(focusRemaining);
    const button = $('#focusToggle');
    const label = focusRunning ? '暂停' : (focusRemaining === 0 || focusRemaining === state.focusMinutes * 60) ? '开始专注' : '继续专注';
    button.innerHTML = `<svg class="icon"><use href="#i-${focusRunning ? 'pause' : 'play'}"/></svg><span>${label}</span>`;
    document.title = focusRunning ? `${formatTime(focusRemaining)} · Daily Desk` : 'Daily Desk · 个人工作台';
  }

  function stopFocus() {
    if (focusTimer) window.clearInterval(focusTimer);
    focusTimer = null;
    focusRunning = false;
  }

  function chime() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 660;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.18, context.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.5);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.5);
      window.setTimeout(() => context.close(), 700);
    } catch (error) { /* 浏览器不支持时静默 */ }
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    $('meta[name="theme-color"]').setAttribute('content', state.theme === 'dark' ? '#141719' : '#f6f5f2');
  }

  $('#taskForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('#taskInput');
    const text = input.value.trim();
    if (!text) return;
    state.tasks.push({ id: uid(), text, done: false });
    input.value = '';
    saveState();
    renderTasks();
    input.focus();
  });

  $('#taskList').addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]');
    const item = event.target.closest('[data-id]');
    if (!action || !item) return;
    const index = state.tasks.findIndex((task) => task.id === item.dataset.id);
    if (index === -1) return;
    if (action.dataset.action === 'toggle') state.tasks[index].done = !state.tasks[index].done;
    else state.tasks.splice(index, 1);
    saveState();
    renderTasks();
  });

  document.querySelectorAll('[data-filter]').forEach((chip) => {
    chip.addEventListener('click', () => {
      activeFilter = chip.dataset.filter;
      document.querySelectorAll('[data-filter]').forEach((item) => item.classList.toggle('is-active', item === chip));
      renderTasks();
    });
  });

  $('#noteInput').addEventListener('input', (event) => {
    updateNoteCount();
    const status = $('#noteStatus');
    status.textContent = '正在保存…';
    status.classList.remove('is-saved');
    window.clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => {
      state.note = event.target.value;
      saveState();
      status.textContent = '已保存';
      status.classList.add('is-saved');
    }, 450);
  });

  window.addEventListener('pagehide', () => {
    if ($('#noteInput').value !== state.note) {
      state.note = $('#noteInput').value;
      saveState();
    }
  });

  $('#habitList').addEventListener('click', (event) => {
    const dot = event.target.closest('.day-dot');
    const row = event.target.closest('.habit-row');
    if (!dot || !row) return;
    const habit = state.habits.find((item) => item.id === row.dataset.id);
    if (!habit) return;
    habit.days = Array.isArray(habit.days) ? habit.days : [];
    const index = habit.days.indexOf(dot.dataset.date);
    if (index === -1) habit.days.push(dot.dataset.date);
    else habit.days.splice(index, 1);
    saveState();
    renderHabits();
  });

  $('#focusToggle').addEventListener('click', () => {
    if (focusRunning) {
      stopFocus();
    } else {
      if (focusRemaining <= 0) focusRemaining = state.focusMinutes * 60;
      focusRunning = true;
      focusTimer = window.setInterval(() => {
        focusRemaining -= 1;
        if (focusRemaining <= 0) {
          focusRemaining = 0;
          stopFocus();
          chime();
        }
        updateFocusUI();
        if (focusRemaining === 0) document.title = '专注完成 · Daily Desk';
      }, 1000);
    }
    updateFocusUI();
  });

  $('#focusReset').addEventListener('click', () => {
    stopFocus();
    focusRemaining = state.focusMinutes * 60;
    updateFocusUI();
  });

  document.querySelectorAll('[data-minutes]').forEach((button) => {
    button.addEventListener('click', () => {
      state.focusMinutes = Number(button.dataset.minutes);
      saveState();
      document.querySelectorAll('[data-minutes]').forEach((item) => item.classList.toggle('is-active', item === button));
      stopFocus();
      focusRemaining = state.focusMinutes * 60;
      updateFocusUI();
    });
  });

  $('#addLinkToggle').addEventListener('click', () => {
    const form = $('#linkForm');
    form.hidden = !form.hidden;
    if (!form.hidden) $('#linkName').focus();
  });

  $('#linkForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const nameInput = $('#linkName');
    const urlInput = $('#linkUrl');
    const url = normalizedUrl(urlInput.value);
    if (!url) {
      urlInput.setCustomValidity('请输入有效的网址');
      urlInput.reportValidity();
      urlInput.setCustomValidity('');
      return;
    }
    let name = nameInput.value.trim();
    if (!name) {
      try { name = new URL(url).hostname.replace(/^www\./, ''); } catch (error) { name = '链接'; }
    }
    state.links.push({ id: uid(), name, url });
    saveState();
    renderLinks();
    $('#linkForm').reset();
    $('#linkForm').hidden = true;
  });

  $('#linkList').addEventListener('click', (event) => {
    const button = event.target.closest('.link-del');
    if (!button) return;
    event.preventDefault();
    const id = button.closest('.link-item').dataset.id;
    state.links = state.links.filter((link) => link.id !== id);
    saveState();
    renderLinks();
  });

  let themeAnimating = false;

  function commitTheme(nextTheme) {
    state.theme = nextTheme;
    saveState();
    applyTheme();
  }

  function switchTheme(nextTheme, event) {
    if (themeAnimating) return;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // 尊重系统「减少动态效果」设置：直接切换
    if (reduced) {
      commitTheme(nextTheme);
      return;
    }

    // 现代浏览器：从按钮位置扩散的圆形揭示
    if (document.startViewTransition) {
      themeAnimating = true;
      const root = document.documentElement;
      const rect = event && event.currentTarget
        ? event.currentTarget.getBoundingClientRect()
        : { left: window.innerWidth - 44, top: 28, width: 0, height: 0 };
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );
      root.style.setProperty('--vt-x', x + 'px');
      root.style.setProperty('--vt-y', y + 'px');
      root.style.setProperty('--vt-r', radius + 'px');

      const transition = document.startViewTransition(() => {
        root.classList.add('no-transitions');
        commitTheme(nextTheme);
      });
      transition.finished.finally(() => {
        root.classList.remove('no-transitions');
        themeAnimating = false;
      });
      return;
    }

    // 降级：日出日落遮罩动画 + 全局平滑过渡
    const overlay = $('#themeTransition');
    const toggle = $('#themeToggle');
    if (!overlay) {
      commitTheme(nextTheme);
      return;
    }
    themeAnimating = true;
    toggle.disabled = true;
    document.body.classList.add('theme-animating');

    overlay.className = 'theme-transition is-playing to-' + (nextTheme === 'dark' ? 'dark' : 'light');
    window.setTimeout(() => commitTheme(nextTheme), 340);
    window.setTimeout(() => overlay.classList.add('is-ending'), 620);
    window.setTimeout(() => {
      overlay.className = 'theme-transition';
      document.body.classList.remove('theme-animating');
      toggle.disabled = false;
      themeAnimating = false;
    }, 820);
  }

  $('#themeToggle').addEventListener('click', (event) => {
    switchTheme(state.theme === 'dark' ? 'light' : 'dark', event);
  });

  applyTheme();
  renderClock();
  window.setInterval(renderClock, 1000);
  renderTasks();
  $('#noteInput').value = state.note;
  updateNoteCount();
  renderHabits();
  renderLinks();
  document.querySelectorAll('[data-minutes]').forEach((button) => {
    button.classList.toggle('is-active', Number(button.dataset.minutes) === state.focusMinutes);
  });
  updateFocusUI();
})();
