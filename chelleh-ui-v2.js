(() => {
  'use strict';

  const REMINDER_STORE_KEY = 'chelleh-habit-reminders-v1';
  const REMINDER_FIRED_KEY = 'chelleh-habit-reminders-fired-v1';
  const NATIVE_IDS_KEY = 'chelleh-habit-reminders-native-ids-v1';
  const NATIVE_SIGNATURE_KEY = 'chelleh-habit-reminders-native-signature-v1';
  const $ = id => document.getElementById(id);
  const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
  const ORDINALS = ['اول', 'دوم', 'سوم', 'چهارم'];

  let reminderPrefs = readObject(REMINDER_STORE_KEY);
  let webFired = readObject(REMINDER_FIRED_KEY);
  let calendarYear = null;
  let calendarMonth = null;
  let calendarReady = false;
  let uiReady = false;
  let reminderTimer = null;
  let lastNativeSignature = '';
  let lastUiWorkDay = '';

  function readObject(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch (_) { return {}; }
  }

  function persistObject(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (error) { console.warn('Could not save habit reminder preferences:', error); }
  }

  function faDigitsToLatin(value) {
    const digits = '۰۱۲۳۴۵۶۷۸۹';
    return String(value).replace(/[۰-۹]/g, digit => String(digits.indexOf(digit))).replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
  }

  function jalaliParts(iso) {
    const date = typeof dateFromKey === 'function' ? dateFromKey(iso) : null;
    if (!date) return null;
    const parts = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
      year: 'numeric', month: 'numeric', day: 'numeric'
    }).formatToParts(date);
    const result = {};
    for (const part of parts) {
      if (part.type === 'year' || part.type === 'month' || part.type === 'day') result[part.type] = Number(part.value);
    }
    return result.year && result.month && result.day ? result : null;
  }

  function jalaliInputFormat(iso) {
    const parts = jalaliParts(iso);
    if (!parts) return '';
    return `${toFa(parts.year)}/${toFa(String(parts.month).padStart(2, '0'))}/${toFa(String(parts.day).padStart(2, '0'))}`;
  }

  function validJalaliToISO(year, month, day) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const iso = jalaliToISO(year, month, day);
    if (!iso) return null;
    const roundTrip = jalaliParts(iso);
    if (!roundTrip || roundTrip.year !== year || roundTrip.month !== month || roundTrip.day !== day) return null;
    return iso;
  }

  function activeHabitReminder(habit) {
    const saved = reminderPrefs[habit.id] || {};
    return {
      enabled: saved.enabled === true,
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(saved.time || '') ? saved.time : '18:00'
    };
  }

  function saveReminderPrefs() {
    const liveIds = new Set((state.habits || []).map(habit => habit.id));
    Object.keys(reminderPrefs).forEach(id => { if (!liveIds.has(id)) delete reminderPrefs[id]; });
    persistObject(REMINDER_STORE_KEY, reminderPrefs);
  }

  function injectStyles() {
    if ($('chelleh-ui-v2-style')) return;
    const style = document.createElement('style');
    style.id = 'chelleh-ui-v2-style';
    style.textContent = `
      /* One global date only */
      .today-date{font-size:14px!important;padding:10px 16px!important;min-height:42px;display:inline-flex;align-items:center;white-space:nowrap}
      #homeDatePill,#gridPosition{display:none!important}
      #view-home .page-heading .date-pill{display:none!important}
      #view-home .page-heading{margin-bottom:14px}
      #view-home .page-heading h1{margin-top:0}
      .home-habit-picker{display:none!important}
      .home-quickbar{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important}
      .home-quickbar .home-streak{min-width:0;width:100%;justify-content:center}
      .home-quickbar .home-add-habit,.home-quickbar .home-failure-button{width:100%;min-height:44px}
      .habit-chooser{padding:16px;margin-bottom:13px}
      .habit-chooser-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
      .habit-chooser-heading h2{margin:0;font-size:15px}
      .habit-chooser-legend{display:flex;align-items:center;gap:12px;flex-wrap:wrap;color:var(--muted);font-size:10px}
      .habit-chooser-legend span{display:inline-flex;align-items:center;gap:5px}
      .habit-chooser-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
      .habit-option{width:100%;min-width:0;text-align:right;display:flex;flex-direction:column;justify-content:space-between;gap:9px;padding:12px 13px;border:1px solid #e1ebe7;border-radius:15px;background:#fbfdfc;color:var(--ink);min-height:77px;transition:border-color .15s,background .15s,box-shadow .15s}
      .habit-option.selected{border:1.5px solid #168f91;background:#edf8f4;box-shadow:0 0 0 2px #168f9110}
      .habit-option-top,.habit-option-bottom{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
      .habit-option-name{font-size:13px;font-weight:850;overflow-wrap:anywhere;line-height:1.6}
      .habit-option-bottom{font-size:10px;color:var(--muted)}
      .habit-option-dots{display:flex;align-items:center;gap:6px;flex:0 0 auto}
      .habit-option-dot{width:10px;height:10px;border-radius:50%;display:inline-block;box-shadow:0 0 0 3px #fff}
      .habit-option-dot.day{background:#3288d6}
      .habit-option-dot.analysis{background:#a87834}
      .habit-option-dot[hidden]{display:none}
      #analysisReminder.due-card.analysis-reminders{display:grid;grid-template-columns:1fr;gap:0;animation:none}
      .analysis-reminder-item{display:flex;align-items:center;gap:13px;min-width:0}
      .analysis-reminder-item+.analysis-reminder-item{border-top:1px solid #efdfb8;margin-top:12px;padding-top:12px}
      .analysis-reminder-item .due-copy{min-width:0}
      .analysis-reminder-item .button{flex:0 0 auto}
      @media(max-width:520px){
        .analysis-reminder-item{flex-wrap:wrap}
        .analysis-reminder-item .due-copy{flex:1;min-width:calc(100% - 60px)}
        .analysis-reminder-item .button{margin-inline-start:auto}
      }
      .habit-chooser-empty{font-size:12px;color:var(--muted);padding:10px 2px}
      .habit-settings summary{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:flex-start!important;gap:9px!important;direction:rtl!important}
      .habit-settings summary::before{content:none!important;display:none!important}
      .habit-settings summary::after{content:''!important;display:block!important;width:9px;height:9px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;border-radius:0;background:transparent;transform:rotate(45deg);margin-inline-start:auto;flex-shrink:0;transition:transform .2s}
      .habit-settings[open] summary::after{transform:rotate(225deg)}
      .habit-reminder-settings{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:9px 14px;align-items:center;padding:14px;margin-top:14px;border:1px solid #e3eee9;border-radius:15px;background:#f8fcfa}
      .habit-reminder-copy{display:grid;gap:3px}
      .habit-reminder-copy strong{font-size:12px;color:var(--ink)}
      .habit-reminder-copy small{font-size:10px;line-height:1.7;color:var(--muted)}
      .habit-reminder-time{grid-column:1/-1;max-width:180px}
      .habit-reminder-note{grid-column:1/-1;margin:0;font-size:10px;line-height:1.8;color:var(--muted)}
      .jalali-date-control{position:relative;display:flex;align-items:stretch;gap:7px;width:100%;direction:rtl}
      #startDateInput{display:none!important}
      .jalali-date-display{width:100%;min-width:0;border:1px solid #dfe9e5;background:#fbfdfc;border-radius:12px;padding:11px 12px;color:var(--ink);font-size:14px;min-height:46px;text-align:center;font-weight:750;cursor:pointer}
      .jalali-date-open{width:48px;flex:0 0 48px;border:1px solid #dfe9e5;border-radius:12px;background:#edf7f3;color:var(--teal-dark);font-size:20px}
      .jalali-calendar{position:absolute;z-index:80;top:calc(100% + 8px);right:0;width:min(330px,calc(100vw - 56px));padding:13px;border:1px solid #dcebe5;border-radius:17px;background:#fff;box-shadow:0 15px 40px #183d3426}
      .jalali-calendar[hidden]{display:none!important}
      .jalali-calendar-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
      .jalali-calendar-head strong{font-size:13px;color:var(--ink)}
      .jalali-calendar-nav{width:32px;height:32px;border:1px solid #e3ece8;border-radius:9px;background:#f7fbf9;color:var(--teal-dark);font-size:18px}
      .jalali-calendar-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;text-align:center}
      .jalali-weekday{font-size:10px;color:var(--muted);padding:5px 0;font-weight:800}
      .jalali-calendar-day{height:35px;border:0;border-radius:9px;background:#f7faf8;color:var(--ink);font-size:12px}
      .jalali-calendar-day.selected{background:#168f91;color:#fff;font-weight:900}
      .jalali-calendar-day.today:not(.selected){box-shadow:inset 0 0 0 1px #168f91;color:var(--teal-dark);font-weight:900}
      .jalali-calendar-day.empty{visibility:hidden}
      @media(max-width:720px){
        .habit-chooser-list{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
        .habit-option{padding:10px;min-height:75px}
        .habit-option-name{font-size:12px}
        .today-date{font-size:14px!important;padding:10px 15px!important}
      }
      @media(max-width:360px){.habit-chooser-list{grid-template-columns:1fr}}
    `;
    document.head.append(style);
  }

  function setupHabitChooser() {
    const homeContent = $('homeContent');
    const quickbar = $('homeQuickbar');
    const selectLabel = document.querySelector('.home-habit-picker');
    if (!homeContent || !quickbar || !selectLabel) return;
    selectLabel.hidden = true;

    let chooser = $('habitChooser');
    if (!chooser) {
      chooser = document.createElement('section');
      chooser.id = 'habitChooser';
      chooser.className = 'habit-chooser card';
      chooser.innerHTML = `
        <div class="habit-chooser-heading">
          <h2>عادت‌ها</h2>
          <div class="habit-chooser-legend">
            <span><i class="habit-option-dot day"></i> منتظر ثبت</span>
            <span><i class="habit-option-dot analysis"></i> وقت تحلیل</span>
          </div>
        </div>
        <div class="habit-chooser-list" id="habitChooserList"></div>`;
      homeContent.insertBefore(chooser, quickbar);
    }
  }

  function renderHabitChooser() {
    const list = $('habitChooserList');
    if (!list || typeof state === 'undefined') return;
    list.innerHTML = '';
    const habits = Array.isArray(state.habits) ? state.habits : [];
    if (!habits.length) {
      const empty = document.createElement('div');
      empty.className = 'habit-chooser-empty';
      empty.textContent = 'هنوز عادتی اضافه نکرده‌ای.';
      list.append(empty);
      return;
    }

    habits.forEach(habit => {
      const index = currentIndex(habit);
      const dayActive = index !== null && index >= 0 && index < (habit.cells || []).length;
      const todayPending = dayActive && Number(habit.cells[index] || 0) === 0;
      const dueItems = typeof window.chellehAnalysisDueItems === 'function'
        ? window.chellehAnalysisDueItems(habit)
        : (analysisDue(habit) ? [analysisDue(habit)] : []);
      const due = dueItems.length > 0;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `habit-option${habit.id === state.activeId ? ' selected' : ''}`;
      button.dataset.habitId = habit.id;
      button.setAttribute('aria-pressed', String(habit.id === state.activeId));
      button.innerHTML = `
        <span class="habit-option-top">
          <strong class="habit-option-name"></strong>
          <span class="habit-option-dots">
            <i class="habit-option-dot day" title="منتظر ثبت" aria-label="منتظر ثبت" ${todayPending ? '' : 'hidden'}></i>
            <i class="habit-option-dot analysis" title="وقت تحلیل رسیده" aria-label="وقت تحلیل رسیده" ${due ? '' : 'hidden'}></i>
          </span>
        </span>
        <span class="habit-option-bottom"></span>`;
      button.querySelector('.habit-option-name').textContent = habit.name;
      const bottom = button.querySelector('.habit-option-bottom');
      if (dayActive) bottom.textContent = `روز ${toFa(index + 1)} · ${todayPending ? 'منتظر ثبت' : 'ثبت شد'}`;
      else if (index !== null && index < 0) bottom.textContent = `شروع ${jalaliFormat(habit.startDate)}`;
      else if (due) bottom.textContent = 'تحلیل در انتظار ثبت';
      else bottom.textContent = 'در انتظار ادامه';
      button.addEventListener('click', () => {
        const select = $('habitSelect');
        if (!select) return;
        select.value = habit.id;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      list.append(button);
    });
  }

  window.chellehRefreshHabitChooser = renderHabitChooser;

  function updateAnalysisReminderCopy() {
    const card = $('analysisReminder');
    if (!card || card.hidden) return;
    card.querySelectorAll('.analysis-reminder-item').forEach(item => {
      const copy = item.querySelector('.due-copy p');
      const chilla = Math.max(0, Number(item.dataset.chilla || 0)) + 1;
      const period = item.dataset.period || '0';
      if (!copy) return;
      copy.textContent = period === 'full'
        ? `تحلیل جامع چله ${toFa(chilla)} رو انجام بده و ثبت کن.`
        : `تحلیل ۱۰ روزه ${ORDINALS[Math.max(0, Math.min(3, Number(period)))]} چله ${toFa(chilla)} رو انجام بده و ثبت کن.`;
    });
  }

  function hideFixedHorizonLabels() {
    const homeDatePill = $('homeDatePill');
    if (homeDatePill) homeDatePill.hidden = true;
    const gridPosition = $('gridPosition');
    if (gridPosition) gridPosition.hidden = true;
    const gridHeading = $('gridTitle')?.closest('.card-heading');
    const kicker = gridHeading?.querySelector('.section-kicker');
    if (kicker) kicker.textContent = 'جدول عادت';
    const subtitle = document.querySelector('.brand-subtitle');
    if (subtitle) subtitle.textContent = 'ثبت و تحلیل عادت‌ها';
    const homeEmptyText = $('homeEmpty')?.querySelector('p');
    if (homeEmptyText) homeEmptyText.textContent = 'برای شروع، اولین عادتت را بساز.';
  }

  function jalaliDateControl() {
    const native = $('startDateInput');
    if (!native || native.dataset.jalaliControl) return;
    native.dataset.jalaliControl = '1';

    const wrapper = document.createElement('div');
    wrapper.className = 'jalali-date-control';
    wrapper.innerHTML = `
      <input id="jalaliStartDateDisplay" class="jalali-date-display" type="text" readonly placeholder="انتخاب تاریخ شمسی" aria-label="تاریخ شروع شمسی">
      <button id="jalaliDateOpen" class="jalali-date-open" type="button" aria-label="باز کردن تقویم شمسی">▦</button>
      <div id="jalaliCalendar" class="jalali-calendar" hidden>
        <div class="jalali-calendar-head">
          <button type="button" class="jalali-calendar-nav" id="jalaliMonthNext" aria-label="ماه بعد">›</button>
          <strong id="jalaliCalendarTitle"></strong>
          <button type="button" class="jalali-calendar-nav" id="jalaliMonthPrev" aria-label="ماه قبل">‹</button>
        </div>
        <div class="jalali-calendar-grid" id="jalaliCalendarGrid"></div>
      </div>`;
    native.insertAdjacentElement('afterend', wrapper);

    $('jalaliDateOpen').addEventListener('click', toggleJalaliCalendar);
    $('jalaliStartDateDisplay').addEventListener('click', toggleJalaliCalendar);
    $('jalaliMonthPrev').addEventListener('click', () => moveJalaliMonth(-1));
    $('jalaliMonthNext').addEventListener('click', () => moveJalaliMonth(1));
    document.addEventListener('click', event => {
      if (!wrapper.contains(event.target)) $('jalaliCalendar').hidden = true;
    });
    syncJalaliDateDisplay();
  }

  function syncJalaliDateDisplay() {
    const native = $('startDateInput');
    const display = $('jalaliStartDateDisplay');
    if (!native || !display) return;
    display.value = native.value ? jalaliInputFormat(native.value) : '';
  }

  function toggleJalaliCalendar() {
    const calendar = $('jalaliCalendar');
    if (!calendar) return;
    if (!calendar.hidden) { calendar.hidden = true; return; }
    const native = $('startDateInput');
    const initial = native?.value || currentDayKey();
    const parts = jalaliParts(initial);
    if (parts) { calendarYear = parts.year; calendarMonth = parts.month; }
    else { calendarYear = 1405; calendarMonth = 1; }
    renderJalaliCalendar();
    calendar.hidden = false;
  }

  function moveJalaliMonth(delta) {
    calendarMonth += delta;
    if (calendarMonth < 1) { calendarMonth = 12; calendarYear--; }
    if (calendarMonth > 12) { calendarMonth = 1; calendarYear++; }
    renderJalaliCalendar();
  }

  function renderJalaliCalendar() {
    const grid = $('jalaliCalendarGrid');
    if (!grid || !calendarYear || !calendarMonth) return;
    $('jalaliCalendarTitle').textContent = `${MONTHS[calendarMonth - 1]} ${toFa(calendarYear)}`;
    grid.innerHTML = '';
    WEEKDAYS.forEach(day => {
      const label = document.createElement('span');
      label.className = 'jalali-weekday';
      label.textContent = day;
      grid.append(label);
    });

    const firstIso = validJalaliToISO(calendarYear, calendarMonth, 1);
    const nextIso = calendarMonth === 12
      ? validJalaliToISO(calendarYear + 1, 1, 1)
      : validJalaliToISO(calendarYear, calendarMonth + 1, 1);
    if (!firstIso || !nextIso) return;
    const firstDate = dateFromKey(firstIso);
    const offset = (firstDate.getDay() + 1) % 7;
    const daysInMonth = daysBetween(firstIso, nextIso);
    const selected = $('startDateInput')?.value || '';
    const today = dateKey(new Date());

    for (let blank = 0; blank < offset; blank++) {
      const spacer = document.createElement('span');
      spacer.className = 'jalali-calendar-day empty';
      grid.append(spacer);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = validJalaliToISO(calendarYear, calendarMonth, day);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `jalali-calendar-day${iso === selected ? ' selected' : ''}${iso === today ? ' today' : ''}`;
      button.textContent = toFa(day);
      button.addEventListener('click', () => chooseJalaliDate(iso));
      grid.append(button);
    }
  }

  function chooseJalaliDate(iso) {
    const native = $('startDateInput');
    if (!native || !iso) return;
    native.value = iso;
    $('jalaliCalendar').hidden = true;
    syncJalaliDateDisplay();
    native.dispatchEvent(new Event('change', { bubbles: true }));
    window.setTimeout(syncJalaliDateDisplay, 0);
  }

  function setupHabitReminderControls() {
    const details = document.querySelector('.habit-settings');
    if (!details || $('habitReminderSettings')) return;
    const box = document.createElement('section');
    box.id = 'habitReminderSettings';
    box.className = 'habit-reminder-settings';
    box.innerHTML = `
      <div class="habit-reminder-copy">
        <strong>یادآوری انجام این عادت</strong>
        <small>مستقل از یادآوری شبانه ثبت جدول؛ برای مثال زمان ورزش یا مطالعه.</small>
      </div>
      <label class="switch" aria-label="فعال‌سازی یادآوری این عادت">
        <input id="habitReminderEnabled" type="checkbox"><span></span>
      </label>
      <label class="field habit-reminder-time" id="habitReminderTimeWrap">
        <span>ساعت یادآوری این عادت</span>
        <input id="habitReminderTime" type="time" value="18:00">
      </label>
      <p class="habit-reminder-note">در نسخه وب، اعلان فقط وقتی صفحه برنامه باز و مرورگر فعال است اجرا می‌شود؛ برای اعلان حتی با بسته بودن برنامه، نسخه اندروید بومی لازم است.</p>`;
    const actions = details.querySelector('.inline-actions');
    if (actions) details.insertBefore(box, actions);
    else details.append(box);

    $('habitReminderEnabled').addEventListener('change', async event => {
      const habit = activeHabit();
      if (!habit) return;
      const config = activeHabitReminder(habit);
      config.enabled = event.target.checked;
      reminderPrefs[habit.id] = config;
      saveReminderPrefs();
      renderHabitReminderControls();
      if (config.enabled) await ensureReminderPermission();
      refreshHabitReminders();
      if (typeof showToast === 'function') showToast(config.enabled ? 'یادآوری این عادت فعال شد.' : 'یادآوری این عادت خاموش شد.', 'success');
    });
    $('habitReminderTime').addEventListener('change', event => {
      const habit = activeHabit();
      if (!habit) return;
      const config = activeHabitReminder(habit);
      config.time = event.target.value || '18:00';
      reminderPrefs[habit.id] = config;
      saveReminderPrefs();
      refreshHabitReminders();
      if (typeof showToast === 'function') showToast(`زمان یادآوری روی ${toFa(config.time)} تنظیم شد.`, 'success');
    });
    renderHabitReminderControls();
  }

  function renderHabitReminderControls() {
    const habit = activeHabit();
    const enabled = $('habitReminderEnabled');
    const time = $('habitReminderTime');
    if (!habit || !enabled || !time) return;
    const config = activeHabitReminder(habit);
    enabled.checked = config.enabled;
    time.value = config.time;
    time.disabled = !config.enabled;
    $('habitReminderTimeWrap')?.classList.toggle('disabled', !config.enabled);
  }

  async function ensureReminderPermission() {
    if (typeof notificationPlugin === 'function' && notificationPlugin()) {
      try {
        const plugin = notificationPlugin();
        const status = await plugin.checkPermissions();
        if (status.display !== 'granted' && typeof requestNotificationPermission === 'function') await requestNotificationPermission();
      } catch (_) {}
      return;
    }
    if (!('Notification' in window)) {
      if (typeof showToast === 'function') showToast('این مرورگر از اعلان پشتیبانی نمی‌کند.', 'error');
      return;
    }
    if (Notification.permission === 'default' && typeof requestNotificationPermission === 'function') {
      await requestNotificationPermission();
    } else if (Notification.permission === 'denied' && typeof showToast === 'function') {
      showToast('اجازه اعلان در تنظیمات مرورگر مسدود است.', 'error');
    }
  }

  function reminderSignature() {
    const enabled = (state.habits || []).map(habit => {
      const config = activeHabitReminder(habit);
      return config.enabled ? [habit.id, habit.name, config.time] : null;
    }).filter(Boolean);
    return JSON.stringify([dateKey(new Date()), enabled]);
  }

  function hashNotificationId(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return (Math.abs(hash >>> 0) % 70000000) + 20000000;
  }

  async function scheduleNativeHabitReminders(force = false) {
    if (typeof notificationPlugin !== 'function') return;
    const plugin = notificationPlugin();
    if (!plugin) return;
    const signature = reminderSignature();
    if (!force && signature === lastNativeSignature && localStorage.getItem(NATIVE_SIGNATURE_KEY) === signature) return;

    try {
      const oldIds = JSON.parse(localStorage.getItem(NATIVE_IDS_KEY) || '[]');
      if (oldIds.length) await plugin.cancel({ notifications: oldIds.map(id => ({ id })) });

      const enabledHabits = (state.habits || []).filter(habit => activeHabitReminder(habit).enabled);
      if (!enabledHabits.length) {
        localStorage.setItem(NATIVE_IDS_KEY, '[]');
        localStorage.setItem(NATIVE_SIGNATURE_KEY, signature);
        lastNativeSignature = signature;
        return;
      }

      const permission = await plugin.checkPermissions();
      if (permission.display !== 'granted') return;

      const notifications = [];
      const now = Date.now();
      enabledHabits.forEach(habit => {
        const config = activeHabitReminder(habit);
        if (!config.enabled) return;
        const [hour, minute] = config.time.split(':').map(Number);
        for (let offset = 0; offset < 30; offset++) {
          const at = new Date();
          at.setDate(at.getDate() + offset);
          at.setHours(hour, minute, 0, 0);
          if (at.getTime() <= now + 5000) continue;
          const day = dateKey(at);
          const id = hashNotificationId(`${habit.id}:${day}`);
          notifications.push({
            id,
            title: `یادآوری عادت: ${habit.name}`,
            body: `وقت انجام «${habit.name}» رسیده. 🌱`,
            schedule: { at, allowWhileIdle: true },
            extra: { habitId: habit.id, kind: 'habit-task', day }
          });
        }
      });

      if (notifications.length) await plugin.schedule({ notifications });
      localStorage.setItem(NATIVE_IDS_KEY, JSON.stringify(notifications.map(item => item.id)));
      localStorage.setItem(NATIVE_SIGNATURE_KEY, signature);
      lastNativeSignature = signature;
    } catch (error) {
      console.warn('Per-habit native reminder scheduling failed:', error);
    }
  }

  function checkWebHabitReminders() {
    if (typeof notificationPlugin === 'function' && notificationPlugin()) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const now = new Date();
    const today = dateKey(now);
    (state.habits || []).forEach(habit => {
      const config = activeHabitReminder(habit);
      if (!config.enabled) return;
      const [hour, minute] = config.time.split(':').map(Number);
      const at = new Date(now);
      at.setHours(hour, minute, 0, 0);
      if (now.getTime() < at.getTime() || now.getTime() > at.getTime() + 30 * 60 * 1000) return;
      const key = `${habit.id}:${today}`;
      if (webFired[key]) return;
      webFired[key] = true;
      persistObject(REMINDER_FIRED_KEY, webFired);
      const title = `یادآوری عادت: ${habit.name}`;
      const options = { body: `وقت انجام «${habit.name}» رسیده. 🌱`, icon: './icon-192.png', badge: './icon-192.png', tag: `habit-task-${key}`, data: { view: 'home', habitId: habit.id } };
      if (navigator.serviceWorker?.ready) {
        navigator.serviceWorker.ready.then(registration => registration.showNotification(title, options)).catch(() => new Notification(title, options));
      } else {
        new Notification(title, options);
      }
    });
  }

  async function refreshHabitReminders(force = false) {
    saveReminderPrefs();
    if (typeof notificationPlugin === 'function' && notificationPlugin()) {
      await scheduleNativeHabitReminders(force);
    } else {
      checkWebHabitReminders();
    }
  }

  function updateDynamicUi() {
    if (!uiReady) return;
    hideFixedHorizonLabels();
    renderHabitChooser();
    renderHabitReminderControls();
    syncJalaliDateDisplay();
    updateAnalysisReminderCopy();
  }

  function wrapGlobalFunctions() {
    if (typeof renderAll === 'function' && !renderAll.__chellehUiV2) {
      const originalRenderAll = renderAll;
      const wrapped = function (...args) {
        const result = originalRenderAll.apply(this, args);
        updateDynamicUi();
        refreshHabitReminders();
        return result;
      };
      wrapped.__chellehUiV2 = true;
      renderAll = wrapped;
    }

    if (typeof renderHome === 'function' && !renderHome.__chellehUiV2) {
      const originalRenderHome = renderHome;
      const wrapped = function (...args) {
        const result = originalRenderHome.apply(this, args);
        updateDynamicUi();
        return result;
      };
      wrapped.__chellehUiV2 = true;
      renderHome = wrapped;
    }

    if (typeof renderHabits === 'function' && !renderHabits.__chellehUiV2) {
      const originalRenderHabits = renderHabits;
      const wrapped = function (...args) {
        const result = originalRenderHabits.apply(this, args);
        updateDynamicUi();
        return result;
      };
      wrapped.__chellehUiV2 = true;
      renderHabits = wrapped;
    }

    if (typeof setView === 'function' && !setView.__chellehUiV2) {
      const originalSetView = setView;
      const wrapped = function (...args) {
        const result = originalSetView.apply(this, args);
        updateDynamicUi();
        return result;
      };
      wrapped.__chellehUiV2 = true;
      setView = wrapped;
    }

    if (typeof refreshNativeReminders === 'function' && !refreshNativeReminders.__chellehUiV2) {
      const originalRefreshNative = refreshNativeReminders;
      const wrapped = async function (requestPermission = false) {
        const result = await originalRefreshNative.call(this, requestPermission);
        await refreshHabitReminders();
        return result;
      };
      wrapped.__chellehUiV2 = true;
      refreshNativeReminders = wrapped;
    }

    if (typeof refreshReminders === 'function' && !refreshReminders.__chellehUiV2) {
      const originalRefresh = refreshReminders;
      const wrapped = function (...args) {
        const result = originalRefresh.apply(this, args);
        if (!(typeof notificationPlugin === 'function' && notificationPlugin())) checkWebHabitReminders();
        return result;
      };
      wrapped.__chellehUiV2 = true;
      refreshReminders = wrapped;
    }

    if (typeof exportBackup === 'function' && !exportBackup.__chellehUiV2) {
      const wrapped = function () {
        const payload = { app: 'chelleh', schemaVersion: 3, exportedAt: new Date().toISOString(), data: state, habitReminders: reminderPrefs };
        downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), `chelleh-backup-${dateKey()}.json`);
        showToast('فایل پشتیبان آماده شد.', 'success');
      };
      wrapped.__chellehUiV2 = true;
      exportBackup = wrapped;
    }

    if (typeof restoreBackup === 'function' && !restoreBackup.__chellehUiV2) {
      const wrapped = function (file) {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(reader.result);
            const incoming = parsed.data || parsed;
            if (!incoming || !Array.isArray(incoming.habits)) throw new Error('Invalid backup');
            if (!confirm('اطلاعات فعلی این دستگاه با اطلاعات فایل پشتیبان جایگزین شود؟ پیشنهاد می‌کنیم ابتدا از وضعیت فعلی هم پشتیبان بگیری.')) return;
            state = normalizeState(incoming);
            window.chellehLoadFailed = false;
            reminderPrefs = parsed.habitReminders && typeof parsed.habitReminders === 'object' ? parsed.habitReminders : {};
            persistObject(REMINDER_STORE_KEY, reminderPrefs);
            saveState();
            selectedChilla = 0;
            renderAll();
            setView('home');
            refreshReminders();
            showToast('بازیابی پشتیبان با موفقیت انجام شد.', 'success');
          } catch (_) {
            showToast('فایل انتخاب‌شده پشتیبان معتبر نیست.', 'error');
          }
        };
        reader.readAsText(file);
      };
      wrapped.__chellehUiV2 = true;
      restoreBackup = wrapped;
    }
  }

  function bindClearAll() {
    const button = $('clearAllButton');
    if (!button || button.dataset.chellehUiV2) return;
    button.dataset.chellehUiV2 = '1';
    button.addEventListener('click', event => {
      event.stopImmediatePropagation();
      if (!confirm('تمام عادت‌ها، تحلیل‌ها، یادآوری‌های اختصاصی و تاریخچه این دستگاه حذف شوند؟ این کار قابل بازگشت نیست. قبل از ادامه فایل پشتیبان بگیر.')) return;
      localStorage.removeItem(STORAGE_KEY);
      LEGACY_KEYS.forEach(key => localStorage.removeItem(key));
      localStorage.removeItem(REMINDER_STORE_KEY);
      localStorage.removeItem(REMINDER_FIRED_KEY);
      const nativeIds = JSON.parse(localStorage.getItem(NATIVE_IDS_KEY) || '[]');
      if (notificationPlugin() && nativeIds.length) notificationPlugin().cancel({notifications:nativeIds.map(id=>({id}))});
      localStorage.removeItem(NATIVE_IDS_KEY);
      localStorage.removeItem(NATIVE_SIGNATURE_KEY);
      reminderPrefs = {};
      webFired = {};
      window.chellehLoadFailed = false;
      state = defaultState();
      selectedChilla = 0;
      saveState();
      renderAll();
      setView('home');
      refreshReminders();
      showToast('اطلاعات این دستگاه پاک شد.', 'success');
    }, true);
  }

  function setup() {
    injectStyles();
    setupHabitChooser();
    jalaliDateControl();
    setupHabitReminderControls();
    bindClearAll();

    uiReady = true;
    wrapGlobalFunctions();
    updateDynamicUi();
    renderAll();
    refreshHabitReminders(true);
    if (reminderTimer) clearInterval(reminderTimer);
    lastUiWorkDay = typeof currentDayKey === 'function' ? currentDayKey() : '';
    reminderTimer = setInterval(() => {
      checkWebHabitReminders();
      const workDay = typeof currentDayKey === 'function' ? currentDayKey() : '';
      if (workDay && workDay !== lastUiWorkDay) {
        lastUiWorkDay = workDay;
        if (typeof renderAll === 'function') renderAll();
        else updateDynamicUi();
        refreshReminders();
      }
    }, 15000);
  }

  wrapGlobalFunctions();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup, { once: true });
  else setup();
})();
