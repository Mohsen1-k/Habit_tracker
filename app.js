'use strict';

const STORAGE_KEY = 'habit-tracker-app-v2';
const LEGACY_KEYS = ['habit400-multi-v10','habit400-multi-v8','habit400-multi-v7','habit400-multi-v6','habit400-multi-v5','habit400-multi-v4','habit400-multi-v3','habit400-multi-v2','habit400-multi-v1'];
const TOTAL_DAYS = 400;
const DAYS_PER_CHILLA = 40;
const DAYS_PER_REVIEW = 10;
const MAX_SPECIAL = 7;
const MAX_URGENT = 1;
const NOTIFICATION_HORIZON = 30;
const NOTIFICATION_BASE_ID = 100000000;
const faDigits = '۰۱۲۳۴۵۶۷۸۹';
const $ = id => document.getElementById(id);
const toFa = value => String(value).replace(/\d/g, digit => faDigits[Number(digit)]);
const pad = value => String(value).padStart(2, '0');
const clone = value => JSON.parse(JSON.stringify(value));

function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function dateFromKey(key) {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}
function addDays(key, amount) {
  const date = dateFromKey(key);
  if (!date) return null;
  date.setDate(date.getDate() + amount);
  return dateKey(date);
}
function daysBetween(startKey, endKey) {
  const start = dateFromKey(startKey);
  const end = dateFromKey(endKey);
  if (!start || !end) return null;
  return Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000);
}
function habitDateKey(now = new Date(), endHour = 2) {
  const date = new Date(now);
  if (date.getHours() < Number(endHour)) date.setDate(date.getDate() - 1);
  return dateKey(date);
}
function jalaliFormat(key) {
  const date = dateFromKey(key);
  if (!date) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
  } catch (_) {
    return new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'numeric', day: 'numeric' }).format(date);
  }
}
function shortDate(key) {
  const date = dateFromKey(key);
  if (!date) return '—';
  try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'numeric', day: 'numeric' }).format(date); }
  catch (_) { return jalaliFormat(key); }
}
function div(a, b) { return Math.trunc(a / b); }
function mod(a, b) { return a - Math.trunc(a / b) * b; }
function jalCal(jy) {
  const breaks = [-61,9,38,199,426,686,756,818,1111,1181,1210,1635,2060,2097,2192,2262,2324,2394,2456,3178];
  const bl = breaks.length; let gy = jy + 621, leapJ = -14, jp = breaks[0], jm = 0, jump = 0;
  if (jy < jp || jy >= breaks[bl - 1]) throw new Error('Jalali year out of range');
  for (let i = 1; i < bl; i++) { jm = breaks[i]; jump = jm - jp; if (jy < jm) break; leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4); jp = jm; }
  let n = jy - jp; leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4); if (mod(jump, 33) === 4 && jump - n === 4) leapJ++;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150; const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4); if (leap === -1) leap = 4;
  return { leap, gy, march };
}
function g2d(gy, gm, gd) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}
function d2g(jdn) {
  let j = 4 * jdn + 139361631; j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308; const gd = div(mod(i, 153), 5) + 1; const gm = mod(div(i, 153), 12) + 1; const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}
function j2d(jy, jm, jd) {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}
function jalaliToISO(jy, jm, jd) {
  try {
    const g = d2g(j2d(Number(jy), Number(jm), Number(jd)));
    return `${g.gy}-${pad(g.gm)}-${pad(g.gd)}`;
  } catch (_) { return null; }
}
function makeId() {
  return (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
function emptyAnalysis() { return { periods: Array.from({ length: 4 }, () => ({ performance: '', success: '', obstacles: '', nextStep: '', completedAt: null, timerSeconds: 0 })), full: { performance: '', success: '', obstacles: '', nextStep: '', completedAt: null, timerSeconds: 0 } }; }
function defaultSettings() {
  return { dayEndHour: 2, reminderEnabled: true, reminderTime: '23:30', secondReminderEnabled: false, secondReminderTime: '00:30', timerMinutes: 4, theme: 'light' };
}
function createHabit(name = 'عادت جدید', start = habitDateKey(new Date(), 2)) {
  return { id: makeId(), name, startDate: start, finalGoal: '', cells: Array(TOTAL_DAYS).fill(0), texts: Array.from({ length: 10 }, () => ({ small: '', special: '', urgent: '' })), scores: Array(10).fill(''), analyses: Array.from({ length: 10 }, emptyAnalysis), attempts: [], checkIns: {}, undoHistory: [], createdAt: new Date().toISOString() };
}
function defaultState() { return { schemaVersion: 2, activeId: null, habits: [], settings: defaultSettings(), remindersFired: {}, timerSession: null }; }
function normalizeHabit(input) {
  const h = input && typeof input === 'object' ? input : {};
  let startDate = h.startDate || null;
  if (!startDate && h.start && h.start.jy && h.start.jm && h.start.jd) startDate = jalaliToISO(h.start.jy, h.start.jm, h.start.jd);
  if (startDate && !dateFromKey(startDate)) {
    const m = String(startDate).replace(/[۰-۹]/g, d => String(faDigits.indexOf(d))).replace(/[-.]/g, '/').match(/^(\d{3,4})\/(\d{1,2})\/(\d{1,2})$/);
    startDate = m ? jalaliToISO(m[1], m[2], m[3]) : null;
  }
  if (!startDate && h.start && h.start.jy && h.start.jm && h.start.jd) startDate = jalaliToISO(h.start.jy, h.start.jm, h.start.jd);
  const count = Math.max(10, Math.ceil((h.cells?.length || 0)/40), Number(h.chillaCount)||0, h.texts?.length||0, h.scores?.length||0, h.analyses?.length||0);
  const total = count * 40;
  let cells = Array.isArray(h.cells) ? h.cells.slice() : [];
  cells = cells.map(cell => {
    const value = typeof cell === 'object' && cell ? Number(cell.s) : Number(cell);
    return Number.isFinite(value) && value >= 0 && value <= 3 ? value : 0;
  });
  while (cells.length < total) cells.push(0);
  const texts = Array.from({ length: count }, (_, index) => {
    const source = Array.isArray(h.texts) ? h.texts[index] || {} : {};
    return { small: String(source.small || ''), special: String(source.special || ''), urgent: String(source.urgent || '') };
  });
  const scores = Array.from({ length: count }, (_, index) => String(Array.isArray(h.scores) ? h.scores[index] ?? '' : ''));
  const analyses = Array.from({ length: count }, (_, index) => {
    const source = Array.isArray(h.analyses) ? h.analyses[index] || {} : {};
    const base = emptyAnalysis();
    base.periods = Array.from({ length: 4 }, (_, p) => ({ ...base.periods[p], ...(source.periods?.[p] || {}) }));
    base.full = { ...base.full, ...(source.full || {}) };
    return base;
  });
  const checkIns = h.checkIns && typeof h.checkIns === 'object' ? { ...h.checkIns } : {};
  if (startDate) cells.forEach((status, index) => { if (status > 0) { const key = addDays(startDate, index); if (key && !checkIns[key]) checkIns[key] = status; } });
  const attempts = Array.isArray(h.attempts) ? h.attempts.map(attempt => ({
    id: attempt.id || makeId(), name: String(attempt.name || h.name || 'عادت'), startDate: attempt.startDate || null,
    failureDate: attempt.failureDate || null, failureIndex: Number.isInteger(attempt.failureIndex) ? attempt.failureIndex : 0,
    daysElapsed: Number(attempt.daysElapsed || 0), cells: Array.isArray(attempt.cells) ? attempt.cells.slice() : [],
    texts: Array.isArray(attempt.texts) ? clone(attempt.texts) : clone(texts), scores: Array.isArray(attempt.scores) ? clone(attempt.scores) : clone(scores),
    analyses: Array.isArray(attempt.analyses) ? clone(attempt.analyses) : clone(analyses), archivedAt: attempt.archivedAt || null
  })) : [];
  return {
    id: String(h.id || makeId()), name: String(h.name || 'عادت بدون نام'), startDate, finalGoal: String(h.finalGoal || ''), cells,
    texts, scores, analyses, attempts, checkIns, chillaCount: count, checkInMeta: h.checkInMeta || {},
    undoHistory: Array.isArray(h.undoHistory) ? h.undoHistory : (Array.isArray(h.history) ? h.history.map(item => ({ index: Number(item.index ?? item.i), previous: Number(item.previous ?? item.prev ?? 0) })).filter(item => Number.isInteger(item.index) && item.index >= 0 && item.index < total) : []),
    createdAt: h.createdAt || new Date().toISOString()
  };
}
function normalizeState(raw) {
  const result = defaultState();
  if (!raw || typeof raw !== 'object') return result;
  result.habits = Array.isArray(raw.habits) ? raw.habits.map(normalizeHabit) : [];
  result.activeId = raw.activeId && result.habits.some(h => h.id === raw.activeId) ? raw.activeId : (result.habits[0]?.id || null);
  result.settings = { ...defaultSettings(), ...(raw.settings || {}) };
  result.settings.dayEndHour = Math.min(6, Math.max(0, Number(result.settings.dayEndHour ?? 2)));
  result.settings.timerMinutes = Math.min(60, Math.max(1, Number(result.settings.timerMinutes || 4)));
  result.settings.reminderTime = /^\d{2}:\d{2}$/.test(result.settings.reminderTime) ? result.settings.reminderTime : '23:30';
  result.settings.secondReminderTime = /^\d{2}:\d{2}$/.test(result.settings.secondReminderTime) ? result.settings.secondReminderTime : '00:30';
  result.remindersFired = raw.remindersFired && typeof raw.remindersFired === 'object' ? raw.remindersFired : {};
  result.timerSession = raw.timerSession && typeof raw.timerSession === 'object' ? raw.timerSession : null;
  result.schemaVersion = 2;
  return result;
}
function loadState() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      for (const key of LEGACY_KEYS) { const candidate = localStorage.getItem(key); if (candidate) { raw = candidate; break; } }
    }
    state = normalizeState(raw ? JSON.parse(raw) : null);
    // The upgraded schema is persisted only after migration.
  } catch (error) {
    window.chellehLoadFailed = true;
    console.error('Could not load local data:', error);
    state = defaultState();
    showToast('خواندن اطلاعات ذخیره‌شده ممکن نشد؛ قبل از ادامه، فایل پشتیبان را بررسی کن.', 'error');
  }
}
let state = defaultState();
let activeView = 'home';
let selectedChilla = 0;
let modalDayIndex = null;
let timerInterval = null;
let deferredInstallPrompt = null;
let nativeNotifications = null;

