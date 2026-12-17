(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const DAY_PER_CHILLA = 40;
  const DAY_PER_REVIEW = 10;
  const DEFAULT_CHILLA_COUNT = 10;
  const wheelStep = 42;
  let wheelSyncing = false;
  let wheelScrollTimer = null;
  let celebrationTimer = null;

  const original = {
    normalizeHabit, normalizeState, createHabit, emptyAnalysis,
    renderHome, renderHabits, renderChillaTabs, renderGrid, renderAnalysis,
    renderAnalysisDetails, renderAll, renderEmptyStates, setView,
    recordStatus, registerFailure, undoLastChange, clearSelectedChilla,
    analysisMetrics, analysisDue, getStreak, saveAnalysis, exportAnalysisCSV,
    renderHistory, renderTimer, finishTimer, showToast, celebrate
  };

  function analysisRecord() {
    return {
      performance: '', success: '', obstacles: '', nextStep: '',
      freeNote: '', completedAt: null, timerSeconds: 0
    };
  }

  emptyAnalysis = function () {
    return {
      periods: Array.from({ length: 4 }, analysisRecord),
      full: analysisRecord()
    };
  };

  function cleanStatus(value, allowFailure = false) {
    const number = typeof value === 'object' && value ? Number(value.s) : Number(value);
    return Number.isFinite(number) && number >= 0 && number <= (allowFailure ? 4 : 3) ? number : 0;
  }

  normalizeHabit = function (input) {
    const raw = input && typeof input === 'object' ? input : {};
    const habit = original.normalizeHabit(raw);
    const rawCells = Array.isArray(raw.cells) ? raw.cells : habit.cells;
    const rawTexts = Array.isArray(raw.texts) ? raw.texts : habit.texts;
    const rawScores = Array.isArray(raw.scores) ? raw.scores : habit.scores;
    const rawAnalyses = Array.isArray(raw.analyses) ? raw.analyses : habit.analyses;
    const count = Math.max(
      DEFAULT_CHILLA_COUNT,
      Number(raw.chillaCount) || 0,
      Math.ceil(rawCells.length / DAY_PER_CHILLA),
      rawTexts.length,
      rawScores.length,
      rawAnalyses.length
    );

    habit.chillaCount = count;
    habit.cells = Array.from({ length: count * DAY_PER_CHILLA }, (_, i) => cleanStatus(rawCells[i]));
    habit.texts = Array.from({ length: count }, (_, i) => {
      const item = rawTexts[i] || {};
      return {
        small: String(item.small || ''),
        special: String(item.special || ''),
        urgent: String(item.urgent || '')
      };
    });
    habit.scores = Array.from({ length: count }, (_, i) => String(rawScores[i] ?? ''));
    habit.analyses = Array.from({ length: count }, (_, i) => {
      const source = rawAnalyses[i] || {};
      const base = emptyAnalysis();
      base.periods = Array.from({ length: 4 }, (_, p) => ({
        ...analysisRecord(),
        ...(source.periods?.[p] || {})
      }));
      base.full = { ...analysisRecord(), ...(source.full || {}) };
      return base;
    });

    if (habit.startDate) habit.cells.forEach((status, i) => { if (status) habit.checkIns[addDays(habit.startDate,i)] = status; });
    habit.checkInMeta = raw.checkInMeta && typeof raw.checkInMeta === 'object'
      ? { ...raw.checkInMeta }
      : {};

    Object.entries(habit.checkIns || {}).forEach(([day, status]) => {
      if (status && (!habit.checkInMeta[day] || typeof habit.checkInMeta[day].onTime !== 'boolean')) {
        habit.checkInMeta[day] = {
          ...(habit.checkInMeta[day] || {}),
          recordedAt: habit.checkInMeta[day]?.recordedAt || `${day}T12:00:00.000Z`,
          onTime: true,
          legacy: true
        };
      }
    });

    const rawUndo = Array.isArray(raw.undoHistory) ? raw.undoHistory : (Array.isArray(habit.undoHistory) ? habit.undoHistory : []);
    habit.undoHistory = rawUndo
      .map(item => ({ index: Number(item.index), previous: Number(item.previous || 0), previousMeta: item.previousMeta || null }))
      .filter(item => Number.isInteger(item.index) && item.index >= 0 && item.index < count * DAY_PER_CHILLA);

    const rawAttempts = Array.isArray(raw.attempts) ? raw.attempts : [];
    habit.attempts = habit.attempts.map((attempt, i) => {
      const source = rawAttempts[i] || attempt;
      const sourceCells = Array.isArray(source.cells) ? source.cells : (attempt.cells || []);
      return {
        ...attempt,
        ...source,
        cells: sourceCells.map(value => cleanStatus(value, true))
      };
    });

    return habit;
  };

  normalizeState = function (raw) {
    const result = original.normalizeState(raw);
    result.habits = result.habits.map(habit => normalizeHabit(habit));
    result.schemaVersion = 3;
    return result;
  };

  createHabit = function (name, start) {
    const habit = original.createHabit(name, start);
    habit.chillaCount = DEFAULT_CHILLA_COUNT;
    habit.cells = Array(DEFAULT_CHILLA_COUNT * DAY_PER_CHILLA).fill(0);
    habit.texts = Array.from({ length: DEFAULT_CHILLA_COUNT }, () => ({ small: '', special: '', urgent: '' }));
    habit.scores = Array(DEFAULT_CHILLA_COUNT).fill('');
    habit.analyses = Array.from({ length: DEFAULT_CHILLA_COUNT }, emptyAnalysis);
    habit.checkInMeta = {};
    return habit;
  };

  function ensureHabitShape(habit) {
    if (!habit) return;
    const count = Math.max(
      DEFAULT_CHILLA_COUNT,
      Number(habit.chillaCount) || 0,
      Math.ceil((habit.cells || []).length / DAY_PER_CHILLA),
      (habit.texts || []).length,
      (habit.scores || []).length,
      (habit.analyses || []).length
    );
    habit.chillaCount = count;
    habit.cells = Array.from({ length: count * DAY_PER_CHILLA }, (_, i) => cleanStatus(habit.cells?.[i]));
    habit.texts = Array.from({ length: count }, (_, i) => ({
      small: String(habit.texts?.[i]?.small || ''),
      special: String(habit.texts?.[i]?.special || ''),
      urgent: String(habit.texts?.[i]?.urgent || '')
    }));
    habit.scores = Array.from({ length: count }, (_, i) => String(habit.scores?.[i] ?? ''));
    habit.analyses = Array.from({ length: count }, (_, i) => {
      const source = habit.analyses?.[i] || {};
      const base = emptyAnalysis();
      base.periods = Array.from({ length: 4 }, (_, p) => ({ ...analysisRecord(), ...(source.periods?.[p] || {}) }));
      base.full = { ...analysisRecord(), ...(source.full || {}) };
      return base;
    });
    habit.checkIns ||= {};
    habit.checkInMeta ||= {};
    Object.entries(habit.checkIns).forEach(([day, status]) => {
      if (status && (!habit.checkInMeta[day] || typeof habit.checkInMeta[day].onTime !== 'boolean')) {
        habit.checkInMeta[day] = { ...(habit.checkInMeta[day] || {}), recordedAt: habit.checkInMeta[day]?.recordedAt || `${day}T12:00:00.000Z`, onTime: true, legacy: true };
      }
    });
  }

  state.habits = state.habits.map(habit => normalizeHabit(habit));
  state.schemaVersion = 3;
  if (!window.chellehLoadFailed) saveState();
  exportBackup = function () {
    const payload = { app: 'chelleh', schemaVersion: 3, exportedAt: new Date().toISOString(), data: state };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), `chelleh-backup-${dateKey()}.json`);
    showToast('فایل پشتیبان آماده شد.', 'success');
  };

  function chillaCount(habit) {
    ensureHabitShape(habit);
    return habit?.chillaCount || DEFAULT_CHILLA_COUNT;
  }

  selectCurrentChilla = function (habit) {
    const index = currentIndex(habit);
    selectedChilla = index !== null && index >= 0
      ? Math.min(chillaCount(habit) - 1, Math.floor(index / DAY_PER_CHILLA))
      : 0;
  };

  getStreak = function (habit, successfulOnly = false) {
    if (!habit) return 0;
    ensureHabitShape(habit);
    habit.checkIns ||= {};
    let cursor = currentDayKey();
    if (!habit.checkIns[cursor] || (!successfulOnly && habit.checkInMeta?.[cursor]?.onTime !== true)) cursor = addDays(cursor, -1);
    let streak = 0;
    for (let guard = 0; guard < 5000 && cursor; guard++) {
      const status = Number(habit.checkIns[cursor] || 0);
      if (!status || (successfulOnly ? status === 4 : habit.checkInMeta?.[cursor]?.onTime !== true)) break;
      streak++;
      cursor = addDays(cursor, -1);
    }
    return streak;
  };

  analysisMetrics = function (habit, chilla, period) {
    ensureHabitShape(habit);
    const full = period === 'full';
    const start = chilla * DAY_PER_CHILLA + (full ? 0 : Number(period) * DAY_PER_REVIEW);
    const end = full ? start + DAY_PER_CHILLA : start + DAY_PER_REVIEW;
    const index = currentIndex(habit);
    const daysCalculated = index === null ? 0 : Math.max(0, Math.min(end - start, index - start + (full ? 0 : 1)));
    const counts = countStatuses(habit.cells, start, Math.min(end, (index ?? -1)+1));
    const early = countStatuses(habit.cells, chilla * DAY_PER_CHILLA, Math.min(chilla * DAY_PER_CHILLA + DAY_PER_REVIEW, (index ?? -1)+1));
    const failureCount = (habit.attempts || []).filter(attempt => {
      const failureIndex = Number(attempt.failureIndex || 0);
      if (Math.floor(failureIndex / DAY_PER_CHILLA) !== chilla) return false;
      return full || Math.floor((failureIndex % DAY_PER_CHILLA) / DAY_PER_REVIEW) === Number(period);
    }).length;
    const earlyRelevant = full || Number(period) === 0;
    const chillaCounts = countStatuses(habit.cells, chilla * DAY_PER_CHILLA, Math.min((chilla + 1) * DAY_PER_CHILLA, (index ?? -1)+1));
    return {
      start, end, daysCalculated, ...counts, failureCount,
      specialEarly: earlyRelevant && early.special > Math.round(MAX_SPECIAL / 4),
      urgentEarly: earlyRelevant && early.urgent > Math.round(MAX_URGENT / 4),
      specialOver: chillaCounts.special > MAX_SPECIAL,
      urgentOver: chillaCounts.urgent > MAX_URGENT,
      earlySpecialCount: early.special,
      earlyUrgentCount: early.urgent,
      specialCap: MAX_SPECIAL,
      urgentCap: MAX_URGENT,
      earlyRelevant
    };
  };

  function getLatestDueAnalyses(habit) {
    if (!habit) return [];
    ensureHabitShape(habit);
    const index = currentIndex(habit);
    if (index === null || index < 0) return [];

    let latestTenDay = null;
    let latestFull = null;

    for (let chilla = 0; chilla < chillaCount(habit); chilla++) {
      for (let period = 0; period < 4; period++) {
        const endExclusive = chilla * DAY_PER_CHILLA + (period + 1) * DAY_PER_REVIEW;
        if (index >= endExclusive - 1) {
          latestTenDay = {
            chilla,
            period,
            full: false,
            dueIndex: endExclusive,
            completedAt: getAnalysisFor(habit, chilla, period)?.completedAt || null
          };
        }
      }

      const fullEndExclusive = (chilla + 1) * DAY_PER_CHILLA;
      if (index >= fullEndExclusive) {
        latestFull = {
          chilla,
          period: 'full',
          full: true,
          dueIndex: fullEndExclusive,
          completedAt: getAnalysisFor(habit, chilla, 'full')?.completedAt || null
        };
      }
    }

    return [latestTenDay, latestFull]
      .filter(item => item && !item.completedAt)
      .sort((a, b) => a.dueIndex - b.dueIndex || Number(a.full) - Number(b.full))
      .map(({ completedAt, ...item }) => item);
  }

  window.chellehAnalysisDueItems = getLatestDueAnalyses;

  analysisDue = function (habit) {
    const items = getLatestDueAnalyses(habit);
    return items.length ? items[items.length - 1] : null;
  };

  showToast = function (message, type = 'normal') {
    const region = byId('toastRegion');
    if (!region) return;
    const node = document.createElement('button');
    node.type = 'button';
    node.className = `toast ${type}`;
    node.textContent = message;
    node.setAttribute('aria-label', 'بستن پیام');
    node.addEventListener('click', () => node.remove());
    region.appendChild(node);
    window.setTimeout(() => node.remove(), type === 'error' ? 3200 : 1700);
  };

  celebrate = function (title, text) {
    const box = byId('celebration');
    if (!box) return;
    byId('celebrationTitle').textContent = title;
    byId('celebrationText').textContent = text;
    box.classList.add('show');
    box.style.pointerEvents = 'auto';
    box.onclick = () => box.classList.remove('show');
    window.clearTimeout(celebrationTimer);
    celebrationTimer = window.setTimeout(() => box.classList.remove('show'), 950);
  };

  function addChilla() {
    const habit = activeHabit();
    if (!habit) return;
    ensureHabitShape(habit);
    habit.chillaCount += 1;
    habit.cells.push(...Array(DAY_PER_CHILLA).fill(0));
    habit.texts.push({ small: '', special: '', urgent: '' });
    habit.scores.push('');
    habit.analyses.push(emptyAnalysis());
    selectedChilla = habit.chillaCount - 1;
    saveState();
    renderAll();
    showToast(`چله ${toFa(habit.chillaCount)} اضافه شد.`, 'success');
  }

  function addHomeCheckinPrompt() {
    const home = byId('homeContent');
    if (!home) return;
    let prompt = byId('homeCheckinPrompt');
    if (!prompt) {
      prompt = document.createElement('div');
      prompt.id = 'homeCheckinPrompt';
      prompt.className = 'home-checkin-prompt';
      prompt.innerHTML = `
        <div class="home-checkin-copy">
          <strong>ثبت امروز</strong>
          <span>هنوز وضعیت امروز را در جدول ثبت نکرده‌ای.</span>
        </div>
        <div class="home-checkin-actions">
          <button type="button" class="button primary small-button" id="homeCheckinOpen">ثبت امروز</button>
          <button type="button" class="icon-button home-checkin-dismiss" id="homeCheckinDismiss" aria-label="بستن یادآوری">×</button>
        </div>`;
      const toolbar = byId('homeQuickbar');
      (toolbar || home).insertAdjacentElement('afterend', prompt);
      byId('homeCheckinOpen').addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        const habit = activeHabit();
        const index = currentIndex(habit);
        if (habit && index !== null && index >= 0 && index < habit.cells.length) {
          selectedChilla = Math.floor(index / DAY_PER_CHILLA);
          renderHabits();
          openStatusModal(index);
        }
      });
      byId('homeCheckinDismiss').addEventListener('click', () => {
        prompt.hidden = true;
        prompt.dataset.dismissedKey = `${activeHabit()?.id || ''}:${currentDayKey()}`;
      });
    }
    return prompt;
  }

  function setupCombinedHome() {
    const home = byId('view-home');
    const habitsView = byId('view-habits');
    const homeContent = byId('homeContent');
    const habitsContent = byId('habitsContent');
    if (!home || !habitsView || !homeContent || !habitsContent) return;

    const navHabits = document.querySelector('.nav-item[data-view="habits"]');
    if (navHabits) navHabits.remove();

    const failureButton = byId('recordFailureButton');
    const oldDaily = homeContent.querySelector('.daily-card');
    if (failureButton) failureButton.remove();
    if (oldDaily) oldDaily.remove();
    const oldMetrics = homeContent.querySelector('.grid-two');
    if (oldMetrics) oldMetrics.remove();
    const cycleStrip = byId('homeCycleStrip');
    if (cycleStrip) cycleStrip.closest('.card')?.remove();

    const heading = home.querySelector('.page-heading');
    if (heading) {
      const eyebrow = heading.querySelector('.eyebrow');
      if (eyebrow) eyebrow.remove();
      const title = heading.querySelector('h1');
      if (title) title.textContent = 'عادت‌های من';
      const sub = byId('homeDateLine');
      if (sub) sub.textContent = '';
    }
    const emptyHeading = byId('homeEmpty')?.querySelector('h2');
    const emptyText = byId('homeEmpty')?.querySelector('p');
    if (emptyHeading) emptyHeading.textContent = 'هنوز عادتی اضافه نکرده‌ای';
    if (emptyText) emptyText.textContent = 'برای شروع، اولین عادتت را بساز.';

    const mark = document.querySelector('.brand-mark');
    if (mark) {
      mark.innerHTML = '<img src="./icon-192.png" alt="">';
      mark.setAttribute('aria-hidden', 'true');
    }
    const subtitle = document.querySelector('.brand-subtitle');
    if (subtitle) subtitle.textContent = 'ثبت و تحلیل عادت‌ها';

    const addButton = byId('addHabitButton');
    const select = byId('habitSelect');
    const selectField = select?.closest('.field');
    const quickbar = document.createElement('section');
    quickbar.id = 'homeQuickbar';
    quickbar.className = 'home-quickbar card';
    const selectLabel = document.createElement('label');
    selectLabel.className = 'field home-habit-picker';
    const selectTitle = document.createElement('span');
    selectTitle.textContent = 'انتخاب عادت';
    selectLabel.append(selectTitle);
    if (select) selectLabel.append(select);
    const loggingStreak = document.createElement('div');
    loggingStreak.className = 'home-streak logging-streak';
    loggingStreak.innerHTML = '<span class="home-streak-icon" aria-hidden="true">🔥</span><strong id="loggingStreak">۰</strong><small>روز تداوم ثبت</small>';
    const successStreak = document.createElement('div');
    successStreak.className = 'home-streak success-streak';
    successStreak.innerHTML = '<span class="home-streak-icon" aria-hidden="true">🌿</span><strong id="successStreak">۰</strong><small>روز تداوم موفقیت</small>';
    quickbar.append(selectLabel, loggingStreak, successStreak);
    if (failureButton) {
      failureButton.textContent = 'ثبت شکست';
      failureButton.title = 'اگر امروز هیچ لقمه‌ای انجام نشده، شکست را دستی ثبت کن.';
      failureButton.classList.add('home-failure-button');
      quickbar.append(failureButton);
    }
    if (addButton) {
      addButton.textContent = '＋ عادت جدید';
      addButton.classList.add('home-add-habit');
      quickbar.append(addButton);
    }
    homeContent.prepend(quickbar);

    if (selectField) selectField.remove();
    homeContent.append(habitsContent);
    const metaCard = habitsContent.querySelector(':scope > .card');
    if (metaCard) {
      const fieldGrid = metaCard.querySelector('.field-grid');
      const inlineActions = metaCard.querySelector('.inline-actions');
      const details = document.createElement('details');
      details.className = 'habit-settings';
      const summary = document.createElement('summary');
      summary.textContent = 'تنظیمات و مشخصات عادت';
      details.append(summary);
      if (fieldGrid) details.append(fieldGrid);
      if (inlineActions) details.append(inlineActions);
      metaCard.innerHTML = '';
      metaCard.append(details);
    }

    const habitsEmpty = byId('habitsEmpty');
    if (habitsEmpty) habitsEmpty.remove();
    habitsView.remove();

    const analysisHabitSelect = byId('analysisHabitSelect');
    if (analysisHabitSelect?.closest('.field')) analysisHabitSelect.closest('.field').hidden = false;

    const tableTitle = document.querySelector('#view-analysis .table-card h2');
    if (tableTitle) tableTitle.textContent = 'جدول تحلیل این عادت';
    const tableNote = document.querySelector('#view-analysis .table-note');
    if (tableNote) tableNote.textContent = 'سقف هر چله: ۷ لقمه ویژه و ۱ لقمه اضطراری. زودهنگام یعنی مصرف در ۱۰ روز اول بیشتر از یک‌چهارم سقفِ گرد‌شده باشد (ویژه: بیش از ۲، اضطراری: بیش از ۰).';

    const tableCard = document.querySelector('#view-analysis .table-card');
    if (tableCard && !byId('analysisChillaScoreSummary')) {
      const summary = document.createElement('div');
      summary.id = 'analysisChillaScoreSummary';
      summary.className = 'chilla-score-summary';
      summary.hidden = true;
      tableCard.append(summary);
    }

    const writingCard = byId('writingAnalysisTitle')?.closest('.card');
    const timerPanel = byId('timerDisplay')?.closest('.timer-panel');
    if (writingCard && timerPanel && !byId('analysisChillaScoreField')) {
      const scoreField = document.createElement('label');
      scoreField.id = 'analysisChillaScoreField';
      scoreField.className = 'field analysis-chilla-score-field';
      scoreField.hidden = true;
      scoreField.innerHTML = '<span>امتیاز این چله از ۱۰۰</span><input id="analysisChillaScoreInput" type="number" inputmode="numeric" min="0" max="100" step="1" placeholder="ثبت امتیاز چله">';
      timerPanel.insertAdjacentElement('beforebegin', scoreField);
    }

    const fullOption = byId('analysisPeriodSelect')?.querySelector('option[value="full"]');
    if (fullOption) fullOption.textContent = 'تحلیل جامع چله (۴۰ روز)';

    const timerInput = byId('timerMinutesInput');
    if (timerInput) {
      timerInput.style.display = 'none';
      const wheel = document.createElement('div');
      wheel.id = 'timerWheel';
      wheel.className = 'minute-wheel';
      wheel.setAttribute('role', 'listbox');
      wheel.setAttribute('aria-label', 'انتخاب مدت تحلیل به دقیقه');
      const list = document.createElement('div');
      list.className = 'minute-wheel-list';
      for (let minute = 1; minute <= 60; minute++) {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'minute-option';
        option.dataset.minute = String(minute);
        option.textContent = toFa(minute);
        option.setAttribute('role', 'option');
        option.addEventListener('click', () => setTimerMinutes(minute, true));
        list.append(option);
      }
      wheel.append(list);
      timerInput.insertAdjacentElement('beforebegin', wheel);
      wheel.addEventListener('scroll', onWheelScroll, { passive: true });
      wheel.addEventListener('keydown', onWheelKeydown);
    }

    const promptFields = document.querySelectorAll('#view-analysis .analysis-prompts .field');
    if (promptFields.length) {
      const extra = document.createElement('label');
      extra.className = 'field analysis-free-note';
      extra.innerHTML = '<span>یادداشت آزاد (اختیاری)</span><textarea id="analysisFreeNote" rows="3" placeholder="هر نکته دیگری که می‌خواهی برای این بازه نگه داری..."></textarea>';
      promptFields[promptFields.length - 1].insertAdjacentElement('afterend', extra);
    }

    const dateLine = byId('homeDateLine');
    if (dateLine) dateLine.textContent = '';
    const prompt = addHomeCheckinPrompt();
    if (prompt) prompt.hidden = true;
  }

  function setTimerMinutes(value, fromWheel = false) {
    const minute = Math.max(1, Math.min(60, Math.round(Number(value) || 4)));
    state.settings.timerMinutes = minute;
    const hiddenInput = byId('timerMinutesInput');
    if (hiddenInput) hiddenInput.value = String(minute);
    byId('timerMinutesLabel').textContent = `${toFa(minute)} دقیقه`;
    saveState();
    if (!state.timerSession?.running) resetTimer();
    if (!fromWheel) syncWheel(minute);
  }

  function syncWheel(value = state.settings.timerMinutes) {
    const wheel = byId('timerWheel');
    if (!wheel || !wheel.getClientRects().length) return;
    wheelSyncing = true;
    const minute = Math.max(1, Math.min(60, Number(value) || 4));
    wheel.scrollTop = (minute - 1) * wheelStep;
    wheel.querySelectorAll('.minute-option').forEach(option => {
      const selected = Number(option.dataset.minute) === minute;
      option.classList.toggle('selected', selected);
      option.setAttribute('aria-selected', String(selected));
    });
    window.requestAnimationFrame(() => { wheelSyncing = false; });
  }

  function onWheelScroll() {
    if (wheelSyncing || byId('timerMinutesInput')?.disabled) return;
    window.clearTimeout(wheelScrollTimer);
    wheelScrollTimer = window.setTimeout(() => {
      const wheel = byId('timerWheel');
      if (!wheel) return;
      const minute = Math.max(1, Math.min(60, Math.round(wheel.scrollTop / wheelStep) + 1));
      setTimerMinutes(minute, true);
      syncWheel(minute);
    }, 90);
  }

  function onWheelKeydown(event) {
    const wheel = byId('timerWheel');
    if (!wheel || byId('timerMinutesInput')?.disabled) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const delta = event.key === 'ArrowUp' ? -1 : 1;
      const current = Math.round(wheel.scrollTop / wheelStep) + 1;
      const next = Math.max(1, Math.min(60, current + delta));
      setTimerMinutes(next, true);
      syncWheel(next);
    }
  }

  function renderChillaTabsDynamic(habit, index) {
    const host = byId('chillaTabs');
    host.innerHTML = '';
    for (let chilla = 0; chilla < chillaCount(habit); chilla++) {
      const button = document.createElement('button');
      const complete = index !== null && index >= (chilla + 1) * DAY_PER_CHILLA;
      const current = index !== null && index >= chilla * DAY_PER_CHILLA && index < (chilla + 1) * DAY_PER_CHILLA;
      button.className = `chilla-tab${selectedChilla === chilla ? ' active' : ''}${current ? ' current' : ''}`;
      button.type = 'button';
      button.textContent = `${complete ? '✓ ' : ''}چله ${toFa(chilla + 1)}`;
      button.addEventListener('click', () => {
        selectedChilla = chilla;
        renderHabits();
      });
      host.append(button);
    }
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'chilla-tab add-chilla-tab';
    add.textContent = index !== null && index >= habit.cells.length ? '＋ افزودن چله برای ادامه' : '＋ افزودن چله';
    add.addEventListener('click', addChilla);
    host.append(add);
  }

  function formatJalaliShortDate(key) {
    const date = dateFromKey(key);
    if (!date) return '—';
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-arabext', {
        day: 'numeric',
        month: 'numeric'
      }).format(date);
    } catch (_) {
      return jalaliFormat(key);
    }
  }

  function renderReviewGrid(habit, index) {
    const host = byId('habitGrid');
    host.innerHTML = '';
    const labels = { 0: '', 1: '✓', 2: '−', 3: '!' };

    for (let offset = 0; offset < DAY_PER_CHILLA; offset++) {
      if (offset > 0 && offset % DAY_PER_REVIEW === 0) {
        const separator = document.createElement('div');
        separator.className = 'review-separator';
        separator.setAttribute('aria-hidden', 'true');
        host.append(separator);
      }

      const i = selectedChilla * DAY_PER_CHILLA + offset;
      const status = Number(habit.cells[i] || 0);
      const dayDate = habit.startDate ? addDays(habit.startDate, i) : null;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `day-cell ${status === 1 ? 'small' : status === 2 ? 'special' : status === 3 ? 'urgent' : ''}${index === i ? ' today' : ''}`;
      button.disabled = !dayDate || (index !== null && i > index);
      button.setAttribute('aria-label', `روز ${toFa(i + 1)}، ${dayDate ? formatJalaliShortDate(dayDate) : 'تاریخ نامشخص'}، ${status === 0 ? 'ثبت نشده' : status === 1 ? 'لقمه کوچک' : status === 2 ? 'لقمه ویژه' : status === 3 ? 'لقمه اضطراری' : 'شکست'}`);
      button.innerHTML = `<strong>${toFa(i + 1)}</strong><small>${dayDate ? formatJalaliShortDate(dayDate) : '—'}</small>${labels[status] ? `<span>${labels[status]}</span>` : status === 4 ? '<span>×</span>' : ''}`;
      button.addEventListener('click', () => openStatusModal(i));
      host.append(button);
    }
  }

  function renderHabitEditor() {
    const habit = activeHabit();
    if (!habit) return;
    ensureHabitShape(habit);
    renderHabitSelects();
    byId('habitSelect').value = habit.id;
    byId('habitNameInput').value = habit.name;
    byId('startDateInput').value = habit.startDate || '';
    byId('finalGoalInput').value = habit.finalGoal || '';
    const index = currentIndex(habit);
    byId('gridTitle').textContent = `جدول چله ${toFa(selectedChilla + 1)} · ${habit.name}`;
    byId('gridPosition').textContent = `چله ${toFa(selectedChilla + 1)} از ${toFa(chillaCount(habit))}`;
    renderChillaTabsDynamic(habit, index);
    renderReviewGrid(habit, index);
    renderDefinitions(habit);
    const chillaEnd = (selectedChilla + 1) * DAY_PER_CHILLA;
    const completed = index !== null && index >= chillaEnd;
    const score = byId('chillaScoreInput');
    const scoreField = score.closest('.score-field');
    scoreField.hidden = true;
    score.value = habit.scores[selectedChilla] ?? '';
    score.disabled = true;
    let summary = byId('homeChillaScore');
    if (!summary) { summary = document.createElement('div'); summary.id = 'homeChillaScore'; summary.className = 'chilla-score-summary'; byId('habitGrid').insertAdjacentElement('afterend', summary); }
    summary.hidden = !completed || score.value === '';
    summary.textContent = 'امتیاز چله: ' + toFa(score.value) + ' از ۱۰۰';
  }

  renderChillaTabs = renderChillaTabsDynamic;
  renderGrid = renderReviewGrid;
  renderHabits = renderHabitEditor;

  function renderHomeNew() {
    renderHeader();
    byId('homeDateLine').textContent = '';
    renderEmptyStates();
    const habit = activeHabit();
    if (!habit) return;
    ensureHabitShape(habit);
    renderHabitEditor();

    const index = currentIndex(habit);
    const todayAvailable = index !== null && index >= 0 && index < habit.cells.length;
    const todayRecorded = todayAvailable && Number(habit.cells[index] || 0) > 0;
    const prompt = addHomeCheckinPrompt();
    if (prompt) {
      const dismissed = prompt.dataset.dismissedKey === `${habit.id}:${currentDayKey()}`;
      prompt.hidden = !todayAvailable || todayRecorded || dismissed;
    }

    const loggingStreak = byId('loggingStreak');
    const successStreak = byId('successStreak');
    if (loggingStreak) loggingStreak.textContent = toFa(getStreak(habit, false));
    if (successStreak) successStreak.textContent = toFa(getStreak(habit, true));
    const failureButton = byId('recordFailureButton');
    if (failureButton) failureButton.disabled = !todayAvailable || todayRecorded;

    const dueItems = getLatestDueAnalyses(habit);
    const reminder = byId('analysisReminder');
    reminder.hidden = dueItems.length === 0;
    reminder.classList.add('analysis-reminders');
    const orderedDueItems = [
      ...dueItems.filter(item => !item.full),
      ...dueItems.filter(item => item.full)
    ];
    reminder.innerHTML = orderedDueItems.map(item => {
      const description = item.full
        ? `تحلیل جامع چله ${toFa(item.chilla + 1)} رو انجام بده و ثبت کن.`
        : `تحلیل ۱۰ روزه ${['اول', 'دوم', 'سوم', 'چهارم'][item.period]} چله ${toFa(item.chilla + 1)} رو انجام بده و ثبت کن.`;
      const title = item.full ? 'تحلیل جامع ۴۰ روزه' : 'تحلیل ۱۰ روزه';
      const cardClass = item.full ? 'analysis-reminder-full' : 'analysis-reminder-ten';
      return `
        <section class="analysis-reminder-item ${cardClass}" data-chilla="${item.chilla}" data-period="${item.period}">
          <div class="due-icon">✦</div>
          <div class="due-copy">
            <b>وقت تحلیل رسیده · ${title}</b>
            <p>${description}</p>
          </div>
          <button class="button primary small-button" type="button"
            data-action="open-analysis"
            data-chilla="${item.chilla}"
            data-period="${item.period}">شروع تحلیل</button>
        </section>`;
    }).join('');
  }

  renderEmptyStates = function () {
    const hasHabits = state.habits.length > 0;
    byId('homeEmpty').hidden = hasHabits;
    byId('homeContent').hidden = !hasHabits;
    if (byId('habitsContent')) byId('habitsContent').hidden = !hasHabits;
    byId('analysisEmpty').hidden = hasHabits;
    byId('analysisContent').hidden = !hasHabits;
    const hasHistory = state.habits.some(h => (h.attempts || []).length);
    byId('historyEmpty').hidden = hasHistory;
    byId('historyContent').hidden = !hasHistory;
  };

  renderHome = renderHomeNew;

  renderAll = function () {
    renderHeader();
    renderEmptyStates();
    renderHomeNew();
    renderAnalysis();
    renderHistory();
    renderSettings();
    renderTimer();
  };

  setView = function (view) {
    if (view === 'habits') view = 'home';
    activeView = view;
    document.querySelectorAll('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    document.querySelectorAll('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
    if (view === 'home') renderHomeNew();
    if (view === 'analysis') { renderAnalysis(); renderTimer(); requestAnimationFrame(() => syncWheel(state.settings.timerMinutes)); }
    if (view === 'history') renderHistory();
    if (view === 'settings') renderSettings();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  function recordStatusNew(habit, index, status) {
    if (!habit || !habit.startDate || index < 0 || index >= habit.cells.length) return false;
    const todayIndex = currentIndex(habit);
    if (todayIndex === null || index > todayIndex) {
      showToast('ثبت روزهای آینده امکان‌پذیر نیست.');
      return false;
    }
    const key = addDays(habit.startDate, index);
    const previous = Number(habit.cells[index] || 0);
    if (previous === status) return true;
    const previousMeta = habit.checkInMeta?.[key] ? clone(habit.checkInMeta[key]) : null;
    habit.undoHistory.push({ index, previous, previousMeta });
    habit.cells[index] = status;
    habit.checkIns ||= {};
    habit.checkInMeta ||= {};
    if (status > 0) {
      habit.checkIns[key] = status;
      const onTime = currentDayKey() === key || previousMeta?.onTime === true;
      habit.checkInMeta[key] = { recordedAt: new Date().toISOString(), onTime, legacy: !!previousMeta?.legacy };
    } else {
      delete habit.checkIns[key];
      delete habit.checkInMeta[key];
    }
    saveState();
    renderAll();
    if (status > 0) celebrate('ثبت شد!', 'وضعیت این روز در جدول ذخیره شد.');
    refreshReminders();
    return true;
  }
  recordStatus = recordStatusNew;

  registerFailure = function () {
    const habit = activeHabit();
    if (!habit) return;
    ensureHabitShape(habit);
    const index = currentIndex(habit);
    const key = currentDayKey();
    if (index === null || index < 0 || index >= habit.cells.length) {
      showToast('برای ادامه، ابتدا چله بعدی را اضافه کن.');
      return;
    }
    if (habit.cells[index] > 0) {
      showToast('امروز برای این عادت لقمه ثبت شده است. ابتدا ثبت امروز را اصلاح یا پاک کن.', 'error');
      return;
    }
    if (!confirm(`شکست امروز ثبت شود؟\n\nتلاش فعلی تا روز ${toFa(index + 1)} در تاریخچه ذخیره می‌شود و تلاش جدید از فردا، روز ۱ و چله ۱ آغاز خواهد شد. این کار قابل بازگشت خودکار نیست؛ فایل پشتیبان هم می‌توانی بگیری.`)) return;

    const archivedCells = habit.cells.slice();
    archivedCells[index] = 4;
    habit.attempts.unshift({
      id: makeId(),
      name: habit.name,
      startDate: habit.startDate,
      failureDate: key,
      failureIndex: index,
      daysElapsed: index + 1,
      cells: archivedCells,
      texts: clone(habit.texts),
      scores: clone(habit.scores),
      analyses: clone(habit.analyses),
      archivedAt: new Date().toISOString()
    });

    if (state.timerSession?.context?.habitId === habit.id) state.timerSession = null;
    habit.checkIns[key] = 4;
    habit.checkInMeta ||= {};
    habit.checkInMeta[key] = { recordedAt: new Date().toISOString(), onTime: true };
    habit.startDate = addDays(key, 1);
    habit.cells = Array(habit.chillaCount * DAY_PER_CHILLA).fill(0);
    habit.scores = Array(habit.chillaCount).fill('');
    habit.analyses = Array.from({ length: habit.chillaCount }, emptyAnalysis);
    habit.undoHistory = [];
    selectedChilla = 0;
    saveState();
    renderAll();
    setView('home');
    celebrate('شروع دوباره 🌱', 'تلاش قبلی محفوظ ماند؛ از روز ۱ و چله ۱ شروع می‌کنی.');
    refreshReminders();
  };

  undoLastChange = function () {
    const habit = activeHabit();
    if (!habit) return;
    const change = habit.undoHistory.pop();
    if (!change) {
      showToast('تغییری برای بازگشت وجود ندارد.');
      return;
    }
    habit.cells[change.index] = Number(change.previous || 0);
    const key = habit.startDate ? addDays(habit.startDate, change.index) : null;
    if (key) {
      if (change.previous > 0) {
        habit.checkIns[key] = change.previous;
        habit.checkInMeta ||= {};
        habit.checkInMeta[key] = change.previousMeta || { recordedAt: `${key}T12:00:00.000Z`, onTime: true, legacy: true };
      } else {
        delete habit.checkIns[key];
        delete habit.checkInMeta?.[key];
      }
    }
    saveState();
    renderAll();
    showToast('آخرین تغییر بازگردانده شد.', 'success');
    refreshReminders();
  };

  clearSelectedChilla = function () {
    const habit = activeHabit();
    if (!habit) return;
    const start = selectedChilla * DAY_PER_CHILLA;
    const end = start + DAY_PER_CHILLA;
    if (!confirm(`وضعیت روزهای ${toFa(start + 1)} تا ${toFa(end)} این چله پاک شود؟ تحلیل و امتیاز همین چله نیز پاک می‌شود.`)) return;
    for (let i = start; i < end; i++) {
      habit.cells[i] = 0;
      const key = habit.startDate ? addDays(habit.startDate, i) : null;
      if (key) {
        delete habit.checkIns[key];
        delete habit.checkInMeta?.[key];
      }
    }
    habit.undoHistory = (habit.undoHistory || []).filter(item => item.index < start || item.index >= end);
    habit.scores[selectedChilla] = '';
    habit.analyses[selectedChilla] = emptyAnalysis();
    saveState();
    renderAll();
    showToast('اطلاعات چله انتخابی پاک شد.');
    refreshReminders();
  };

  const reviewPeriods = ['0','1','2','3','full'];
  let analysisHabitId = null;
  function periodReady(habit, chilla, period) {
    if (!habit || !reviewPeriods.includes(String(period)) || !Number.isInteger(chilla) || chilla < 0 || chilla >= habit.chillaCount) return false;
    const index = currentIndex(habit);
    const threshold = chilla * 40 + (period === 'full' ? 40 : (Number(period)+1)*10-1);
    return index !== null && index >= threshold;
  }
  function periodAvailable(habit, chilla, period) {
    return periodReady(habit,chilla,period) || !!getAnalysisFor(habit,chilla,period)?.completedAt;
  }
  function selectedParams() {
    const habit = activeHabit();
    const chilla = Number(byId('analysisChillaSelect')?.value || 0);
    const period = byId('analysisPeriodSelect')?.value || '';
    return {habit, chilla, period};
  }
  selectedAnalysisParams = selectedParams;

  function updatePeriodOptions(habit,chilla,preferred) {
    const select = byId('analysisPeriodSelect');
    if (!select.querySelector('option[value=""]')) {
      const blank = new Option('هنوز موعد تحلیل نرسیده', '');
      blank.disabled = true; select.prepend(blank);
    }
    const available = reviewPeriods.filter(p => periodAvailable(habit,chilla,p));
    for (const option of select.options) {
      if (!option.value) { option.hidden = available.length > 0; continue; }
      option.disabled = !available.includes(option.value);
      const n = option.value;
      const label = n === 'full' ? 'تحلیل جامع چله (۴۰ روز)' : 'روزهای '+toFa(Number(n)*10+1)+' تا '+toFa((Number(n)+1)*10);
      option.textContent = label + (getAnalysisFor(habit,chilla,n)?.completedAt ? ' ✓' : '');
    }
    select.value = available.includes(preferred) ? preferred : (available.filter(p => !getAnalysisFor(habit,chilla,p)?.completedAt).at(-1) || available.at(-1) || '');
    select.disabled = !available.length;
  }

  renderAnalysis = function () {
    renderEmptyStates();
    const habit = activeHabit();
    if (!habit) return;
    ensureHabitShape(habit);
    const chillaSelect = byId('analysisChillaSelect');
    const changed = analysisHabitId !== habit.id;
    analysisHabitId = habit.id;
    const due = analysisDue(habit);
    const previous = Number(chillaSelect.value || 0);
    const chilla = changed ? (due?.chilla ?? Math.min(habit.chillaCount-1, selectedChilla)) : Math.min(habit.chillaCount-1, previous);
    const preferred = changed ? String(due?.period ?? '') : byId('analysisPeriodSelect').value;
    chillaSelect.replaceChildren();
    for(let i=0;i<habit.chillaCount;i++) chillaSelect.add(new Option('چله '+toFa(i+1),String(i)));
    chillaSelect.value = String(chilla);
    byId('analysisHabitSelect').value = habit.id;
    updatePeriodOptions(habit,chilla,preferred);
    renderAnalysisDetails();
  };

  function renderChillaScoreUI(habit, chilla, full) {
    const field = byId('analysisChillaScoreField');
    const input = byId('analysisChillaScoreInput');
    const summary = byId('analysisChillaScoreSummary');
    if (!habit) {
      if (field) field.hidden = true;
      if (summary) summary.hidden = true;
      return;
    }

    const value = String(habit.scores?.[chilla] ?? '');
    const index = currentIndex(habit);
    const chillaFinished = index !== null && index >= (chilla + 1) * DAY_PER_CHILLA;

    if (field) field.hidden = !full;
    if (input) {
      input.value = value;
      input.disabled = !full || !chillaFinished;
    }
    if (summary) {
      const hasScore = value.trim() !== '' && Number.isFinite(Number(value));
      summary.hidden = !full || !hasScore;
      summary.textContent = hasScore
        ? `امتیاز ثبت‌شده چله ${toFa(chilla + 1)}: ${toFa(Number(value))} از ۱۰۰`
        : '';
    }
  }

  renderAnalysisDetails = function () {
    const { habit, chilla } = selectedParams();
    if (!habit) return;
    ensureHabitShape(habit);
    updatePeriodOptions(habit,chilla,byId('analysisPeriodSelect').value);
    const period = selectedParams().period;
    const ready = !!period;
    byId('writingAnalysisTitle').closest('.card').hidden = !ready;
    document.querySelector('#view-analysis .table-card').hidden = !ready;
    if (!ready) {
      byId('analysisStatus').textContent = 'هنوز موعد تحلیل نرسیده';
      byId('analysisStatus').className = 'status-badge';
      byId('analysisRangeText').textContent = habit.startDate ? 'اولین تحلیل: '+jalaliFormat(addDays(habit.startDate,chilla*40+9)) : 'تاریخ شروع تعیین نشده';
      return;
    }
    const full = period === 'full';
    const metrics = analysisMetrics(habit, chilla, period);
    const saved = getAnalysisFor(habit, chilla, period) || analysisRecord();
    const due = periodReady(habit,chilla,period);
    const editable = due || !!saved.completedAt;
    renderChillaScoreUI(habit, chilla, full);
    byId('writingAnalysisTitle').textContent = full
      ? `تحلیل جامع چله ${toFa(chilla + 1)}`
      : `تحلیل ۱۰ روزه · روزهای ${toFa(metrics.start + 1)} تا ${toFa(metrics.end)}`;
    byId('analysisRangeText').textContent = full
      ? `۴۰ روز چله ${toFa(chilla + 1)}`
      : `روز ${toFa(metrics.start + 1)} تا ${toFa(metrics.end)} · چله ${toFa(chilla + 1)}`;
    byId('analysisStatus').textContent = saved.completedAt ? '✓ تحلیل تکمیل شده' : due ? 'وقت تحلیل رسیده' : 'هنوز موعد تحلیل نرسیده';
    byId('analysisStatus').className = `status-badge ${saved.completedAt ? 'done' : due ? 'due' : ''}`;

    const labels = document.querySelectorAll('#view-analysis .analysis-prompts .field > span');
    const questions = full
      ? [
          '۱. در مجموع این ۴۰ روز چه تغییری در عادت ایجاد شد؟',
          '۲. مهم‌ترین عامل پیشرفت در این چله چه بود؟',
          '۳. چه مانعی بیشترین اثر را روی عملکرد گذاشت؟',
          '۴. در چله بعد چه چیزی را حفظ یا اصلاح می‌کنم؟'
        ]
      : [
          '۱. عملکرد این ۱۰ روز چطور بود؟',
          '۲. چه چیزی به انجام لقمه‌ها کمک کرد؟',
          '۳. چه مانع یا لغزشی وجود داشت؟',
          '۴. در ۱۰ روز بعد چه چیزی را تغییر می‌دهم؟'
        ];
    questions.forEach((question, i) => { if (labels[i]) labels[i].textContent = question; });

    byId('analysisPerformance').value = saved.performance || '';
    byId('analysisSuccess').value = saved.success || '';
    byId('analysisObstacles').value = saved.obstacles || '';
    byId('analysisNextStep').value = saved.nextStep || '';
    if (byId('analysisFreeNote')) byId('analysisFreeNote').value = saved.freeNote || '';
    byId('analysisSavedAt').textContent = saved.completedAt
      ? `تکمیل‌شده در ${jalaliFormat(dateKey(new Date(saved.completedAt)))}`
      : saved.timerSeconds
        ? `زمان تمرکز ثبت‌شده: ${toFa(Math.floor(saved.timerSeconds / 60))} دقیقه`
        : due ? 'پاسخ‌ها اختیاری‌اند؛ هنگام نوشتن خودکار ذخیره می‌شوند.' : 'پس از پایان کامل این بازه، تحلیل فعال می‌شود.';

    ['analysisPerformance', 'analysisSuccess', 'analysisObstacles', 'analysisNextStep', 'analysisFreeNote'].forEach(id => {
      const field = byId(id);
      if (field) field.disabled = !editable;
    });
    const timerStart = byId('timerStartButton');
    const timerReset = byId('timerResetButton');
    const timerRunning = !!state.timerSession?.running;
    if (timerStart) timerStart.disabled = !editable && !timerRunning;
    if (timerReset) timerReset.disabled = !editable && !timerRunning;
    const timerMinutes = byId('timerMinutesInput');
    if (timerMinutes) timerMinutes.disabled = !editable || timerRunning;
    byId('timerWheel')?.querySelectorAll('.minute-option').forEach(option => {
      option.disabled = !editable || timerRunning;
    });

    const tbody = byId('analysisTableBody');
    tbody.innerHTML = '';
    const flag = value => `<span class="flag ${value ? 'yes' : 'no'}">${value ? 'بله' : 'خیر'}</span>`;
    const earlySpecial = metrics.earlyRelevant ? flag(metrics.specialEarly) : '<span class="muted">—</span>';
    const earlyUrgent = metrics.earlyRelevant ? flag(metrics.urgentEarly) : '<span class="muted">—</span>';
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${escapeHTML(habit.name)}</td><td>${toFa(metrics.daysCalculated)}</td><td>${toFa(metrics.small)}</td><td>${toFa(metrics.special)}</td><td>${toFa(metrics.urgent)}</td><td>${toFa(metrics.failureCount)}</td><td>${earlySpecial}</td><td>${earlyUrgent}</td><td>${flag(metrics.specialOver)}</td><td>${flag(metrics.urgentOver)}</td>`;
    Array.from(tr.cells).forEach((cell,i) => { cell.dataset.label = byId('analysisTableBody').closest('table').tHead.rows[0].cells[i].textContent; });
    tbody.append(tr);

    const completeButton = byId('saveAnalysisButton');
    completeButton.disabled = !due && !saved.completedAt;
    completeButton.textContent = saved.completedAt ? 'ذخیره تغییرات' : 'تکمیل تحلیل';
    completeButton.title = due || saved.completedAt ? '' : 'پس از پایان این بازه فعال می‌شود.';
    byId('analysisPeriodSelect').value = period;
  };

  saveAnalysis = function (complete = false) {
    const { habit, chilla, period } = selectedParams();
    if (!habit || !period || !periodAvailable(habit,chilla,period)) return;
    const full = period === 'full';
    const metrics = analysisMetrics(habit, chilla, period);
    const due = periodReady(habit,chilla,period);
    const bucket = habit.analyses[chilla] || (habit.analyses[chilla] = emptyAnalysis());
    const target = full ? bucket.full : bucket.periods[Number(period)];
    if (!due && !target.completedAt) {
      if (complete) showToast('پس از پایان کامل این بازه می‌توانی تحلیل را تکمیل کنی.');
      return;
    }
    target.performance = byId('analysisPerformance').value.trim();
    target.success = byId('analysisSuccess').value.trim();
    target.obstacles = byId('analysisObstacles').value.trim();
    target.nextStep = byId('analysisNextStep').value.trim();
    target.freeNote = byId('analysisFreeNote')?.value.trim() || '';
    if (complete) {
      target.completedAt = target.completedAt || new Date().toISOString();
      target.timerSeconds = Number(target.timerSeconds || 0);
    }
    saveState();
    if (complete) {
      renderAnalysis();
      renderHome();
      celebrate('تحلیل ثبت شد!', 'یادآوری این بازه پاک شد.');
    } else {
      byId('analysisSavedAt').textContent = 'ذخیره شد';
    }
  };

  exportAnalysisCSV = function () {
    const { habit, chilla, period } = selectedParams();
    if (!habit || !period || !periodAvailable(habit,chilla,period)) return;
    const metrics = analysisMetrics(habit, chilla, period);
    const headers = ['نام عادت','روزهای محاسبه','لقمه کوچک','لقمه ویژه','لقمه اضطراری','تعداد شکست','ویژه زودهنگام','اضطراری زودهنگام','ویژه بیش‌ازحد','اضطراری بیش‌ازحد'];
    const row = [habit.name, metrics.daysCalculated, metrics.small, metrics.special, metrics.urgent, metrics.failureCount,
      metrics.earlyRelevant ? (metrics.specialEarly ? 'بله' : 'خیر') : '—',
      metrics.earlyRelevant ? (metrics.urgentEarly ? 'بله' : 'خیر') : '—',
      metrics.specialOver ? 'بله' : 'خیر',
      metrics.urgentOver ? 'بله' : 'خیر'];
    const csv = '\uFEFF' + [headers, row].map(items => items.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `chelleh-analysis-${dateKey()}.csv`);
  };

  renderHistory = function () {
    renderEmptyStates();
    const host = byId('historyContent');
    host.innerHTML = '';
    state.habits.forEach(habit => (habit.attempts || []).forEach(attempt => {
      const counts = countStatuses(attempt.cells || [], 0, Math.min((attempt.cells || []).length, attempt.daysElapsed || (attempt.cells || []).length));
      const card = document.createElement('article');
      card.className = 'history-card';
      card.innerHTML = `<div class="history-top"><div><h3>${escapeHTML(attempt.name || habit.name)}</h3><div class="history-meta">شروع: ${attempt.startDate ? jalaliFormat(attempt.startDate) : '—'}<br>شکست: ${attempt.failureDate ? jalaliFormat(attempt.failureDate) : '—'}</div></div><span class="status-badge">تلاش آرشیوشده</span></div><div class="history-stats"><span>بیشترین پیشرفت: <b>${toFa(attempt.daysElapsed || 0)} روز</b></span><span class="mini-small">کوچک ${toFa(counts.small)}</span><span class="mini-special">ویژه ${toFa(counts.special)}</span><span class="mini-urgent">اضطراری ${toFa(counts.urgent)}</span></div>`;
      host.append(card);
    }));
  };

  function timerTarget(session) {
    const context = session?.context || currentTimerContext();
    const habit = context.habitId ? state.habits.find(item => item.id === context.habitId) : null;
    return habit?.analyses?.[context.chilla]
      ? (context.period === 'full' ? habit.analyses[context.chilla].full : habit.analyses[context.chilla].periods[Number(context.period)])
      : null;
  }

  function addTimerElapsed(session, totalElapsedMs) {
    const previous = Math.max(0, Number(session.recordedElapsedMs || 0));
    const total = Math.max(previous, Math.min(Number(session.durationMs || 0), Number(totalElapsedMs || 0)));
    const deltaSeconds = (total - previous) / 1000;
    const target = timerTarget(session);
    if (target && deltaSeconds > 0) target.timerSeconds = Number(target.timerSeconds || 0) + deltaSeconds;
    session.recordedElapsedMs = total;
    return session;
  }

  startOrPauseTimer = function () {
    const session = state.timerSession;
    const params = selectedParams();
    if (!session?.running && !periodAvailable(params.habit,params.chilla,params.period)) return;
    if (session?.running) {
      const remaining = timerRemainingMs();
      const elapsed = Math.max(0, Number(session.durationMs || 0) - remaining);
      addTimerElapsed(session, elapsed);
      state.timerSession = { ...session, running: false, remainingMs: remaining, endsAt: null };
    } else {
      const context = currentTimerContext();
      const continuing = !!(session && session.remainingMs > 0 && !session.completedAt && JSON.stringify(session.context) === JSON.stringify(context));
      const duration = continuing ? Number(session.remainingMs) : state.settings.timerMinutes * 60000;
      state.timerSession = {
        ...(continuing ? session : {}),
        durationMs: continuing ? Number(session.durationMs || duration) : duration,
        remainingMs: duration,
        endsAt: Date.now() + duration,
        running: true,
        context: continuing ? (session.context || currentTimerContext()) : currentTimerContext(),
        recordedElapsedMs: continuing ? Number(session.recordedElapsedMs || 0) : 0,
        completedAt: null
      };
    }
    saveState();
    renderTimer();
  };

  resetTimer = function () {
    const session = state.timerSession;
    if (session?.running) {
      const elapsed = Math.max(0, Number(session.durationMs || 0) - timerRemainingMs());
      addTimerElapsed(session, elapsed);
    }
    const duration = state.settings.timerMinutes * 60000;
    state.timerSession = { durationMs: duration, remainingMs: duration, endsAt: null, running: false, recordedElapsedMs: 0, context: null };
    saveState();
    renderTimer();
  };

  renderTimer = function () {
    original.renderTimer();
    syncWheel(state.settings.timerMinutes);
    const params = selectedParams();
    const metrics = params.habit && params.period ? analysisMetrics(params.habit, params.chilla, params.period) : null;
    const saved = params.habit && params.period ? (getAnalysisFor(params.habit, params.chilla, params.period) || analysisRecord()) : null;
    const analysisReady = !!params.habit && !!metrics &&
      (metrics.daysCalculated >= metrics.end - metrics.start || !!saved?.completedAt);
    const running = !!state.timerSession?.running;
    const wheel = byId('timerWheel');
    if (wheel) wheel.querySelectorAll('.minute-option').forEach(option => {
      option.disabled = !analysisReady || running;
    });
    const startButton = byId('timerStartButton');
    const resetButton = byId('timerResetButton');
    const minutesInput = byId('timerMinutesInput');
    if (startButton) startButton.disabled = !analysisReady && !running;
    if (resetButton) resetButton.disabled = !analysisReady && !running;
    if (minutesInput) minutesInput.disabled = !analysisReady || running;
    if (state.timerSession && !state.timerSession.running && timerRemainingMs() <= 0) startButton.textContent = 'شروع دوباره';
  };

  finishTimer = function () {
    if (!state.timerSession) return;
    const session = state.timerSession;
    addTimerElapsed(session, Number(session.durationMs || 0));
    state.timerSession = { ...session, running: false, remainingMs: 0, endsAt: null, completedAt: new Date().toISOString() };
    saveState();
    renderTimer();
    const minutes = Math.max(1, Math.round(Number(session.durationMs || 0) / 60000));
    celebrate('جلسه تمرکز تمام شد!', `${toFa(minutes)} دقیقه برای تحلیل وقت گذاشتی.`);
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        const contextAudio = new AudioContextClass();
        const oscillator = contextAudio.createOscillator();
        const gain = contextAudio.createGain();
        oscillator.frequency.value = 660;
        oscillator.connect(gain);
        gain.connect(contextAudio.destination);
        gain.gain.setValueAtTime(.08, contextAudio.currentTime);
        oscillator.start();
        oscillator.stop(contextAudio.currentTime + .22);
      }
    } catch (_) {}
  };

  function addWheelAndPromptStyles() {
    if (byId('chelleh-upgrade-style')) return;
    const style = document.createElement('style');
    style.id = 'chelleh-upgrade-style';
    style.textContent = `
      .brand-mark{overflow:hidden;padding:0;background:#e6f8f5;border:1px solid #cde9e4}
      .brand-mark img{width:100%;height:100%;object-fit:cover;display:block}
      #view-home .page-heading{margin-bottom:12px}
      #view-home .page-heading h1{font-size:24px}
      #view-home .page-heading .date-pill{margin-inline-start:auto}
      .home-quickbar{display:grid;grid-template-columns:minmax(0,1fr) minmax(132px,auto) minmax(132px,auto) auto auto;align-items:center;gap:12px;margin-bottom:12px}
      .home-habit-picker{min-width:0}
      .home-habit-picker select{width:100%;border:1px solid #dfe9e5;background:#fbfdfc;border-radius:12px;padding:11px 12px;color:var(--ink);font-size:14px;min-height:44px}
      .home-streak{display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto;align-items:center;column-gap:8px;row-gap:2px;min-width:132px;background:#e9f7f0;border:1px solid #d6eee1;border-radius:14px;padding:9px 12px;white-space:nowrap}
      .home-streak-icon{grid-row:1 / span 2;font-size:23px;line-height:1}
      .home-streak strong{font-size:22px;line-height:1.1;color:#168e63;font-variant-numeric:tabular-nums}
      .home-streak small{font-size:10.5px;line-height:1.35;color:#477064}
      .success-streak{background:#f0f8f3;border-color:#dcece2}
      .home-add-habit,.home-failure-button{min-height:44px;justify-self:stretch}
      .home-checkin-prompt{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 15px;margin:0 0 13px;border:1px solid #e8d9a8;background:#fff9e9;border-radius:16px}
      .home-checkin-prompt[hidden]{display:none}
      .home-checkin-copy{display:grid;gap:3px}
      .home-checkin-copy strong{font-size:13px;color:#81600d}
      .home-checkin-copy span{font-size:11px;color:#87754a}
      .home-checkin-actions{display:flex;align-items:center;gap:7px}
      .home-checkin-dismiss{width:34px;height:34px;min-height:34px;font-size:20px}
      .habit-settings summary{display:flex;align-items:center;gap:12px;cursor:pointer;font-size:13px;font-weight:800;color:var(--teal-dark);list-style:none}
      .habit-settings summary::-webkit-details-marker{display:none}
      .habit-settings summary::after{content:'⌄';display:inline-grid;place-items:center;margin-inline-start:auto;width:24px;height:24px;border-radius:8px;background:#e7f5f1;color:var(--teal-dark);font-size:20px;font-weight:900;line-height:1;transition:transform .18s ease}
      .habit-settings[open] summary{margin-bottom:15px}
      .habit-settings[open] summary::after{transform:rotate(180deg)}
      .habit-grid{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:6px;align-items:stretch}
      .review-separator{grid-column:1/-1;height:1px;background:rgba(120,145,136,.24);margin:2px 0;pointer-events:none}
      .day-cell{min-height:65px;aspect-ratio:auto}
      .day-cell strong{font-size:15px}
      .day-cell small{font-size:12.5px;line-height:1.2}
      .chilla-tabs{align-items:center}
      .add-chilla-tab{background:#eff8f4;color:#137b5b;border-color:#b8dfcf;font-weight:900}
      .score-field[hidden]{display:none}
      .minute-wheel{height:126px;overflow-y:auto;overscroll-behavior:contain;scroll-snap-type:y mandatory;scrollbar-width:none;position:relative;border-radius:14px;background:linear-gradient(180deg,#edf7f3,#fff 42%,#fff 58%,#edf7f3);border:1px solid #dcece6;max-width:190px;margin:7px auto 0;touch-action:pan-y}
      .minute-wheel::-webkit-scrollbar{display:none}
      .minute-wheel:before{content:"";position:sticky;top:42px;display:block;height:42px;margin-bottom:-42px;border-top:1px solid #8ccfc0;border-bottom:1px solid #8ccfc0;background:#dff3eb80;pointer-events:none;z-index:1}
      .minute-wheel-list{padding-block:42px}
      .minute-option{display:block;width:100%;height:42px;border:0;background:transparent;color:#84958e;font-size:17px;font-weight:700;scroll-snap-align:center}
      .minute-option.selected{color:#087d70;font-size:22px;font-weight:900}
      .minute-option:disabled{opacity:.55}
      .timer-controls{display:flex;flex-direction:column;align-items:center}
      .timer-range{width:100%}
      .analysis-free-note{margin-top:13px}
      #analysisReminder.due-card.analysis-reminders{display:flex;flex-direction:column;gap:10px;animation:none}
      #analysisReminder .analysis-reminder-item{display:flex;align-items:center;gap:13px;width:100%;box-sizing:border-box;padding:13px 14px;border:1px solid #e6e9e7;border-radius:14px;background:#fff}
      #analysisReminder .analysis-reminder-item+.analysis-reminder-item{margin:0;padding-top:13px;border-top:1px solid #e6e9e7}
      #analysisReminder .analysis-reminder-ten{order:1}
      #analysisReminder .analysis-reminder-full{order:2}
      #analysisReminder .analysis-reminder-item .due-copy{flex:1;min-width:0}
      #analysisReminder .analysis-reminder-item .due-copy p{margin:4px 0 0}
      .analysis-chilla-score-field{margin:12px 0 16px;padding:12px;border:1px solid #dcece6;border-radius:13px;background:#f8fcfa}
      .analysis-chilla-score-field[hidden],.chilla-score-summary[hidden]{display:none!important}
      .analysis-chilla-score-field input{max-width:180px}
      .chilla-score-summary{margin-top:12px;padding:11px 14px;border-top:1px solid #dcece6;color:#176c57;font-weight:800;font-size:14px}
      .analysis-table{font-size:13px}
      .analysis-table th,.analysis-table td{padding:13px 11px}
      .table-note{font-size:11px}
      #saveAnalysisButton:disabled{opacity:.45;cursor:not-allowed}
      .toast{pointer-events:auto;border:0;cursor:pointer}
      .celebration{pointer-events:auto}
      .celebration.show{cursor:pointer}
      @media(max-width:720px){
        .home-quickbar{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;padding:13px}
        .home-habit-picker{grid-column:1/-1}
        .home-streak{min-width:0;justify-content:center;padding:9px 8px}
        .home-streak-icon{font-size:20px}
        .home-streak small{font-size:10px}
        .home-failure-button,.home-add-habit{grid-column:auto;grid-row:auto;width:100%}
        .habit-grid{grid-template-columns:repeat(5,minmax(0,1fr));gap:7px}
        .day-cell{min-height:68px}
        .minute-wheel{max-width:100%;width:100%}
      }
      @media(max-width:390px){
        .home-streak small{font-size:9.5px}
        .home-quickbar{grid-template-columns:repeat(2,minmax(0,1fr))}
      }
    `;
    document.head.append(style);
  }

  function interceptStartDateChange() {
    const input = byId('startDateInput');
    if (!input || input.dataset.chellehBound) return;
    input.dataset.chellehBound = '1';
    input.addEventListener('change', event => {
      event.stopImmediatePropagation();
      const habit = activeHabit();
      if (!habit) return;
      const next = event.target.value || null;
      const hasEntries = habit.cells.some(value => value > 0);
      if (hasEntries && next !== habit.startDate && !confirm('تغییر تاریخ شروع، تاریخ متناظر خانه‌های ثبت‌شده را تغییر می‌دهد. ادامه می‌دهی؟')) {
        event.target.value = habit.startDate || '';
        return;
      }
      const previousStart = habit.startDate;
      const oldMetaByIndex = new Map();
      if (previousStart && previousStart !== next) {
        for (let i = 0; i < habit.cells.length; i++) {
          const oldKey = addDays(previousStart, i);
          if (oldKey && habit.cells[i] > 0) {
            oldMetaByIndex.set(i, habit.checkInMeta?.[oldKey] || { recordedAt: `${oldKey}T12:00:00.000Z`, onTime: true, legacy: true });
            delete habit.checkIns[oldKey];
            delete habit.checkInMeta?.[oldKey];
          }
        }
      }
      habit.startDate = next;
      if (next) habit.cells.forEach((status, i) => {
        if (status > 0) {
          const key = addDays(next, i);
          habit.checkIns[key] = status;
          habit.checkInMeta ||= {};
          habit.checkInMeta[key] = oldMetaByIndex.get(i) || { recordedAt: new Date().toISOString(), onTime: true, legacy: true };
        }
      });
      saveState();
      renderAll();
    }, true);
  }

  function interceptHabitNameInput() {
    const input = byId('habitNameInput');
    if (!input || input.dataset.chellehBound) return;
    input.dataset.chellehBound = '1';
    input.addEventListener('input', event => {
      event.stopImmediatePropagation();
      const habit = activeHabit();
      if (!habit) return;
      habit.name = event.target.value;
      saveState();
      byId('gridTitle').textContent = `جدول چله ${toFa(selectedChilla + 1)} · ${habit.name}`;
      renderHabitSelects();
      byId('habitSelect').value = habit.id;
      window.chellehRefreshHabitChooser?.();
    }, true);
  }

  function interceptHabitSelect() {
    const select = byId('habitSelect');
    if (!select || select.dataset.chellehBound) return;
    select.dataset.chellehBound = '1';
    select.addEventListener('change', event => {
      event.stopImmediatePropagation();
      state.activeId = event.target.value;
      selectCurrentChilla(activeHabit());
      saveState();
      renderAll();
    }, true);
  }

  function interceptScoreInput() {
    const score = byId('chillaScoreInput');
    if (!score || score.dataset.chellehBound) return;
    score.dataset.chellehBound = '1';
    score.addEventListener('input', event => {
      event.stopImmediatePropagation();
      const habit = activeHabit();
      if (!habit) return;
      const chillaEnd = (selectedChilla + 1) * DAY_PER_CHILLA;
      if (currentIndex(habit) === null || currentIndex(habit) < chillaEnd) return;
      const value = event.target.value === '' ? '' : String(Math.max(0, Math.min(100, Number(event.target.value) || 0)));
      event.target.value = value;
      habit.scores[selectedChilla] = value;
      saveState();
    }, true);
  }

  function interceptDefinitionInputs() {
    [['smallDefinition','small'],['specialDefinition','special'],['urgentDefinition','urgent']].forEach(([id,key]) => {
      const input = byId(id);
      if (!input || input.dataset.chellehBound) return;
      input.dataset.chellehBound = '1';
      input.addEventListener('input', event => {
        event.stopImmediatePropagation();
        const habit = activeHabit();
        if (habit) {
          habit.texts[selectedChilla][key] = event.target.value;
          saveState();
        }
      }, true);
    });
  }

  function openAnalysisFromReminder() {
    const reminder = byId('analysisReminder');
    if (!reminder || reminder.dataset.chellehBound) return;
    reminder.dataset.chellehBound = '1';
    reminder.addEventListener('click', event => {
      const button = event.target.closest('button[data-action="open-analysis"]');
      if (!button) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setView('analysis');
      byId('analysisChillaSelect').value = button.dataset.chilla;
      updatePeriodOptions(activeHabit(),Number(button.dataset.chilla),button.dataset.period);
      renderAnalysisDetails();
    }, true);
  }

  function bindAnalysisInputs() {
    ['analysisPerformance','analysisSuccess','analysisObstacles','analysisNextStep','analysisFreeNote'].forEach(id => {
      const input = byId(id);
      if (!input || input.dataset.chellehBound) return;
      input.dataset.chellehBound = '1';
      input.addEventListener('input', event => {
        event.stopImmediatePropagation();
        saveAnalysis(false);
      }, true);
    });
    const scoreInput = byId('analysisChillaScoreInput');
    if (scoreInput && !scoreInput.dataset.chellehBound) {
      scoreInput.dataset.chellehBound = '1';
      scoreInput.addEventListener('input', event => {
        event.stopImmediatePropagation();
        const { habit, chilla, period } = selectedParams();
        if (!habit || period !== 'full') return;
        const index = currentIndex(habit);
        if (index === null || index < (chilla + 1) * DAY_PER_CHILLA) return;
        const raw = event.target.value.trim();
        const value = raw === ''
          ? ''
          : String(Math.max(0, Math.min(100, Math.round(Number(raw) || 0))));
        event.target.value = value;
        habit.scores[chilla] = value;
        saveState();
        renderChillaScoreUI(habit, chilla, true);
        if (selectedChilla === chilla) renderHabitEditor();
      }, true);
    }

    const button = byId('saveAnalysisButton');
    if (button && !button.dataset.chellehBound) {
      button.dataset.chellehBound = '1';
      button.addEventListener('click', event => {
        event.stopImmediatePropagation();
        saveAnalysis(true);
      }, true);
    }
    const chilla = byId('analysisChillaSelect');
    if (chilla && !chilla.dataset.chellehBound) {
      chilla.dataset.chellehBound = '1';
      chilla.addEventListener('change', event => {
        event.stopImmediatePropagation();
        renderAnalysisDetails();
      }, true);
    }
    const period = byId('analysisPeriodSelect');
    if (period && !period.dataset.chellehBound) {
      period.dataset.chellehBound = '1';
      period.addEventListener('change', event => {
        event.stopImmediatePropagation();
        renderAnalysisDetails();
      }, true);
    }
  }

  function bindFailureButton() {
    const button = byId('recordFailureButton');
    if (!button || button.dataset.chellehBound) return;
    button.dataset.chellehBound = '1';
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      registerFailure();
    }, true);
  }

  function bindModalStatusButtons() {
    const modal = byId('statusModal');
    if (!modal || modal.dataset.chellehBound) return;
    modal.dataset.chellehBound = '1';
    modal.addEventListener('click', event => {
      const button = event.target.closest('button[data-modal-status]');
      if (!button) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const habit = activeHabit();
      const index = modalDayIndex;
      if (habit && index !== null) {
        recordStatusNew(habit, index, Number(button.dataset.modalStatus));
      }
      closeStatusModal();
    }, true);
  }

  function setup() {
    addWheelAndPromptStyles();
    setupCombinedHome();
    interceptStartDateChange();
    interceptHabitNameInput();
    interceptHabitSelect();
    interceptScoreInput();
    interceptDefinitionInputs();
    bindAnalysisInputs();
    byId('analysisHabitSelect').addEventListener('change', event => { event.stopImmediatePropagation(); state.activeId = event.target.value; selectCurrentChilla(activeHabit()); saveState(); renderAll(); }, true);
    bindFailureButton();
    bindModalStatusButtons();
    openAnalysisFromReminder();

    document.querySelectorAll('.nav-item[data-view="habits"]').forEach(node => node.remove());
    selectCurrentChilla(activeHabit());
    renderAll();
    syncWheel(state.settings.timerMinutes);
    if (typeof refreshReminders === 'function') refreshReminders();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup, { once: true });
  } else {
    setup();
  }
})();