function saveState() {
  if (window.chellehLoadFailed) return false;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
  catch (error) { console.error('Could not save local data:', error); showToast('ذخیره اطلاعات انجام نشد؛ فضای ذخیره‌سازی مرورگر را بررسی کن.', 'error'); return false; }
}
function activeHabit() { return state.habits.find(h => h.id === state.activeId) || null; }
function currentDayKey() { return habitDateKey(new Date(), state.settings.dayEndHour); }
function currentIndex(habit) { return habit?.startDate ? daysBetween(habit.startDate, currentDayKey()) : null; }
function selectCurrentChilla(habit) { const index = currentIndex(habit); selectedChilla = index !== null && index >= 0 ? Math.min(9, Math.floor(index / DAYS_PER_CHILLA)) : 0; }
function countStatuses(cells, start, end) {
  const counts = { small: 0, special: 0, urgent: 0 };
  for (let i = Math.max(0, start); i < Math.min(end, cells.length); i++) {
    if (cells[i] === 1) counts.small++;
    else if (cells[i] === 2) counts.special++;
    else if (cells[i] === 3) counts.urgent++;
  }
  return counts;
}
function getStreak(habit, successfulOnly = false) {
  if (!habit) return 0;
  let cursor = currentDayKey();
  if (!habit.checkIns[cursor]) cursor = addDays(cursor, -1);
  let streak = 0;
  for (let guard = 0; guard < 5000; guard++) {
    const status = Number(habit.checkIns[cursor] || 0);
    if (!status || (successfulOnly && status === 4)) break;
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}
function getAnalysisFor(habit, chilla, period) {
  if (!habit) return null;
  const bucket = habit.analyses[chilla] || emptyAnalysis();
  return period === 'full' ? bucket.full : bucket.periods[Number(period)];
}
function analysisMetrics(habit, chilla, period) {
  const full = period === 'full';
  const start = chilla * DAYS_PER_CHILLA + (full ? 0 : Number(period) * DAYS_PER_REVIEW);
  const end = full ? start + DAYS_PER_CHILLA : start + DAYS_PER_REVIEW;
  const index = currentIndex(habit);
  const daysCalculated = index === null ? 0 : Math.max(0, Math.min(end - start, index - start + 1));
  const counts = countStatuses(habit.cells, start, end);
  const early = countStatuses(habit.cells, chilla * DAYS_PER_CHILLA, chilla * DAYS_PER_CHILLA + DAYS_PER_REVIEW);
  const failureCount = habit.attempts.filter(attempt => {
    const failureIndex = Number(attempt.failureIndex || 0);
    if (Math.floor(failureIndex / DAYS_PER_CHILLA) !== chilla) return false;
    return full || Math.floor((failureIndex % DAYS_PER_CHILLA) / DAYS_PER_REVIEW) === Number(period);
  }).length;
  const earlyRelevant = full || Number(period) === 0;
  return {
    start, end, daysCalculated, ...counts, failureCount,
    specialEarly: earlyRelevant && early.special > Math.round(MAX_SPECIAL / 4),
    urgentEarly: earlyRelevant && early.urgent > Math.round(MAX_URGENT / 4),
    specialOver: countStatuses(habit.cells, chilla * DAYS_PER_CHILLA, (chilla + 1) * DAYS_PER_CHILLA).special > MAX_SPECIAL,
    urgentOver: countStatuses(habit.cells, chilla * DAYS_PER_CHILLA, (chilla + 1) * DAYS_PER_CHILLA).urgent > MAX_URGENT,
    earlySpecialCount: early.special, earlyUrgentCount: early.urgent,
    specialCap: MAX_SPECIAL, urgentCap: MAX_URGENT, earlyRelevant
  };
}
function analysisDue(habit) {
  const index = currentIndex(habit);
  if (index === null || index < 0 || index >= TOTAL_DAYS) return null;
  const lastChilla = Math.floor(index / DAYS_PER_CHILLA);
  for (let chilla = 0; chilla <= lastChilla; chilla++) {
    for (let period = 0; period < 4; period++) {
      const endIndex = chilla * DAYS_PER_CHILLA + (period + 1) * DAYS_PER_REVIEW - 1;
      if (index >= endIndex && !getAnalysisFor(habit, chilla, period)?.completedAt) return { chilla, period, full: false };
    }
    const chillaEndIndex = (chilla + 1) * DAYS_PER_CHILLA - 1;
    if (index >= chillaEndIndex && !getAnalysisFor(habit, chilla, 'full')?.completedAt) return { chilla, period: 'full', full: true };
  }
  return null;
}
function showToast(message, type = 'normal') {
  const region = $('toastRegion'); if (!region) return;
  const node = document.createElement('div'); node.className = `toast ${type}`; node.textContent = message; region.appendChild(node);
  setTimeout(() => node.remove(), 3600);
}
function celebrate(title, text) {
  const box = $('celebration'); $('celebrationTitle').textContent = title; $('celebrationText').textContent = text;
  box.classList.add('show'); setTimeout(() => box.classList.remove('show'), 1900);
}
function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function setView(view) {
  activeView = view;
  document.querySelectorAll('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  document.querySelectorAll('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
  if (view === 'home') renderHome();
  if (view === 'habits') renderHabits();
  if (view === 'analysis') renderAnalysis();
  if (view === 'history') renderHistory();
  if (view === 'settings') renderSettings();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function renderHeader() {
  $('headerDate').textContent = jalaliFormat(currentDayKey());
  $('homeDatePill').textContent = jalaliFormat(currentDayKey());
  $('homeDateLine').textContent = `روز کاری تو تا ساعت ${toFa(pad(state.settings.dayEndHour))}:۰۰ ادامه دارد.`;
}
function renderEmptyStates() {
  const hasHabits = state.habits.length > 0;
  $('homeEmpty').hidden = hasHabits; $('homeContent').hidden = !hasHabits;
  $('habitsEmpty').hidden = hasHabits; $('habitsContent').hidden = !hasHabits;
  $('analysisEmpty').hidden = hasHabits; $('analysisContent').hidden = !hasHabits;
  const hasHistory = state.habits.some(h => h.attempts.length);
  $('historyEmpty').hidden = hasHistory; $('historyContent').hidden = !hasHistory;
}
function renderHome() {
  renderHeader(); renderEmptyStates();
  const habit = activeHabit(); if (!habit) return;
  const index = currentIndex(habit);
  $('dailyHabitName').textContent = habit.name;
  const inProgress = index !== null && index >= 0 && index < TOTAL_DAYS;
  const day = inProgress ? index + 1 : (index !== null && index < 0 ? 1 : TOTAL_DAYS);
  $('dailyDayNumber').textContent = toFa(day);
  $('dailyChillaNumber').textContent = inProgress ? `روز ${toFa((index % 40) + 1)} · چله ${toFa(Math.floor(index / 40) + 1)}` : (index !== null && index < 0 ? `شروع از ${jalaliFormat(habit.startDate)}` : 'دوره فعلی پایان یافته');
  const status = inProgress ? Number(habit.cells[index] || 0) : 0;
  const labels = { 0: 'ثبت نشده', 1: 'لقمه کوچک ثبت شد', 2: 'لقمه ویژه ثبت شد', 3: 'لقمه اضطراری ثبت شد' };
  $('dailyStatusBadge').textContent = labels[status] || (index < 0 ? 'تلاش جدید از فردا' : 'پایان دوره');
  $('dailyStatusBadge').className = `status-badge ${status ? 'done' : ''}`;
  document.querySelectorAll('#dailyActions [data-status]').forEach(button => button.classList.toggle('selected', Number(button.dataset.status) === status && status !== 0));
  $('dailyActions').style.opacity = inProgress ? '1' : '.48';
  $('dailyActions').querySelectorAll('button').forEach(button => button.disabled = !inProgress);
  $('clearTodayButton').hidden = !status;
  $('recordFailureButton').disabled = !inProgress || status > 0;
  $('recordFailureButton').title = status > 0 ? 'برای ثبت شکست، ابتدا ثبت امروز را اصلاح یا پاک کن.' : '';
  $('dailySaveHint').textContent = status ? 'وضعیت امروز روی همین دستگاه ذخیره شد.' : 'ثبت صادقانه، حتی در روزهای سخت، ارزشمند است.';
  $('loggingStreak').textContent = toFa(getStreak(habit, false));
  $('successStreak').textContent = toFa(getStreak(habit, true));
  const completedDays = index === null ? 0 : Math.max(0, Math.min(TOTAL_DAYS, index + 1));
  $('currentProgress').textContent = `${toFa(completedDays)} / ${toFa(TOTAL_DAYS)}`;
  $('currentProgressFill').style.width = `${completedDays / TOTAL_DAYS * 100}%`;
  $('currentProgressText').textContent = index !== null && index < 0 ? 'تلاش جدید از روز ۱ آغاز می‌شود.' : `چله ${toFa(Math.min(10, Math.floor(Math.max(0, completedDays - 1) / 40) + 1))} از ۱۰`;
  const chilla = inProgress ? Math.floor(index / 40) : Math.min(9, Math.floor(Math.max(0, completedDays - 1) / 40));
  const counts = countStatuses(habit.cells, chilla * 40, (chilla + 1) * 40);
  $('homeSmallCount').textContent = toFa(counts.small); $('homeSpecialCount').textContent = toFa(counts.special); $('homeUrgentCount').textContent = toFa(counts.urgent);
  const due = analysisDue(habit); const reminder = $('analysisReminder');
  if (due) {
    reminder.hidden = false;
    $('analysisReminderTitle').textContent = due.full ? `چله ${toFa(due.chilla + 1)} تمام شد؛ وقت تحلیل جامع است.` : `۱۰ روز ${toFa(due.period + 1)} چله ${toFa(due.chilla + 1)} تمام شد.`;
    $('analysisReminderText').textContent = due.full ? 'آمار ۴۰ روز را مرور و جمع‌بندی چله را ثبت کن.' : 'آمار این بازه آماده است؛ چند دقیقه برای مرورش وقت بگذار.';
    reminder.dataset.chilla = due.chilla; reminder.dataset.period = due.period;
  } else { reminder.hidden = true; }
  renderCycleStrip(habit, index);
}
function renderCycleStrip(habit, index) {
  const host = $('homeCycleStrip'); host.innerHTML = '';
  for (let c = 0; c < 10; c++) {
    const item = document.createElement('div');
    const completed = index !== null && index >= (c + 1) * 40;
    const active = index !== null && index >= c * 40 && index < (c + 1) * 40;
    item.className = `cycle-item${completed ? ' done' : ''}${active ? ' active' : ''}`;
    item.innerHTML = `<b>${completed ? '✓ ' : ''}چله ${toFa(c + 1)}</b><small>${toFa(c * 40 + 1)}–${toFa((c + 1) * 40)}</small>`;
    host.appendChild(item);
  }
}
function renderHabitSelects() {
  const selects = [$('habitSelect'), $('analysisHabitSelect')];
  selects.forEach(select => {
    const previous = select.value || state.activeId || '';
    select.innerHTML = '';
    state.habits.forEach(habit => { const option = document.createElement('option'); option.value = habit.id; option.textContent = habit.name; select.appendChild(option); });
    if (state.habits.some(h => h.id === previous)) select.value = previous;
    else if (state.activeId) select.value = state.activeId;
  });
}
function renderHabits() {
  renderEmptyStates(); if (!activeHabit()) return;
  renderHabitSelects();
  const habit = activeHabit();
  $('habitNameInput').value = habit.name; $('startDateInput').value = habit.startDate || '';
  $('finalGoalInput').value = habit.finalGoal || '';
  const index = currentIndex(habit);
  $('gridTitle').textContent = `جدول ۴۰۰ روزه · ${habit.name}`;
  $('gridPosition').textContent = `چله ${toFa(selectedChilla + 1)}`;
  renderChillaTabs(habit, index); renderGrid(habit, index); renderDefinitions(habit);
  const chillaEnd = (selectedChilla + 1) * DAYS_PER_CHILLA;
  const score = $('chillaScoreInput'); score.value = habit.scores[selectedChilla] ?? '';
  score.disabled = index === null || index < chillaEnd;
}
function renderChillaTabs(habit, index) {
  const host = $('chillaTabs'); host.innerHTML = '';
  for (let chilla = 0; chilla < 10; chilla++) {
    const button = document.createElement('button');
    const complete = index !== null && index >= (chilla + 1) * 40;
    const current = index !== null && index >= chilla * 40 && index < (chilla + 1) * 40;
    button.className = `chilla-tab${selectedChilla === chilla ? ' active' : ''}${current ? ' current' : ''}`;
    button.type = 'button'; button.textContent = `${complete ? '✓ ' : ''}چله ${toFa(chilla + 1)}`;
    button.addEventListener('click', () => { selectedChilla = chilla; renderHabits(); }); host.appendChild(button);
  }
}
function renderGrid(habit, index) {
  const host = $('habitGrid'); host.innerHTML = '';
  const start = selectedChilla * 40;
  const labels = { 0: '', 1: '✓', 2: '−', 3: '!' };
  for (let i = start; i < start + 40; i++) {
    const status = Number(habit.cells[i] || 0); const dayDate = habit.startDate ? addDays(habit.startDate, i) : null;
    const button = document.createElement('button'); button.type = 'button';
    button.className = `day-cell ${status === 1 ? 'small' : status === 2 ? 'special' : status === 3 ? 'urgent' : ''}${index === i ? ' today' : ''}`;
    button.disabled = !dayDate || (index !== null && i > index);
    button.setAttribute('aria-label', `روز ${i + 1}، ${status === 0 ? 'ثبت نشده' : status === 1 ? 'لقمه کوچک' : status === 2 ? 'لقمه ویژه' : 'لقمه اضطراری'}`);
    button.innerHTML = `<strong>${toFa(i + 1)}</strong><small>${dayDate ? shortDate(dayDate) : '—'}</small>${labels[status] ? `<span>${labels[status]}</span>` : ''}`;
    button.addEventListener('click', () => openStatusModal(i)); host.appendChild(button);
  }
}
function renderDefinitions(habit) {
  const text = habit.texts[selectedChilla] || { small: '', special: '', urgent: '' };
  $('biteDefinitionTitle').textContent = `تعریف لقمه‌ها · چله ${toFa(selectedChilla + 1)}`;
  $('smallDefinition').value = text.small; $('specialDefinition').value = text.special; $('urgentDefinition').value = text.urgent;
}
function openStatusModal(index) {
  modalDayIndex = index; const habit = activeHabit(); const key = habit.startDate ? addDays(habit.startDate, index) : null;
  $('statusModalTitle').textContent = `ثبت روز ${toFa(index + 1)}`; $('statusModalDate').textContent = key ? jalaliFormat(key) : '—';
  $('statusModal').hidden = false;
}
function closeStatusModal() { $('statusModal').hidden = true; modalDayIndex = null; }
function recordStatus(habit, index, status) {
  if (!habit || !habit.startDate || index < 0 || index >= TOTAL_DAYS) return false;
  const todayIndex = currentIndex(habit);
  if (todayIndex === null || index > todayIndex) { showToast('ثبت روزهای آینده امکان‌پذیر نیست.'); return false; }
  const key = addDays(habit.startDate, index);
  const previous = Number(habit.cells[index] || 0);
  if (previous === status) return true;
  habit.undoHistory.push({ index, previous });
  habit.cells[index] = status;
  if (status > 0) habit.checkIns[key] = status;
  else delete habit.checkIns[key];
  saveState(); renderAll();
  if (status > 0) celebrate('ثبت شد!', 'یک قدم دیگر در مسیرت ثبت شد.');
  refreshReminders();
  return true;
}
function registerFailure() {
  const habit = activeHabit(); if (!habit) return;
  const index = currentIndex(habit); const key = currentDayKey();
  if (index === null || index < 0 || index >= TOTAL_DAYS) { showToast('برای این عادت، امروز در بازه فعال قرار ندارد.'); return; }
  if (habit.cells[index] > 0) { showToast('امروز برای این عادت لقمه ثبت شده است. ابتدا ثبت امروز را اصلاح یا پاک کن.', 'error'); return; }
  const ok = confirm(`شکست امروز ثبت شود؟\n\nتلاش فعلی تا روز ${toFa(index + 1)} در تاریخچه ذخیره می‌شود و تلاش جدید از فردا، روز ۱ و چله ۱ آغاز خواهد شد. این کار قابل بازگشت خودکار نیست؛ فایل پشتیبان هم می‌توانی بگیری.`);
  if (!ok) return;
  const archivedCells = habit.cells.slice(); archivedCells[index] = 4;
  habit.attempts.unshift({
    id: makeId(), name: habit.name, startDate: habit.startDate, failureDate: key, failureIndex: index,
    daysElapsed: index + 1, cells: archivedCells, texts: clone(habit.texts), scores: clone(habit.scores), analyses: clone(habit.analyses), archivedAt: new Date().toISOString()
  });
  habit.checkIns[key] = 4;
  habit.startDate = addDays(key, 1);
  habit.cells = Array(TOTAL_DAYS).fill(0);
  habit.scores = Array(10).fill('');
  habit.analyses = Array.from({ length: 10 }, emptyAnalysis);
  habit.undoHistory = [];
  selectedChilla = 0;
  saveState(); renderAll(); setView('home');
  celebrate('شروع دوباره 🌱', 'تلاش قبلی محفوظ ماند؛ فردا از روز ۱ شروع می‌کنی.');
  refreshReminders();
}
function undoLastChange() {
  const habit = activeHabit(); if (!habit) return;
  const change = habit.undoHistory.pop();
  if (!change) { showToast('تغییری برای بازگشت وجود ندارد.'); return; }
  habit.cells[change.index] = Number(change.previous || 0);
  const key = habit.startDate ? addDays(habit.startDate, change.index) : null;
  if (key) { if (change.previous > 0) habit.checkIns[key] = change.previous; else delete habit.checkIns[key]; }
  saveState(); renderAll(); showToast('آخرین تغییر بازگردانده شد.'); refreshReminders();
}
function clearSelectedChilla() {
  const habit = activeHabit(); if (!habit) return;
  if (!confirm(`وضعیت روزهای ${toFa(selectedChilla * 40 + 1)} تا ${toFa((selectedChilla + 1) * 40)} این چله پاک شود؟ تحلیل و امتیاز همین چله نیز پاک می‌شود.`)) return;
  const start = selectedChilla * 40;
  for (let i = start; i < start + 40; i++) {
    habit.cells[i] = 0;
    const key = habit.startDate ? addDays(habit.startDate, i) : null;
    if (key) delete habit.checkIns[key];
  }
  habit.undoHistory = habit.undoHistory.filter(item => item.index < start || item.index >= start + 40);
  habit.scores[selectedChilla] = '';
  habit.analyses[selectedChilla] = emptyAnalysis();
  saveState(); renderAll(); showToast('اطلاعات چله انتخابی پاک شد.'); refreshReminders();
}
function renderAnalysis() {
  renderEmptyStates(); if (!activeHabit()) return;
  renderHabitSelects();
  const chillaSelect = $('analysisChillaSelect'); const previous = chillaSelect.value || '0';
  chillaSelect.innerHTML = '';
  for (let i = 0; i < 10; i++) { const option = document.createElement('option'); option.value = String(i); option.textContent = `چله ${toFa(i + 1)}`; chillaSelect.appendChild(option); }
  chillaSelect.value = String(Math.min(9, Math.max(0, Number(previous))));
  renderAnalysisDetails();
}
function selectedAnalysisParams() {
  return { habit: state.habits.find(h => h.id === $('analysisHabitSelect').value) || activeHabit(), chilla: Number($('analysisChillaSelect').value || 0), period: $('analysisPeriodSelect').value };
}
function renderAnalysisDetails() {
  if (!state.habits.length) return;
  const { habit, chilla, period } = selectedAnalysisParams(); if (!habit) return;
  const metrics = analysisMetrics(habit, chilla, period); const saved = getAnalysisFor(habit, chilla, period) || emptyAnalysis().periods[0];
  const full = period === 'full';
  $('writingAnalysisTitle').textContent = full ? `تحلیل جامع چله ${toFa(chilla + 1)}` : `تحلیل روزهای ${toFa(Number(period) * 10 + 1)} تا ${toFa(Number(period) * 10 + 10)} · چله ${toFa(chilla + 1)}`;
  $('analysisRangeText').textContent = full ? '۴۰ روز کامل' : `روز ${toFa(metrics.start + 1)} تا ${toFa(metrics.end)} از دوره ۴۰۰ روزه`;
  const due = metrics.daysCalculated >= (full ? 40 : 10);
  $('analysisStatus').textContent = saved.completedAt ? '✓ تحلیل تکمیل شده' : due ? 'وقت تحلیل رسیده' : 'بازه هنوز کامل نشده';
  $('analysisStatus').className = `status-badge ${saved.completedAt ? 'done' : due ? 'due' : ''}`;
  $('analysisPerformance').value = saved.performance || ''; $('analysisSuccess').value = saved.success || ''; $('analysisObstacles').value = saved.obstacles || ''; $('analysisNextStep').value = saved.nextStep || '';
  $('analysisSavedAt').textContent = saved.completedAt ? `آخرین تکمیل: ${jalaliFormat(dateKey(new Date(saved.completedAt)))}` : 'ذخیره خودکار هنگام تایپ';
  const tbody = $('analysisTableBody'); tbody.innerHTML = '';
  state.habits.forEach(rowHabit => {
    const m = analysisMetrics(rowHabit, chilla, period); const tr = document.createElement('tr');
    const flag = value => `<span class="flag ${value ? 'yes' : 'no'}">${value ? 'بله' : 'خیر'}</span>`;
    const earlySpecial = m.earlyRelevant ? flag(m.specialEarly) : '<span class="muted">—</span>';
    const earlyUrgent = m.earlyRelevant ? flag(m.urgentEarly) : '<span class="muted">—</span>';
    tr.innerHTML = `<td>${escapeHTML(rowHabit.name)}</td><td>${toFa(m.daysCalculated)}</td><td>${toFa(m.small)}</td><td>${toFa(m.special)}</td><td>${toFa(m.urgent)}</td><td>${toFa(m.failureCount)}</td><td>${earlySpecial}</td><td>${earlyUrgent}</td><td>${flag(m.specialOver)}</td><td>${flag(m.urgentOver)}</td>`;
    tbody.appendChild(tr);
  });
}
function saveAnalysis(complete = false) {
  const { habit, chilla, period } = selectedAnalysisParams(); if (!habit) return;
  const bucket = habit.analyses[chilla] || (habit.analyses[chilla] = emptyAnalysis());
  const target = period === 'full' ? bucket.full : bucket.periods[Number(period)];
  target.performance = $('analysisPerformance').value.trim(); target.success = $('analysisSuccess').value.trim(); target.obstacles = $('analysisObstacles').value.trim(); target.nextStep = $('analysisNextStep').value.trim();
  if (complete) { target.completedAt = new Date().toISOString(); target.timerSeconds = Number(target.timerSeconds || 0); }
  saveState();
  if (complete) { renderAnalysisDetails(); celebrate('تحلیل ذخیره شد!', 'مرور امروزت به بخشی از مسیر تبدیل شد.'); }
  else $('analysisSavedAt').textContent = 'ذخیره شد';
}
function renderHistory() {
  renderEmptyStates(); const host = $('historyContent'); host.innerHTML = '';
  state.habits.forEach(habit => habit.attempts.forEach(attempt => {
    const counts = countStatuses(attempt.cells || [], 0, Math.min(TOTAL_DAYS, attempt.daysElapsed || TOTAL_DAYS));
    const card = document.createElement('article'); card.className = 'history-card';
    card.innerHTML = `<div class="history-top"><div><h3>${escapeHTML(attempt.name || habit.name)}</h3><div class="history-meta">شروع: ${attempt.startDate ? jalaliFormat(attempt.startDate) : '—'}<br>شکست: ${attempt.failureDate ? jalaliFormat(attempt.failureDate) : '—'}</div></div><span class="status-badge">تلاش آرشیوشده</span></div><div class="history-stats"><span>بیشترین پیشرفت: <b>${toFa(attempt.daysElapsed || 0)} روز</b></span><span class="mini-small">کوچک ${toFa(counts.small)}</span><span class="mini-special">ویژه ${toFa(counts.special)}</span><span class="mini-urgent">اضطراری ${toFa(counts.urgent)}</span></div>`;
    host.appendChild(card);
  }));
}
function renderSettings() {
  const settings = state.settings;
  $('dayEndSelect').value = String(settings.dayEndHour);
  $('reminderEnabled').checked = !!settings.reminderEnabled; $('reminderTime').value = settings.reminderTime;
  $('secondReminderEnabled').checked = !!settings.secondReminderEnabled; $('secondReminderTime').value = settings.secondReminderTime;
  $('secondReminderTimeWrap').hidden = !settings.secondReminderEnabled;
  $('settingsTimerInput').value = String(settings.timerMinutes); $('settingsTimerLabel').textContent = `${toFa(settings.timerMinutes)} دقیقه`;
  updateNotificationStatus();
}
function updateSettingsFromUI() {
  state.settings.dayEndHour = Number($('dayEndSelect').value);
  state.settings.reminderEnabled = $('reminderEnabled').checked;
  state.settings.reminderTime = $('reminderTime').value || '23:30';
  state.settings.secondReminderEnabled = $('secondReminderEnabled').checked;
  state.settings.secondReminderTime = $('secondReminderTime').value || '00:30';
  state.settings.timerMinutes = Number($('settingsTimerInput').value || 4);
  $('secondReminderTimeWrap').hidden = !state.settings.secondReminderEnabled;
  $('settingsTimerLabel').textContent = `${toFa(state.settings.timerMinutes)} دقیقه`;
  $('timerMinutesInput').value = String(state.settings.timerMinutes); $('timerMinutesLabel').textContent = `${toFa(state.settings.timerMinutes)} دقیقه`;
  saveState(); renderAll(); refreshReminders();
}
function downloadBlob(blob, filename) {
  if (window.ChellehAndroid) { const reader = new FileReader(); reader.onload = () => window.ChellehAndroid.saveFile(filename, blob.type, String(reader.result).split(',')[1]); reader.readAsDataURL(blob); return; }
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportBackup() {
  const payload = { app: 'Habit Tracker', schemaVersion: 2, exportedAt: new Date().toISOString(), data: state };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), `habit-tracker-backup-${dateKey()}.json`);
  showToast('فایل پشتیبان آماده شد.', 'success');
}
function restoreBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result); const incoming = parsed.data || parsed;
      if (!incoming || !Array.isArray(incoming.habits)) throw new Error('Invalid backup');
      if (!confirm('اطلاعات فعلی این دستگاه با اطلاعات فایل پشتیبان جایگزین شود؟ پیشنهاد می‌کنیم ابتدا از وضعیت فعلی هم پشتیبان بگیری.')) return;
      state = normalizeState(incoming); saveState(); selectedChilla = 0; renderAll(); setView('home'); refreshReminders(); showToast('بازیابی پشتیبان با موفقیت انجام شد.', 'success');
    } catch (error) { showToast('فایل انتخاب‌شده پشتیبان معتبر نیست.', 'error'); }
  };
  reader.readAsText(file);
}
function exportAnalysisCSV() {
  if (!state.habits.length) return;
  const { chilla, period } = selectedAnalysisParams();
  const headers = ['نام عادت','روزهای محاسبه','لقمه کوچک','لقمه ویژه','لقمه اضطراری','تعداد شکست','ویژه زودهنگام','اضطراری زودهنگام','ویژه بیش‌ازحد','اضطراری بیش‌ازحد'];
  const rows = [headers];
  state.habits.forEach(habit => {
    const m = analysisMetrics(habit, chilla, period);
    rows.push([habit.name,m.daysCalculated,m.small,m.special,m.urgent,m.failureCount,m.earlyRelevant ? (m.specialEarly ? 'بله' : 'خیر') : '—',m.earlyRelevant ? (m.urgentEarly ? 'بله' : 'خیر') : '—',m.specialOver ? 'بله' : 'خیر',m.urgentOver ? 'بله' : 'خیر']);
  });
  const csv = '\uFEFF' + rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `habit-analysis-${dateKey()}.csv`);
}
function notificationPlugin() {
  if (window.ChellehAndroid) return {
    checkPermissions: async () => ({display: window.ChellehAndroid.allowed() ? 'granted' : 'denied'}),
    requestPermissions: async () => { window.ChellehAndroid.requestNotifications(); return {display: window.ChellehAndroid.allowed() ? 'granted' : 'denied'}; },
    cancel: async data => { window.ChellehAndroid.cancel(JSON.stringify(data.notifications)); },
    schedule: async data => { window.ChellehAndroid.schedule(JSON.stringify(data.notifications)); }
  };
  if (nativeNotifications) return nativeNotifications;
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.() && typeof cap.registerPlugin === 'function') {
    nativeNotifications = cap.registerPlugin('LocalNotifications');
    return nativeNotifications;
  }
  return null;
}
function notificationId(dayKey, type) {
  const numeric = Number(dayKey.replace(/-/g, ''));
  return NOTIFICATION_BASE_ID + (numeric * 2) + (type === 'second' ? 1 : 0);
}
function dateAtTime(dayKey, time) {
  const date = dateFromKey(dayKey); if (!date) return null;
  const [hour, minute] = time.split(':').map(Number); date.setHours(hour, minute, 0, 0); return date;
}
function reminderDateAt(day, time) { return dateAtTime(Number(time.split(':')[0]) < state.settings.dayEndHour ? addDays(day,1) : day, time); }
function reminderDaysToSchedule() {
  if (!state.habits.length) return [];
  const settings = state.settings; const today = currentDayKey(); const result = [];
  for (let offset = 0; offset < NOTIFICATION_HORIZON; offset++) {
    const logicalDay = addDays(today, offset);
    if (state.habits.length && state.habits.every(h => { const i = daysBetween(h.startDate, logicalDay); return i === null || i < 0 || i >= h.cells.length || Number(h.cells[i]) > 0 || h.checkIns[logicalDay] === 4; })) continue;
    const firstAt = reminderDateAt(logicalDay, settings.reminderTime);
    const secondAt = reminderDateAt(logicalDay, settings.secondReminderTime);
    if (firstAt && firstAt.getTime() > Date.now() + 5000) result.push({ logicalDay, type: 'first', at: firstAt });
    if (settings.secondReminderEnabled && secondAt && secondAt.getTime() > Date.now() + 5000) result.push({ logicalDay, type: 'second', at: secondAt });
  }
  return result;
}
async function refreshNativeReminders(requestPermission = false) {
  const plugin = notificationPlugin(); if (!plugin) return false;
  try {
    let permission = await plugin.checkPermissions();
    if (permission.display !== 'granted' && requestPermission) permission = await plugin.requestPermissions();
    if (permission.display !== 'granted') { updateNotificationStatus('اجازه اعلان داده نشده است.'); return false; }
    const cancelList = [];
    for (let offset = 0; offset < NOTIFICATION_HORIZON + 2; offset++) {
      const day = addDays(currentDayKey(), offset); cancelList.push({ id: notificationId(day, 'first') }, { id: notificationId(day, 'second') });
    }
    await plugin.cancel({ notifications: cancelList });
    if (!state.settings.reminderEnabled) { updateNotificationStatus('یادآوری خاموش است.'); return true; }
    const schedule = reminderDaysToSchedule();
    const notifications = schedule.map(item => ({
      id: notificationId(item.logicalDay, item.type),
      title: item.type === 'first' ? 'وقت ثبت امشب 🌱' : 'یادآوری دوم ثبت روزانه',
      body: item.type === 'first' ? 'چند لحظه برای ثبت وضعیت عادت‌هایت وقت بگذار.' : 'اگر هنوز وضعیت امروز را ثبت نکرده‌ای، همین حالا ثبتش کن.',
      schedule: { at: item.at, allowWhileIdle: true },
      extra: { logicalDay: item.logicalDay, type: item.type }
    }));
    if (notifications.length) await plugin.schedule({ notifications });
    updateNotificationStatus('اعلان‌های اندروید زمان‌بندی شدند؛ ممکن است مدیریت باتری گوشی زمان را کمی جابه‌جا کند.');
    return true;
  } catch (error) {
    console.error('Native reminder scheduling failed:', error);
    updateNotificationStatus('زمان‌بندی اعلان انجام نشد؛ مجوزها را در تنظیمات گوشی بررسی کن.');
    return false;
  }
}
function updateNotificationStatus(message) {
  const plugin = notificationPlugin();
  if (message) { $('notificationStatus').textContent = message; return; }
  if (plugin) $('notificationStatus').textContent = 'اعلان‌های محلی اندروید در دسترس‌اند.';
  else if ('Notification' in window) $('notificationStatus').textContent = `وضعیت اعلان مرورگر: ${Notification.permission === 'granted' ? 'مجاز' : Notification.permission === 'denied' ? 'مسدود' : 'نیازمند اجازه'}`;
  else $('notificationStatus').textContent = 'این مرورگر از اعلان پشتیبانی نمی‌کند.';
}
async function requestNotificationPermission() {
  const plugin = notificationPlugin();
  if (plugin) { await refreshNativeReminders(true); return; }
  if (!('Notification' in window)) { showToast('اعلان در این مرورگر پشتیبانی نمی‌شود.', 'error'); return; }
  try {
    const permission = await Notification.requestPermission();
    updateNotificationStatus();
    if (permission === 'granted') { showToast('اجازه اعلان فعال شد.', 'success'); checkWebReminder(); }
    else showToast('اجازه اعلان داده نشد. می‌توانی بعداً از تنظیمات مرورگر فعالش کنی.');
  } catch (error) { showToast('فعال‌سازی اعلان ممکن نشد.', 'error'); }
}
function webReminderKey(day, type) { return `${day}:${type}`; }
function checkWebReminder() {
  if (!state.habits.length || notificationPlugin() || !('Notification' in window) || Notification.permission !== 'granted' || !state.settings.reminderEnabled) return;
  const logicalDay = currentDayKey(); if (state.habits.length && state.habits.every(h => { const i = daysBetween(h.startDate, logicalDay); return i === null || i < 0 || i >= h.cells.length || Number(h.cells[i]) > 0 || h.checkIns[logicalDay] === 4; })) return;
  const now = Date.now();
  const candidates = [{ type: 'first', at: reminderDateAt(logicalDay, state.settings.reminderTime), title: 'وقت ثبت امشب 🌱', body: 'وضعیت امروزت را ثبت کن.' }];
  if (state.settings.secondReminderEnabled) candidates.push({ type: 'second', at: reminderDateAt(logicalDay, state.settings.secondReminderTime), title: 'یادآوری دوم', body: 'اگر هنوز ثبت نکرده‌ای، وضعیت امروز را مشخص کن.' });
  candidates.forEach(item => {
    if (!item.at || now < item.at.getTime() || now > item.at.getTime() + 30 * 60 * 1000) return;
    const key = webReminderKey(logicalDay, item.type); if (state.remindersFired[key]) return;
    state.remindersFired[key] = true; saveState();
    if (navigator.serviceWorker?.controller) navigator.serviceWorker.ready.then(reg => reg.showNotification(item.title, { body: item.body, icon: './icon-192.png', badge: './icon-192.png', tag: key, data: { view: 'home' } })).catch(() => new Notification(item.title, { body: item.body }));
    else new Notification(item.title, { body: item.body });
  });
}
function refreshReminders() {
  if (notificationPlugin()) refreshNativeReminders(false);
  else checkWebReminder();
}
function cancelCurrentDayReminders() {
  const plugin = notificationPlugin(); if (!plugin) return;
  const today = currentDayKey();
  plugin.cancel({ notifications: [{ id: notificationId(today, 'first') }, { id: notificationId(today, 'second') }] }).catch(error => console.warn(error));
  refreshNativeReminders(false);
}
function timerRemainingMs() {
  const session = state.timerSession; if (!session) return state.settings.timerMinutes * 60000;
  if (session.running && session.endsAt) return Math.max(0, session.endsAt - Date.now());
  return Math.max(0, Number(session.remainingMs || 0));
}
function formatTimer(ms) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000); return `${toFa(pad(Math.floor(seconds / 60)))}:${toFa(pad(seconds % 60))}`;
}
function renderTimer() {
  const remaining = timerRemainingMs(); $('timerDisplay').textContent = formatTimer(remaining);
  const running = !!state.timerSession?.running;
  $('timerState').textContent = remaining === 0 ? 'زمان جلسه تمام شد' : running ? 'در حال تمرکز…' : 'آماده شروع';
  $('timerStartButton').textContent = running ? 'توقف' : (state.timerSession?.remainingMs < state.timerSession?.durationMs ? 'ادامه' : 'شروع');
  $('timerMinutesInput').value = String(state.settings.timerMinutes); $('timerMinutesLabel').textContent = `${toFa(state.settings.timerMinutes)} دقیقه`;
}
function finishTimer() {
  if (!state.timerSession) return;
  const session = state.timerSession;
  const elapsed = Number(session.durationMs || 0) / 1000;
  state.timerSession = { ...session, running: false, remainingMs: 0, endsAt: null, completedAt: new Date().toISOString() };
  const context = session.context || currentTimerContext();
  const habit = context.habitId ? state.habits.find(item => item.id === context.habitId) : null;
  const bucket = habit?.analyses?.[context.chilla]; const target = context.period === 'full' ? bucket?.full : bucket?.periods?.[Number(context.period)];
  if (target) target.timerSeconds = Number(target.timerSeconds || 0) + elapsed;
  saveState(); renderTimer(); celebrate('چهار دقیقه برای خودت!', 'جلسه تمرکز به پایان رسید.');
  try { const AudioContextClass = window.AudioContext || window.webkitAudioContext; if (AudioContextClass) { const context = new AudioContextClass(); const oscillator = context.createOscillator(); const gain = context.createGain(); oscillator.frequency.value = 660; oscillator.connect(gain); gain.connect(context.destination); gain.gain.setValueAtTime(.08, context.currentTime); oscillator.start(); oscillator.stop(context.currentTime + .22); } } catch (_) {}
}
function selectedAnalysisParamsSafe() {
  if (!$('analysisHabitSelect') || !$('analysisChillaSelect') || !$('analysisPeriodSelect')) return { habit: null, chilla: 0, period: 0 };
  return selectedAnalysisParams();
}
function currentTimerContext() { const { habit, chilla, period } = selectedAnalysisParamsSafe(); return { habitId: habit?.id || null, chilla, period }; }
function timerTick() {
  if (!state.timerSession?.running) return;
  const remaining = timerRemainingMs();
  if (remaining <= 0) finishTimer(); else renderTimer();
}
function startOrPauseTimer() {
  const session = state.timerSession;
  if (session?.running) {
    const remaining = timerRemainingMs(); state.timerSession = { ...session, running: false, remainingMs: remaining, endsAt: null };
  } else {
    const duration = session?.remainingMs > 0 ? session.remainingMs : state.settings.timerMinutes * 60000;
    state.timerSession = { durationMs: session?.durationMs || state.settings.timerMinutes * 60000, remainingMs: duration, endsAt: Date.now() + duration, running: true, context: session?.context || currentTimerContext() };
  }
  saveState(); renderTimer();
}
function resetTimer() {
  const duration = state.settings.timerMinutes * 60000;
  state.timerSession = { durationMs: duration, remainingMs: duration, endsAt: null, running: false };
  saveState(); renderTimer();
}
function startAppTimer() {
  if (timerInterval) clearInterval(timerInterval);
  if (!state.timerSession) state.timerSession = {durationMs:state.settings.timerMinutes*60000,remainingMs:state.settings.timerMinutes*60000,running:false,endsAt:null};
  renderTimer(); timerInterval = setInterval(timerTick, 250);
}
function createNewHabit() {
  const name = prompt('نام عادت جدید را بنویس:', `عادت ${toFa(state.habits.length + 1)}`);
  if (name === null) return;
  const cleanName = name.trim(); if (!cleanName) { showToast('نام عادت نمی‌تواند خالی باشد.'); return; }
  const habit = createHabit(cleanName, currentDayKey()); state.habits.push(habit); state.activeId = habit.id; selectedChilla = 0;
  saveState(); renderAll(); setView('habits'); showToast('عادت جدید ساخته شد.', 'success'); refreshReminders();
}
function duplicateActiveHabit() {
  const source = activeHabit(); if (!source) return;
  const copy = clone(source); copy.id = makeId(); copy.name = `${source.name} - کپی`; copy.undoHistory = [];
  state.habits.push(copy); state.activeId = copy.id; selectCurrentChilla(copy); saveState(); renderAll(); showToast('نسخه‌ای از عادت همراه با سوابقش ساخته شد.', 'success'); refreshReminders();
}
function deleteActiveHabit() {
  const habit = activeHabit(); if (!habit) return;
  if (!confirm(`عادت «${habit.name}» و تاریخچه آن از این دستگاه حذف شود؟`)) return;
  state.habits = state.habits.filter(item => item.id !== habit.id); state.activeId = state.habits[0]?.id || null; selectedChilla = 0;
  saveState(); renderAll(); showToast('عادت حذف شد.'); refreshReminders();
}
function bindEvents() {
  document.querySelectorAll('.nav-item').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  document.querySelectorAll('[data-action="create-first"]').forEach(button => button.addEventListener('click', createNewHabit));
  document.querySelectorAll('[data-action="open-habits"]').forEach(button => button.addEventListener('click', () => setView('habits')));
  document.querySelectorAll('[data-action="open-analysis"]').forEach(button => button.addEventListener('click', () => {
    const reminder = $('analysisReminder'); if (reminder.dataset.chilla) $('analysisChillaSelect').value = reminder.dataset.chilla;
    if (reminder.dataset.period === 'full') $('analysisPeriodSelect').value = 'full'; else if (reminder.dataset.period) $('analysisPeriodSelect').value = reminder.dataset.period;
    setView('analysis');
  }));
  $('addHabitButton').addEventListener('click', createNewHabit);
  $('habitSelect').addEventListener('change', event => { state.activeId = event.target.value; selectCurrentChilla(activeHabit()); saveState(); renderAll(); });
  $('analysisHabitSelect').addEventListener('change', event => { state.activeId = event.target.value; selectCurrentChilla(activeHabit()); saveState(); renderHome(); renderHabits(); renderAnalysisDetails(); });
  $('analysisChillaSelect').addEventListener('change', renderAnalysisDetails); $('analysisPeriodSelect').addEventListener('change', renderAnalysisDetails);
  $('habitNameInput').addEventListener('input', event => { const h = activeHabit(); if (!h) return; h.name = event.target.value; saveState(); $('gridTitle').textContent = `جدول ۴۰۰ روزه · ${h.name}`; renderHabitSelects(); $('dailyHabitName').textContent = h.name; });
  $('startDateInput').addEventListener('change', event => {
    const h = activeHabit(); if (!h) return; const next = event.target.value || null;
    const hasEntries = h.cells.some(value => value > 0);
    if (hasEntries && next !== h.startDate && !confirm('تغییر تاریخ شروع، تاریخ متناظر خانه‌های ثبت‌شده را تغییر می‌دهد. ادامه می‌دهی؟')) { event.target.value = h.startDate || ''; return; }
    const previousStart = h.startDate;
    if (previousStart && previousStart !== next) {
      for (let i = 0; i < TOTAL_DAYS; i++) { const oldKey = addDays(previousStart, i); if (oldKey && h.cells[i] > 0) delete h.checkIns[oldKey]; }
    }
    h.startDate = next;
    if (next) h.cells.forEach((status, i) => { if (status > 0) h.checkIns[addDays(next, i)] = status; });
    saveState(); renderAll();
  });
  $('finalGoalInput').addEventListener('input', event => { const h = activeHabit(); if (h) { h.finalGoal = event.target.value; saveState(); } });
  $('duplicateHabitButton').addEventListener('click', duplicateActiveHabit); $('deleteHabitButton').addEventListener('click', deleteActiveHabit);
  $('undoButton').addEventListener('click', undoLastChange); $('clearChillaButton').addEventListener('click', clearSelectedChilla);
  $('chillaScoreInput').addEventListener('input', event => { const h = activeHabit(); if (!h) return; const value = event.target.value === '' ? '' : String(Math.max(0, Math.min(100, Number(event.target.value) || 0))); event.target.value = value; h.scores[selectedChilla] = value; saveState(); });
  [['smallDefinition','small'],['specialDefinition','special'],['urgentDefinition','urgent']].forEach(([id,key]) => $(id).addEventListener('input', event => { const h = activeHabit(); if (h) { h.texts[selectedChilla][key] = event.target.value; saveState(); } }));
  document.querySelectorAll('#dailyActions [data-status]').forEach(button => button.addEventListener('click', () => { const h = activeHabit(); const index = currentIndex(h); if (index !== null) recordStatus(h, index, Number(button.dataset.status)); }));
  $('clearTodayButton').addEventListener('click', () => { const h = activeHabit(); const index = currentIndex(h); if (index !== null) recordStatus(h, index, 0); });
  $('recordFailureButton').addEventListener('click', registerFailure);
  document.querySelectorAll('[data-modal-status]').forEach(button => button.addEventListener('click', () => { const h = activeHabit(); if (h && modalDayIndex !== null) recordStatus(h, modalDayIndex, Number(button.dataset.modalStatus)); closeStatusModal(); }));
  $('closeStatusModal').addEventListener('click', closeStatusModal); $('statusModal').addEventListener('click', event => { if (event.target === $('statusModal')) closeStatusModal(); });
  $('saveAnalysisButton').addEventListener('click', () => saveAnalysis(true));
  ['analysisPerformance','analysisSuccess','analysisObstacles','analysisNextStep'].forEach(id => $(id).addEventListener('input', () => saveAnalysis(false)));
  $('exportAnalysisButton').addEventListener('click', exportAnalysisCSV); $('printAnalysisButton').addEventListener('click', () => window.ChellehAndroid ? window.ChellehAndroid.print() : window.print());
  $('timerMinutesInput').addEventListener('input', event => { const value = Number(event.target.value); $('timerMinutesLabel').textContent = `${toFa(value)} دقیقه`; state.settings.timerMinutes = value; saveState(); if (!state.timerSession?.running) resetTimer(); });
  $('settingsTimerInput').addEventListener('input', event => { state.settings.timerMinutes = Number(event.target.value); $('settingsTimerLabel').textContent = `${toFa(state.settings.timerMinutes)} دقیقه`; $('timerMinutesInput').value = event.target.value; $('timerMinutesLabel').textContent = `${toFa(state.settings.timerMinutes)} دقیقه`; if (!state.timerSession?.running) resetTimer(); saveState(); });
  $('timerStartButton').addEventListener('click', startOrPauseTimer); $('timerResetButton').addEventListener('click', resetTimer);
  ['dayEndSelect','reminderEnabled','reminderTime','secondReminderEnabled','secondReminderTime'].forEach(id => $(id).addEventListener('change', updateSettingsFromUI));
  $('enableNotificationsButton').addEventListener('click', requestNotificationPermission);
  $('backupButton').addEventListener('click', exportBackup); $('restoreInput').addEventListener('change', event => { if (event.target.files[0]) restoreBackup(event.target.files[0]); event.target.value = ''; });
  $('clearAllButton').addEventListener('click', () => {
    if (!confirm('تمام عادت‌ها، تحلیل‌ها و تاریخچه این دستگاه حذف شوند؟ این کار قابل بازگشت نیست. قبل از ادامه فایل پشتیبان بگیر.')) return;
    localStorage.removeItem(STORAGE_KEY); LEGACY_KEYS.forEach(key => localStorage.removeItem(key)); window.chellehLoadFailed = false; state = defaultState(); selectedChilla = 0; saveState(); renderAll(); setView('home'); showToast('اطلاعات این دستگاه پاک شد.'); refreshReminders();
  });
  $('installButton').addEventListener('click', async () => { if (!deferredInstallPrompt) return; deferredInstallPrompt.prompt(); await deferredInstallPrompt.userChoice; deferredInstallPrompt = null; $('installButton').hidden = true; });
}
function renderAll() { renderHeader(); renderEmptyStates(); renderHome(); renderHabits(); renderAnalysis(); renderHistory(); renderSettings(); renderTimer(); }
function setupPWA() {
  if (window.ChellehAndroid || window.Capacitor?.isNativePlatform?.()) return;
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Service worker registration failed:', error)));
  }
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); deferredInstallPrompt = event; $('installButton').hidden = false; });
  if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) $('installButton').hidden = true;
}
function boot() {
  loadState(); selectCurrentChilla(activeHabit()); bindEvents(); renderAll(); startAppTimer(); setupPWA();
  if (notificationPlugin()) refreshNativeReminders(false);
  else { updateNotificationStatus(); setInterval(checkWebReminder, 15000); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { renderHeader(); renderHome(); timerTick(); refreshReminders(); } });
  window.addEventListener('focus', () => { renderHeader(); renderHome(); timerTick(); refreshReminders(); });
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', event => { if (event.data?.type === 'OPEN_HOME') setView('home'); });
}

boot();
