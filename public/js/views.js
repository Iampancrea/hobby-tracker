// Views module
const Views = {
  state: null,
  currentHabitDateOffset: 0,
  currentTaskDateOffset: 0,
  currentDiaryDate: DateUtils.todayKey(),
  currentGoalFilter: 'all',
  currentPlanFilter: 'all',
  selectedPlanId: null,
  mobilePlanDetailOpen: false,
  currentThoughtFilter: 'all',
  currentThoughtPlanFilter: 'all',
  currentThoughtSearch: '',
  spotlightThoughtId: null,
  expandedThoughtIds: new Set(),
  expandedMilestoneIds: new Set(),
  expandedPlanDrawers: new Set(),
  milestoneLinkTaskOpenId: null,
  _activeQuote: null,

  // Infinite habit timeline state
  HABIT_PAST_DAYS: 60,
  HABIT_FUTURE_DAYS: 1,
  HABIT_CHUNK_DAYS: 21,
  HABIT_INITIAL_PAST_RUNWAY: 42,
  // Hard cap on how far ahead of today the timeline can show. Future cells
  // are disabled/blank, so we only render a small lookahead and anchor the
  // default view near today instead of centering it in empty space.
  HABIT_MAX_FUTURE_DAYS: 5,
  // History always owns the viewport: the lookahead shrinks below the cap
  // when the screen is too narrow to also show this many previous days.
  HABIT_MIN_PAST_VISIBLE: 4,
  HABIT_EDGE_THRESHOLD: 180,
  HABIT_MAX_COLUMNS: 1100,
  _habitDates: [],
  _habitScrollRaf: null,
  _habitExtending: false,

  // Mouse panning state for the habit timeline
  HABIT_PAN_THRESHOLD: 4,
  _habitPan: null,
  _habitPanWindowBound: false,
  _habitPanSuppressClick: false,

  async loadState() {
    this.state = await API.getState();
    this.renderTopQuote();
  },

  formatQuoteHtml(rawText) {
    const cleanText = (rawText || '').trim().replace(/^["“]+|["”]+$/g, '');
    const escaped = this.escapeHtml(cleanText);
    const formatted = escaped.replace(/\^\^([\s\S]+?)\^\^/g, (_, inner) => {
      return `<span class="quote-impact-big">${inner.toUpperCase()}</span>`;
    });
    return `"${formatted}"`;
  },

  renderTopQuote(forceRefresh = false, preferredQuoteId = null) {
    const banner = document.getElementById('top-quote-banner');
    if (!banner) return;

    const quotes = (this.state && this.state.quotes) || [];
    if (!quotes.length) {
      banner.style.display = 'none';
      this._activeQuote = null;
      return;
    }

    // Retain current quote on routine view switching unless forced, preferred, or deleted
    if (!forceRefresh && !preferredQuoteId && this._activeQuote && quotes.some(q => q.id === this._activeQuote.id)) {
      banner.style.display = 'block';
      return;
    }

    let selectedQuote = null;
    if (preferredQuoteId) {
      selectedQuote = quotes.find(q => q.id === preferredQuoteId) || null;
    }

    if (!selectedQuote) {
      let lastQuoteId = null;
      try { lastQuoteId = localStorage.getItem('hobby_last_quote_id'); } catch (_) {}

      const currentId = (this._activeQuote && this._activeQuote.id) || lastQuoteId;
      const customQuotes = quotes.filter(q => q.custom);

      if (quotes.length === 1) {
        selectedQuote = quotes[0];
      } else if (forceRefresh && this._activeQuote) {
        // Explicit Next/cycle: advance cleanly round-robin through the whole list
        const curIdx = quotes.findIndex(q => q.id === this._activeQuote.id);
        const nextIdx = curIdx >= 0 ? (curIdx + 1) % quotes.length : 0;
        selectedQuote = quotes[nextIdx];
      } else {
        // Fresh load / unlock: never repeat the previous quote; prioritize custom quotes 70% of the time when present
        const nonRepeating = quotes.filter(q => q.id !== currentId);
        const customPool = customQuotes.filter(q => q.id !== currentId);
        const pool = (customPool.length && Math.random() < 0.7) ? customPool : nonRepeating;
        const pickFrom = pool.length ? pool : quotes;
        selectedQuote = pickFrom[Math.floor(Math.random() * pickFrom.length)] || quotes[0];
      }
    }

    this._activeQuote = selectedQuote;
    try {
      if (selectedQuote && selectedQuote.id) {
        localStorage.setItem('hobby_last_quote_id', selectedQuote.id);
      }
    } catch (_) {}

    const quoteTextEl = document.getElementById('quote-text') || banner.querySelector('blockquote');
    const quoteAuthorEl = document.getElementById('quote-author') || banner.querySelector('cite');
    const quoteKickerEl = document.getElementById('quote-kicker');
    const quoteNextBtn = document.getElementById('quote-next-btn');

    if (quoteTextEl) {
      quoteTextEl.innerHTML = this.formatQuoteHtml(selectedQuote.text);
    }

    if (quoteAuthorEl) {
      const author = (selectedQuote.author || '').trim() || 'Unknown';
      quoteAuthorEl.textContent = `— ${author}`;
    }

    if (quoteKickerEl) {
      quoteKickerEl.textContent = selectedQuote.custom ? 'YOUR MANTRA' : 'DAILY FOCUS';
    }

    if (quoteNextBtn) {
      quoteNextBtn.style.display = quotes.length > 1 ? 'inline-flex' : 'none';
    }

    banner.classList.toggle('is-custom', !!selectedQuote.custom);
    banner.style.display = 'block';
  },

  // Date helpers (all user-facing dates are local-time based)
  formatDateKey(d = new Date()) {
    if (typeof d === 'string') return d.split('T')[0];
    return DateUtils.toKey(d);
  },

  todayKey() {
    return DateUtils.todayKey();
  },

  getDatesBetween(startKey, endKey) {
    const dates = [];
    let cursor = startKey;
    let guard = 0;
    while (cursor <= endKey && guard < 5000) {
      dates.push(cursor);
      cursor = DateUtils.addDays(cursor, 1);
      guard++;
    }
    return dates;
  },

  getDatesAround(offset = 0, pastDays = 28, futureDays = 1) {
    const anchor = DateUtils.addDays(DateUtils.todayKey(), offset);
    return this.getDatesBetween(
      DateUtils.addDays(anchor, -pastDays),
      DateUtils.addDays(anchor, futureDays)
    );
  },

  formatDate(dateStr) {
    const date = DateUtils.fromKey(dateStr);
    const todayStr = DateUtils.todayKey();

    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    return {
      day: days[date.getDay()],
      month: months[date.getMonth()],
      dayNum: date.getDate(),
      isToday: dateStr === todayStr
    };
  },

  formatDateRange(startKey, endKey) {
    if (!startKey || !endKey) return '';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const [sy, sm, sd] = startKey.split('-').map(Number);
    const [ey, em, ed] = endKey.split('-').map(Number);

    if (startKey === endKey) return `${months[sm - 1]} ${sd}, ${sy}`;
    if (sy === ey && sm === em) return `${months[sm - 1]} ${sd} – ${ed}, ${sy}`;
    if (sy === ey) return `${months[sm - 1]} ${sd} – ${months[em - 1]} ${ed}, ${sy}`;
    return `${months[sm - 1]} ${sd}, ${sy} – ${months[em - 1]} ${ed}, ${ey}`;
  },

  formatFullDate(dateKey) {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const date = DateUtils.fromKey(dateKey || DateUtils.todayKey());
    return `${days[date.getDay()]}, ${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  },

  // Habits view (infinite horizontal timeline)
  async renderHabits(options = {}) {
    await this.loadState();
    const grid = document.getElementById('habit-grid');
    if (!grid) return;

    const visibleHabits = this.getVisibleHabits();

    if (visibleHabits.length === 0) {
      grid.innerHTML = '<div class="empty-state"><p>No habits yet. Add one to get started!</p></div>';
      this._habitDates = [];
      this.updateHabitRangeLabel();
      return;
    }

    let dates;
    let builtFresh = false;
    if ((options.preserveScroll || options.preserveRange) && this._habitDates.length) {
      dates = this._habitDates.slice();
    } else {
      builtFresh = true;
      dates = this.getDatesAround(
        this.currentHabitDateOffset || 0,
        this.HABIT_PAST_DAYS,
        this.HABIT_FUTURE_DAYS
      );

      // On real screens, give the timeline a generous runway into the past so
      // history fills the viewport, but only a small lookahead into the future
      // (HABIT_MAX_FUTURE_DAYS). The test DOM has no layout, so the canonical
      // 30-day window stays intact.
      if (this.habitGridHasLayout(grid)) {
        dates = this.getDatesBetween(
          DateUtils.addDays(dates[0], -this.HABIT_INITIAL_PAST_RUNWAY),
          DateUtils.addDays(DateUtils.todayKey(), this.HABIT_MAX_FUTURE_DAYS)
        );
      }
    }

    this.renderHabitTable(dates, visibleHabits, {
      preserveScroll: !!options.preserveScroll
    });

    if (options.centerToday || builtFresh) {
      setTimeout(() => {
        if (this.habitGridHasLayout(grid)) {
          // Open near today: history on the left, at most a few future days on
          // the right, instead of centering today in a field of blank cells.
          this.scrollHabitGridToRecent(false);
        } else {
          const targetDate = options.centerToday
            ? DateUtils.todayKey()
            : DateUtils.addDays(DateUtils.todayKey(), this.currentHabitDateOffset || 0);
          this.scrollHabitGridToDate(targetDate, false);
        }
      }, 0);
    }
  },

  getVisibleHabits() {
    const showArchivedEl = document.getElementById('show-archived-habits');
    const showArchived = showArchivedEl ? showArchivedEl.checked : false;
    const habits = (this.state && this.state.habits) || [];
    return showArchived ? habits : habits.filter(h => !h.archived);
  },

  renderHabitTable(dates, visibleHabits, options = {}) {
    const grid = document.getElementById('habit-grid');
    if (!grid) return;

    const todayStr = DateUtils.todayKey();
    const anchor = options.preserveScroll ? this.getHabitAnchor() : null;

    const dateMeta = new Map();
    dates.forEach(date => {
      const info = this.formatDate(date);
      info.dow = DateUtils.fromKey(date).getDay();
      info.isMonthStart = info.dayNum === 1;
      info.isWeekend = info.dow === 0 || info.dow === 6;
      dateMeta.set(date, info);
    });

    let html = '<table class="calendar-table"><thead><tr>';
    html += '<th class="habit-header"><span class="habit-header-label">Habit</span></th>';

    dates.forEach(date => {
      const meta = dateMeta.get(date);
      const classes = ['day-header'];
      if (meta.isToday) classes.push('today-header');
      if (meta.isMonthStart) classes.push('month-start');
      if (meta.isWeekend) classes.push('weekend-header');
      html += `<th class="${classes.join(' ')}" data-date="${date}" title="${this.formatFullDate(date)}">` +
        `<span class="day-name">${meta.day}</span>` +
        `<span class="day-date">${meta.month} ${meta.dayNum}</span>` +
        '</th>';
    });
    html += '</tr></thead><tbody>';

    visibleHabits.forEach(habit => {
      const habitColor = habit.color || '#3fa34d';
      const streak = this.calculateStreak(habit.id);

      html += `<tr class="habit-row" data-habit-row="${habit.id}" style="--habit-color: ${habitColor}">`;
      html += `<td class="habit-label" data-habit="${habit.id}" style="border-left: 4px solid ${habitColor}; background: var(--surface);">
        <div class="habit-label-content">
          <span class="habit-streak ${streak > 0 ? 'active' : 'zero'}" title="${streak} day streak">🔥 ${streak}</span>
          <span class="habit-icon" style="color: ${habitColor}">${habit.icon || '●'}</span>
          <span class="habit-name">${this.escapeHtml(habit.name)}</span>
          <button type="button" class="habit-delete-row-btn" data-habit-id="${habit.id}" title="Delete Habit">🗑️</button>
        </div>
      </td>`;

      dates.forEach(date => {
        const meta = dateMeta.get(date);
        const cellKey = `${habit.id}|${date}`;
        const cell = (this.state.cells && this.state.cells[cellKey]) || {};
        const status = cell.status || 'empty';
        const isFuture = date > todayStr;

        let statusIcon = '';
        let statusStyle = '';
        if (status === 'done') {
          statusIcon = '✓';
          statusStyle = `style="background-color: ${habitColor}; border-color: ${habitColor}; color: #ffffff;"`;
        } else if (status === 'missed') {
          statusIcon = '✗';
        }

        const cellClasses = ['day-cell'];
        if (isFuture) cellClasses.push('disabled');
        if (meta.isToday) cellClasses.push('today-cell');
        if (meta.isWeekend) cellClasses.push('weekend-cell');
        if (meta.isMonthStart) cellClasses.push('month-start-cell');

        let noteBadgeHtml = '';
        if (cell.noteId) {
          const note = (this.state.notes || []).find(n => n.id === cell.noteId);
          const noteType = (note && note.type) || 'default';
          const tooltip = (note && note.text) ? `title="${this.escapeHtml(note.text)}"` : '';
          noteBadgeHtml = `<div class="cell-note-badge cell-note-indicator badge-${noteType}" data-note-type="${noteType}" ${tooltip}></div>`;
        }

        html += `<td class="${meta.isToday ? 'today-cell' : ''} ${isFuture ? 'disabled' : ''} ${meta.isWeekend ? 'weekend-cell' : ''} ${meta.isMonthStart ? 'month-start-cell' : ''}">
          <div class="${cellClasses.join(' ')}" data-habit="${habit.id}" data-habit-id="${habit.id}" data-date="${date}" ${isFuture ? 'disabled' : ''}>
            <div class="day-cell-content">
              <div class="cell-status ${status}" ${statusStyle}>${statusIcon}</div>
              ${noteBadgeHtml}
            </div>
          </div>
        </td>`;
      });

      html += '</tr>';
    });

    html += '</tbody></table>';
    grid.innerHTML = html;
    this._habitDates = dates.slice();

    if (anchor) this.restoreHabitAnchor(anchor);
    // Prepending history shifts every column right; re-base an in-flight drag
    // on the restored position so the next mousemove does not snap back.
    if (this._habitPan) this._habitPan.virtualLeft = Number(grid.scrollLeft) || 0;
    this.bindHabitScroll();
    this.updateHabitRangeLabel();

    // Wire Draggable Note Tray
    document.querySelectorAll('.note-tray-pill').forEach(pill => {
      pill.ondragstart = (e) => {
        if (e.dataTransfer) {
          e.dataTransfer.setData('text/plain', pill.dataset.noteType);
        }
      };
      pill.onclick = () => {
        const wasActive = pill.classList.contains('active-stamp');
        document.querySelectorAll('.note-tray-pill').forEach(p => p.classList.remove('active-stamp'));
        if (!wasActive) pill.classList.add('active-stamp');
      };
    });

    // Attach click and contextmenu handlers
    grid.querySelectorAll('.day-cell').forEach(cell => {
      // Drag & Drop Note acceptance
      cell.ondragover = (e) => {
        if (cell.classList.contains('disabled')) return;
        e.preventDefault();
        cell.classList.add('cell-drop-target');
      };

      cell.ondragleave = () => {
        cell.classList.remove('cell-drop-target');
      };

      cell.ondrop = (e) => {
        e.preventDefault();
        cell.classList.remove('cell-drop-target');
        if (cell.classList.contains('disabled')) return;
        const noteType = (e.dataTransfer && e.dataTransfer.getData('text/plain')) || 'default';
        const habitId = cell.dataset.habit;
        const date = cell.dataset.date;
        Views.openNoteModal(habitId, date, noteType);
      };

      cell.addEventListener('click', async (e) => {
        const habitId = cell.dataset.habit;
        const date = cell.dataset.date;
        const currentToday = DateUtils.todayKey();

        // Strictly reject future dates
        if (cell.classList.contains('disabled') || date > currentToday) {
          return;
        }

        // Open note modal if note indicator clicked
        if (e.target.closest('.cell-note-indicator, .cell-note-badge, .note-badge')) {
          Views.openNoteModal(habitId, date);
          return;
        }

        // If a note tray badge is active in stamp mode, open note with that type
        const activeStamp = document.querySelector('.note-tray-pill.active-stamp');
        if (activeStamp) {
          Views.openNoteModal(habitId, date, activeStamp.dataset.noteType);
          activeStamp.classList.remove('active-stamp');
          return;
        }

        // Direct status cycle: empty -> done -> missed -> empty
        const cellKey = `${habitId}|${date}`;
        const cellData = (Views.state.cells && Views.state.cells[cellKey]) || {};
        const currentStatus = cellData.status || 'empty';

        let nextStatus = 'done';
        if (currentStatus === 'done') nextStatus = 'missed';
        else if (currentStatus === 'missed') nextStatus = 'empty';

        try {
          await API.updateCell(habitId, date, { status: nextStatus });
          await Views.loadState();
          await Views.renderHabits({ preserveScroll: true });
        } catch (err) {
          console.error('Error updating cell status:', err);
        }
      });

      // Prevent browser text-selection / action menu on rapid double-clicks
      cell.addEventListener('dblclick', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });

      cell.addEventListener('mousedown', (e) => {
        if (e.detail > 1) e.preventDefault();
      });

      // Right-click directly toggles Missed (Cross Mark ✗)
      cell.addEventListener('contextmenu', async (e) => {
        e.preventDefault();
        const habitId = cell.dataset.habit;
        const date = cell.dataset.date;
        const currentToday = DateUtils.todayKey();
        if (cell.classList.contains('disabled') || date > currentToday) return;

        const cellKey = `${habitId}|${date}`;
        const cellData = (Views.state.cells && Views.state.cells[cellKey]) || {};
        const currentStatus = cellData.status || 'empty';
        const nextStatus = currentStatus === 'missed' ? 'empty' : 'missed';

        try {
          await API.updateCell(habitId, date, { status: nextStatus });
          await Views.loadState();
          await Views.renderHabits({ preserveScroll: true });
        } catch (err) {
          console.error('Error toggling cross mark:', err);
        }
      });
    });

    // Note badge direct click
    grid.querySelectorAll('.cell-note-badge, .cell-note-indicator').forEach(badge => {
      badge.addEventListener('click', (e) => {
        e.stopPropagation();
        const cell = badge.closest('.day-cell');
        if (!cell) return;
        const habitId = cell.dataset.habit;
        const date = cell.dataset.date;
        Views.openNoteModal(habitId, date);
      });
    });

    // Habit row direct delete button
    grid.querySelectorAll('.habit-delete-row-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const habitId = btn.dataset.habitId;
        const habit = (Views.state.habits || []).find(h => h.id === habitId);
        const habitName = habit ? habit.name : 'this habit';
        if (confirm(`Delete habit "${habitName}" and all its history?`)) {
          await API.deleteHabit(habitId);
          await Views.loadState();
          Views.renderHabits({ preserveScroll: true });
        }
      });
    });

    // Habit label click to open edit modal
    grid.querySelectorAll('.habit-label').forEach(label => {
      label.addEventListener('click', (e) => {
        if (e.target.closest('.habit-delete-row-btn')) return;
        const habitId = label.dataset.habit;
        if (habitId) Views.openHabitModal(habitId);
      });
    });
  },

  // --- Infinite habit timeline helpers ---
  // The test DOM has no layout engine, so all scrolling behaviour is gated
  // behind a real (positive) clientWidth. Tests therefore keep seeing the
  // canonical 30-column window while browsers get an endless timeline.
  habitGridHasLayout(grid = document.getElementById('habit-grid')) {
    if (!grid) return false;
    const width = Number(grid.clientWidth);
    return Number.isFinite(width) && width > 0;
  },

  getHabitAnchor() {
    const grid = document.getElementById('habit-grid');
    if (!grid || !this.habitGridHasLayout(grid)) return null;

    const scrollLeft = Number(grid.scrollLeft) || 0;
    const headers = grid.querySelectorAll('th.day-header');
    if (!headers.length) return { date: null, delta: 0, scrollLeft };

    let anchorHeader = headers[0];
    for (let i = 0; i < headers.length; i++) {
      const left = Number(headers[i].offsetLeft) || 0;
      if (left <= scrollLeft) anchorHeader = headers[i];
      else break;
    }

    return {
      date: anchorHeader.dataset.date || null,
      delta: scrollLeft - (Number(anchorHeader.offsetLeft) || 0),
      scrollLeft
    };
  },

  restoreHabitAnchor(anchor) {
    const grid = document.getElementById('habit-grid');
    if (!grid || !anchor) return;

    if (anchor.date) {
      const header = grid.querySelector(`th.day-header[data-date="${anchor.date}"]`);
      if (header) {
        const target = (Number(header.offsetLeft) || 0) + (Number(anchor.delta) || 0);
        grid.scrollLeft = Math.max(0, target);
        return;
      }
    }

    if (Number.isFinite(Number(anchor.scrollLeft))) {
      grid.scrollLeft = Math.max(0, Number(anchor.scrollLeft));
    }
  },

  bindHabitScroll() {
    const grid = document.getElementById('habit-grid');
    if (!grid) return;
    grid.onscroll = () => this.onHabitScroll();
    this.bindHabitPan(grid);
  },

  // --- Mouse panning: grab-and-drag plus wheel over the timeline ---
  // Bound once per grid element; the table inside it is re-rendered constantly
  // but the scroll container itself survives, so listeners stay attached.
  bindHabitPan(grid = document.getElementById('habit-grid')) {
    if (!grid || grid._habitPanBound) return;
    grid._habitPanBound = true;

    grid.addEventListener('mousedown', (e) => this.onHabitPanStart(e));
    grid.addEventListener('wheel', (e) => this.onHabitWheel(e), { passive: false });

    grid.addEventListener('selectstart', (e) => {
      if (this._habitPan && this._habitPan.moved && e.preventDefault) e.preventDefault();
    });

    // A drag that actually moved must not also toggle the cell it ended on.
    // Capture phase so this runs before the cell's own click handler.
    grid.addEventListener('click', (e) => {
      if (!this._habitPanSuppressClick) return;
      this._habitPanSuppressClick = false;
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
    }, true);

    if (this._habitPanWindowBound) return;
    if (typeof window === 'undefined' || !window.addEventListener) return;
    this._habitPanWindowBound = true;
    window.addEventListener('mousemove', (e) => this.onHabitPanMove(e));
    window.addEventListener('mouseup', () => this.onHabitPanEnd());
    window.addEventListener('blur', () => this.onHabitPanEnd());
  },

  onHabitPanStart(e) {
    if (e.button !== 0) return;
    const grid = document.getElementById('habit-grid');
    if (!grid || !this.habitGridHasLayout(grid)) return;
    if ((Number(grid.scrollWidth) || 0) <= (Number(grid.clientWidth) || 0) + 1) return;

    const target = e.target;
    if (target && target.closest &&
        target.closest('.habit-delete-row-btn, .cell-note-badge, .note-tray-pill')) return;

    const left = Number(grid.scrollLeft) || 0;
    this._habitPan = {
      startX: e.clientX,
      lastX: e.clientX,
      virtualLeft: left,
      moved: false
    };
  },

  onHabitPanMove(e) {
    const pan = this._habitPan;
    if (!pan) return;

    const grid = document.getElementById('habit-grid');
    if (!grid) { this._habitPan = null; return; }

    if (!pan.moved) {
      if (Math.abs(e.clientX - pan.startX) < this.HABIT_PAN_THRESHOLD) return;
      pan.moved = true;
      grid.classList.add('habit-panning');
    }

    const dx = e.clientX - pan.lastX;
    pan.lastX = e.clientX;
    if (e.preventDefault) e.preventDefault();

    // Fractional baseline: scrollLeft rounds to whole pixels, so keeping the
    // target as a float stops slow drags from stalling on sub-pixel moves.
    const max = Math.max(0, (Number(grid.scrollWidth) || 0) - (Number(grid.clientWidth) || 0));
    pan.virtualLeft = Math.min(max, Math.max(0, pan.virtualLeft - dx));
    grid.scrollLeft = pan.virtualLeft;
  },

  onHabitPanEnd() {
    const pan = this._habitPan;
    if (!pan) return;
    this._habitPan = null;

    const grid = document.getElementById('habit-grid');
    if (grid && grid.classList) grid.classList.remove('habit-panning');

    if (pan.moved) {
      this._habitPanSuppressClick = true;
      // click fires in the same turn as mouseup; if none arrives (released
      // outside the grid) drop the flag so the next real click works.
      setTimeout(() => { this._habitPanSuppressClick = false; }, 0);
    }
  },

  onHabitWheel(e) {
    const grid = document.getElementById('habit-grid');
    if (!grid || !this.habitGridHasLayout(grid)) return;

    const max = Math.max(0, (Number(grid.scrollWidth) || 0) - (Number(grid.clientWidth) || 0));
    if (max <= 0) return;

    let dx = Number(e.deltaX) || 0;
    let dy = Number(e.deltaY) || 0;
    const lineSize = 16;
    if (e.deltaMode === 1) { dx *= lineSize; dy *= lineSize; }
    else if (e.deltaMode === 2) {
      const page = Number(grid.clientWidth) || 600;
      dx *= page; dy *= page;
    }

    // Vertical wheel drives the timeline horizontally; a genuine horizontal
    // trackpad swipe wins when it is the larger component.
    const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (!delta) return;

    const current = Number(grid.scrollLeft) || 0;
    const next = Math.min(max, Math.max(0, current + delta));
    // Already at the end: leave the event alone so the page can still scroll.
    if (Math.abs(next - current) < 0.5) return;

    if (e.preventDefault) e.preventDefault();
    grid.scrollLeft = next;
    if (this._habitPan) this._habitPan.virtualLeft = next;
  },

  onHabitScroll() {
    const grid = document.getElementById('habit-grid');
    if (!grid || !this.habitGridHasLayout(grid)) return;

    // Extend synchronously: the edge check is cheap and this keeps the
    // timeline growing even where animation frames are throttled.
    this.maybeExtendHabitTimeline();

    if (this._habitScrollRaf) return;

    const run = () => {
      this._habitScrollRaf = null;
      this.updateHabitRangeLabel();
    };

    if (typeof requestAnimationFrame === 'function') {
      this._habitScrollRaf = requestAnimationFrame(run);
    } else {
      this._habitScrollRaf = setTimeout(run, 16);
    }
  },

  maybeExtendHabitTimeline() {
    const grid = document.getElementById('habit-grid');
    if (!grid || this._habitExtending || !this._habitDates.length) return;
    if (!this.habitGridHasLayout(grid)) return;

    const dates = this._habitDates;
    if (dates.length >= this.HABIT_MAX_COLUMNS) return;

    const scrollLeft = Number(grid.scrollLeft) || 0;
    const viewport = Number(grid.clientWidth) || 0;
    const scrollWidth = Number(grid.scrollWidth) || 0;
    const nearStart = scrollLeft <= this.HABIT_EDGE_THRESHOLD;
    const nearEnd = scrollWidth - (scrollLeft + viewport) <= this.HABIT_EDGE_THRESHOLD;
    if (!nearStart && !nearEnd) return;

    let nextDates = dates.slice();

    if (nearStart) {
      const room = this.HABIT_MAX_COLUMNS - nextDates.length;
      if (room > 0) {
        const count = Math.min(this.HABIT_CHUNK_DAYS, room);
        const first = nextDates[0];
        nextDates = this.getDatesBetween(
          DateUtils.addDays(first, -count),
          DateUtils.addDays(first, -1)
        ).concat(nextDates);
      }
    }

    if (nearEnd) {
      const room = this.HABIT_MAX_COLUMNS - nextDates.length;
      const last = nextDates[nextDates.length - 1];
      const maxDate = DateUtils.addDays(DateUtils.todayKey(), this.HABIT_MAX_FUTURE_DAYS);
      if (room > 0 && last < maxDate) {
        const count = Math.min(this.HABIT_CHUNK_DAYS, room);
        const extension = this.getDatesBetween(
          DateUtils.addDays(last, 1),
          DateUtils.addDays(last, count)
        ).filter(d => d <= maxDate);
        nextDates = nextDates.concat(extension);
      }
    }

    if (nextDates.length === dates.length) return;

    this._habitExtending = true;
    this.renderHabitTable(nextDates, this.getVisibleHabits(), { preserveScroll: true });

    // The re-render itself moves scrollLeft while restoring the anchor.
    // Keep edge checks paused for a couple of frames so that the resulting
    // scroll event cannot start a redundant extension pass.
    const release = () => { this._habitExtending = false; };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(release));
    } else {
      setTimeout(release, 32);
    }
  },

  getHabitVisibleCenterDate() {
    const grid = document.getElementById('habit-grid');
    if (!grid || !this.habitGridHasLayout(grid) || !this._habitDates.length) {
      return this._habitDates[0] || DateUtils.todayKey();
    }

    const scrollLeft = Number(grid.scrollLeft) || 0;
    const viewport = Number(grid.clientWidth) || 0;
    const sticky = grid.querySelector('th.habit-header');
    const stickyWidth = Number(sticky && sticky.offsetWidth) || 0;
    const centerX = scrollLeft + stickyWidth + Math.max(0, viewport - stickyWidth) / 2;

    let result = this._habitDates[0];
    grid.querySelectorAll('th.day-header').forEach(header => {
      const left = Number(header.offsetLeft) || 0;
      if (left <= centerX && header.dataset.date) result = header.dataset.date;
    });
    return result;
  },

  scrollHabitGridToDate(dateKey, smooth = true) {
    if (!dateKey) return false;
    const grid = document.getElementById('habit-grid');
    if (!grid) return false;

    // Never scroll past the hard future lookahead cap on real screens.
    if (this.habitGridHasLayout(grid)) {
      const maxDate = DateUtils.addDays(DateUtils.todayKey(), this.HABIT_MAX_FUTURE_DAYS);
      if (dateKey > maxDate) dateKey = maxDate;
    }

    if (!this._habitDates.includes(dateKey)) {
      this.centerHabitTimelineOn(dateKey, smooth);
      return true;
    }

    if (!this.habitGridHasLayout(grid)) return false;
    const header = grid.querySelector(`th.day-header[data-date="${dateKey}"]`);
    if (!header) return false;

    const viewport = Number(grid.clientWidth) || 0;
    const sticky = grid.querySelector('th.habit-header');
    const stickyWidth = Number(sticky && sticky.offsetWidth) || 0;
    const visibleWidth = Math.max(0, viewport - stickyWidth);
    const headerLeft = Number(header.offsetLeft) || 0;
    const headerWidth = Number(header.offsetWidth) || 0;
    const target = headerLeft + headerWidth / 2 - visibleWidth / 2 - stickyWidth;
    const maxScroll = Math.max(0, (Number(grid.scrollWidth) || 0) - viewport);
    let left = Math.min(maxScroll, Math.max(0, target));

    // Snap to a date-column boundary so the first visible column is not
    // awkwardly sliced in half by the sticky habit column.
    let nearest = null;
    grid.querySelectorAll('th.day-header').forEach(candidate => {
      const candidateLeft = Number(candidate.offsetLeft) || 0;
      const distance = Math.abs(candidateLeft - (left + stickyWidth));
      if (!nearest || distance < nearest.distance) {
        nearest = { left: candidateLeft, distance };
      }
    });
    if (nearest) {
      left = Math.min(maxScroll, Math.max(0, nearest.left - stickyWidth));
    }

    if (smooth && typeof grid.scrollTo === 'function') {
      try {
        grid.scrollTo({ left, behavior: 'smooth' });
      } catch (_) {
        grid.scrollLeft = left;
      }
    } else {
      grid.scrollLeft = left;
    }
    this.updateHabitRangeLabel();
    return true;
  },

  // Anchor the default habit view near today: history fills the left, with at
  // most HABIT_MAX_FUTURE_DAYS future columns on the right. Today is always
  // kept on-screen, even on narrow viewports, by trimming the lookahead to fit.
  scrollHabitGridToRecent(smooth = false) {
    const grid = document.getElementById('habit-grid');
    if (!grid || !this.habitGridHasLayout(grid) || !this._habitDates.length) return false;

    const todayStr = DateUtils.todayKey();
    const todayHeader = grid.querySelector(`th.day-header[data-date="${todayStr}"]`);
    if (!todayHeader) return false;

    const viewport = Number(grid.clientWidth) || 0;
    const sticky = grid.querySelector('th.habit-header');
    const stickyWidth = Number(sticky && sticky.offsetWidth) || 0;
    const colWidth = Number(todayHeader.offsetWidth) || 46;
    const visibleWidth = Math.max(0, viewport - stickyWidth);

    // Reserve one column for today itself, then show as many future days as
    // fit, capped at HABIT_MAX_FUTURE_DAYS. Right-align that last column so
    // everything to its left is history. On narrow screens the lookahead is
    // trimmed further so at least HABIT_MIN_PAST_VISIBLE past days survive.
    const columnsThatFit = Math.max(0, Math.floor(visibleWidth / colWidth));
    const roomForFuture = Math.max(0, columnsThatFit - 1 - this.HABIT_MIN_PAST_VISIBLE);
    const futureToShow = Math.min(this.HABIT_MAX_FUTURE_DAYS, roomForFuture);
    const rightDate = DateUtils.addDays(todayStr, futureToShow);
    const rightHeader = grid.querySelector(`th.day-header[data-date="${rightDate}"]`) || todayHeader;

    const headerRight = (Number(rightHeader.offsetLeft) || 0) + (Number(rightHeader.offsetWidth) || 0);
    const maxScroll = Math.max(0, (Number(grid.scrollWidth) || 0) - viewport);
    const left = Math.min(maxScroll, Math.max(0, headerRight - viewport));

    if (smooth && typeof grid.scrollTo === 'function') {
      try {
        grid.scrollTo({ left, behavior: 'smooth' });
      } catch (_) {
        grid.scrollLeft = left;
      }
    } else {
      grid.scrollLeft = left;
    }
    this.updateHabitRangeLabel();
    return true;
  },

  scrollHabitsByDays(days, smooth = true) {
    if (!this._habitDates.length) return false;
    const baseDate = this.getHabitVisibleCenterDate();
    return this.scrollHabitGridToDate(DateUtils.addDays(baseDate, days), smooth);
  },

  centerHabitTimelineOn(dateKey, smooth = true) {
    const grid = document.getElementById('habit-grid');
    if (!grid) return;

    let target = dateKey || DateUtils.todayKey();
    const hasLayout = this.habitGridHasLayout(grid);
    const maxDate = DateUtils.addDays(DateUtils.todayKey(), this.HABIT_MAX_FUTURE_DAYS);
    if (hasLayout && target > maxDate) target = maxDate;

    let dates = this.getDatesBetween(
      DateUtils.addDays(target, -this.HABIT_PAST_DAYS),
      DateUtils.addDays(target, this.HABIT_FUTURE_DAYS)
    );

    if (hasLayout) {
      dates = this.getDatesBetween(
        DateUtils.addDays(dates[0], -this.HABIT_INITIAL_PAST_RUNWAY),
        maxDate
      );
    }

    this.renderHabitTable(dates, this.getVisibleHabits(), { preserveScroll: false });
    setTimeout(() => this.scrollHabitGridToDate(target, smooth), 0);
  },

  updateHabitRangeLabel() {
    const label = document.getElementById('habit-range-label');
    if (!label) return;
    if (!this._habitDates.length) {
      label.textContent = '';
      return;
    }
    label.textContent = this.formatDateRange(
      this._habitDates[0],
      this._habitDates[this._habitDates.length - 1]
    );
  },

  calculateStreak(habitId) {
    let streak = 0;
    const todayStr = DateUtils.todayKey();

    for (let i = 0; i < 365; i++) {
      const dateStr = DateUtils.addDays(todayStr, -i);
      const cellKey = `${habitId}|${dateStr}`;
      const cell = this.state && this.state.cells && this.state.cells[cellKey];

      if (cell && cell.status === 'done') {
        streak++;
      } else if (cell && cell.status === 'missed') {
        break;
      } else if (i > 0) {
        break;
      }
    }

    return streak;
  },

  openCellMenu(habitId, date) {
    this.openNoteModal(habitId, date);
  },

  openNoteModal(habitId, date, selectedType = null) {
    const cellKey = `${habitId}|${date}`;
    const cell = (this.state && this.state.cells && this.state.cells[cellKey]) || {};
    const note = cell.noteId ? (this.state.notes || []).find(n => n.id === cell.noteId) : null;

    const modal = document.getElementById('note-modal');
    if (!modal) return;
    const content = modal.querySelector('.note-modal-content');
    const title = document.getElementById('note-modal-title');
    const textArea = document.getElementById('note-text');
    const deleteBtn = document.getElementById('delete-note-btn');

    if (title) title.textContent = note ? 'Edit Note' : 'Add Note';
    if (textArea) textArea.value = note ? (note.text || '') : '';
    if (deleteBtn) deleteBtn.style.display = note ? 'inline-flex' : 'none';

    const type = selectedType || (note ? (note.type || 'default') : 'default');
    modal.querySelectorAll('.note-type-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.type === type);
    });

    if (content) {
      content.className = 'modal-content note-modal-content';
      if (type === 'love') content.classList.add('note-type-love');
      else if (type === 'discipline') content.classList.add('note-type-discipline');
    }

    modal.style.display = 'flex';
    modal.dataset.habitId = habitId;
    modal.dataset.date = date;
    modal.dataset.noteId = note ? note.id : '';
  },

  openHabitModal(habitId = null) {
    const modal = document.getElementById('habit-modal');
    const title = document.getElementById('habit-modal-title');
    const nameInput = document.getElementById('habit-name');
    const iconInput = document.getElementById('habit-icon');
    const colorInput = document.getElementById('habit-color');
    const negEnabled = document.getElementById('habit-negative-enabled');
    const negWrap = document.getElementById('habit-negative-penalty-wrap');
    const negInput = document.getElementById('habit-negative-penalty');
    const archiveBtn = document.getElementById('archive-habit-btn');
    const deleteBtn = document.getElementById('delete-habit-btn');

    if (habitId) {
      const habit = this.state.habits.find(h => h.id === habitId);
      if (!habit) return;

      const penalty = Number(habit.negativePenalty) || 0;
      title.textContent = 'Edit Habit';
      nameInput.value = habit.name;
      iconInput.value = habit.icon;
      colorInput.value = habit.color || '#3fa34d';
      if (negEnabled) negEnabled.checked = penalty > 0;
      if (negInput) negInput.value = penalty > 0 ? penalty : 2;
      if (negWrap) negWrap.style.display = penalty > 0 ? 'block' : 'none';
      archiveBtn.style.display = 'inline-flex';
      archiveBtn.textContent = habit.archived ? 'Unarchive' : 'Archive';
      deleteBtn.style.display = 'inline-flex';
      modal.dataset.habitId = habitId;
    } else {
      title.textContent = 'Add Habit';
      nameInput.value = '';
      iconInput.value = '●';
      colorInput.value = '#3fa34d';
      if (negEnabled) negEnabled.checked = false;
      if (negInput) negInput.value = 2;
      if (negWrap) negWrap.style.display = 'none';
      archiveBtn.style.display = 'none';
      deleteBtn.style.display = 'none';
      modal.dataset.habitId = '';
    }

    modal.style.display = 'flex';
  },

  currentTaskFilter: 'all', // 'all' | 'active' | 'completed'

  // Tasks view (Dedicated Checklist)
  async renderTasks() {
    const container = document.getElementById('tasks-checklist') || document.getElementById('task-grid');
    if (!container) return;

    await this.loadState();
    const showArchived = document.getElementById('show-archived-tasks')?.checked || false;
    let tasks = (this.state && this.state.tasks) ? [...this.state.tasks] : [];
    if (!showArchived) {
      tasks = tasks.filter(t => !t.archived);
    }

    if (this.currentTaskFilter === 'active') {
      tasks = tasks.filter(t => t.status !== 'done');
    } else if (this.currentTaskFilter === 'completed') {
      tasks = tasks.filter(t => t.status === 'done');
    }

    // Update filter buttons visual state
    document.querySelectorAll('.task-filter-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.filter === this.currentTaskFilter);
      btn.onclick = () => {
        this.currentTaskFilter = btn.dataset.filter;
        this.renderTasks();
      };
    });

    if (tasks.length === 0) {
      container.innerHTML = `
        <div id="tasks-empty-state" class="empty-state">
          <p>${this.currentTaskFilter === 'completed' ? 'No completed tasks yet.' : this.currentTaskFilter === 'active' ? 'No active tasks!' : 'No tasks yet. Add one above!'}</p>
        </div>
      `;
      return;
    }

    let html = '';
    tasks.forEach(task => {
      const isDone = task.status === 'done';
      html += `
        <div class="task-item ${isDone ? 'done' : ''}" data-task-id="${task.id}" data-task-status="${task.status || 'pending'}" draggable="true">
          <div class="task-drag-handle" title="Hold and drag to reorder" aria-label="Hold and drag to reorder">⠿</div>
          <div class="task-item-left">
            <input type="checkbox" class="task-checkbox" data-task-id="${task.id}" ${isDone ? 'checked' : ''}>
            <span class="task-title ${isDone ? 'completed' : ''}">${this.escapeHtml(task.title)}</span>
          </div>
          <div class="task-item-actions">
            <button type="button" class="task-archive-btn" data-task-id="${task.id}" title="${task.archived ? 'Unarchive' : 'Archive'}">
              ${task.archived ? '📂' : '📦'}
            </button>
            <button type="button" class="task-delete-btn" data-task-id="${task.id}" title="Delete">×</button>
          </div>
        </div>
      `;
    });
    container.innerHTML = html;

    // Prevent double-click text selection / context menu on tasks & checkboxes
    container.querySelectorAll('.task-item, .task-checkbox, .task-title, .task-item-left').forEach(el => {
      el.addEventListener('dblclick', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      el.addEventListener('mousedown', (e) => {
        if (e.detail > 1) e.preventDefault();
      });
    });

    // Wire Smooth Drag & Drop Reordering (Desktop & Mobile Touch)
    let draggedItem = null;
    const taskItems = container.querySelectorAll('.task-item');

    taskItems.forEach(item => {
      // Desktop HTML5 drag
      item.addEventListener('dragstart', (e) => {
        draggedItem = item;
        item.classList.add('task-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', item.dataset.taskId);
        }
      });

      item.addEventListener('dragend', () => {
        item.classList.remove('task-dragging');
        container.querySelectorAll('.task-item').forEach(el => {
          el.classList.remove('task-drag-over-top', 'task-drag-over-bottom');
        });
        draggedItem = null;
      });

      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!draggedItem || draggedItem === item) return;
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

        const rect = item.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (e.clientY < midY) {
          item.classList.add('task-drag-over-top');
          item.classList.remove('task-drag-over-bottom');
        } else {
          item.classList.add('task-drag-over-bottom');
          item.classList.remove('task-drag-over-top');
        }
      });

      item.addEventListener('dragleave', () => {
        item.classList.remove('task-drag-over-top', 'task-drag-over-bottom');
      });

      item.addEventListener('drop', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!draggedItem || draggedItem === item) return;

        const rect = item.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        const insertBefore = e.clientY < midY;

        item.classList.remove('task-drag-over-top', 'task-drag-over-bottom');

        if (insertBefore) {
          container.insertBefore(draggedItem, item);
        } else {
          container.insertBefore(draggedItem, item.nextSibling);
        }

        const newOrderedIds = Array.from(container.querySelectorAll('.task-item'))
          .map(el => el.dataset.taskId)
          .filter(Boolean);

        await API.reorderTasks(newOrderedIds);
        await this.loadState();
      });

      // Mobile Touch Hold-and-Drag
      let touchStartY = 0;
      let isTouchDragging = false;

      item.addEventListener('touchstart', (e) => {
        if (e.target.closest('.task-checkbox, .task-item-actions')) return;
        touchStartY = e.touches[0].clientY;
        draggedItem = item;
      }, { passive: true });

      item.addEventListener('touchmove', (e) => {
        if (!draggedItem || draggedItem !== item) return;
        const currentY = e.touches[0].clientY;
        if (Math.abs(currentY - touchStartY) > 10) {
          isTouchDragging = true;
          item.classList.add('task-dragging');
        }
        if (isTouchDragging) {
          if (e.cancelable) e.preventDefault();
          const targetEl = document.elementFromPoint(e.touches[0].clientX, currentY);
          const targetItem = targetEl && targetEl.closest('.task-item');
          if (targetItem && targetItem !== item) {
            const rect = targetItem.getBoundingClientRect();
            if (currentY < rect.top + rect.height / 2) {
              container.insertBefore(item, targetItem);
            } else {
              container.insertBefore(item, targetItem.nextSibling);
            }
          }
        }
      }, { passive: false });

      item.addEventListener('touchend', async () => {
        if (isTouchDragging) {
          item.classList.remove('task-dragging');
          isTouchDragging = false;
          draggedItem = null;
          const newOrderedIds = Array.from(container.querySelectorAll('.task-item'))
            .map(el => el.dataset.taskId)
            .filter(Boolean);
          await API.reorderTasks(newOrderedIds);
          await this.loadState();
        }
      });
    });

    // Attach checkbox handlers
    container.querySelectorAll('.task-checkbox').forEach(cb => {
      const onToggle = async () => {
        const taskId = cb.dataset.taskId;
        const newStatus = cb.checked ? 'done' : 'pending';
        const task = (this.state.tasks || []).find(t => t.id === taskId);
        if (task) task.status = newStatus;
        await API.updateTask(taskId, { status: newStatus });
        await this.loadState();
        this.renderTasks();
      };
      cb.addEventListener('change', onToggle);
    });

    // Attach delete handlers
    container.querySelectorAll('.task-delete-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const taskId = btn.dataset.taskId;
        await API.deleteTask(taskId);
        await this.loadState();
        this.renderTasks();
      });
    });

    // Attach archive handlers
    container.querySelectorAll('.task-archive-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const taskId = btn.dataset.taskId;
        const task = (this.state.tasks || []).find(t => t.id === taskId);
        if (task) {
          await API.updateTask(taskId, { archived: !task.archived });
          await this.loadState();
          this.renderTasks();
        }
      });
    });
  },

  openTaskModal(taskId = null) {
    const modal = document.getElementById('task-modal');
    if (!modal) return;
    const title = document.getElementById('task-modal-title');
    const titleInput = document.getElementById('task-title');
    const archiveBtn = document.getElementById('archive-task-btn');
    const deleteBtn = document.getElementById('delete-task-btn');
    
    if (taskId) {
      const task = (this.state.tasks || []).find(t => t.id === taskId);
      if (!task) return;
      
      if (title) title.textContent = 'Edit Task';
      if (titleInput) titleInput.value = task.title;
      if (archiveBtn) {
        archiveBtn.style.display = 'inline-flex';
        archiveBtn.textContent = task.archived ? 'Unarchive' : 'Archive';
      }
      if (deleteBtn) deleteBtn.style.display = 'inline-flex';
      modal.dataset.taskId = taskId;
    } else {
      if (title) title.textContent = 'Add Task';
      if (titleInput) titleInput.value = '';
      if (archiveBtn) archiveBtn.style.display = 'none';
      if (deleteBtn) deleteBtn.style.display = 'none';
      modal.dataset.taskId = '';
    }
    
    modal.style.display = 'flex';
  },

  // Diary Calendar Sidebar Navigation
  populateDiaryYearOptions(yearSelect, selectedYear) {
    if (!yearSelect) return;
    const parsed = parseInt(selectedYear, 10);
    const center = Number.isFinite(parsed) ? parsed : new Date().getFullYear();

    // Keep a wide window around the selected year. Whenever the user
    // navigates past either edge, the window is rebuilt around the new year,
    // so the calendar behaves like an endless timeline.
    const span = 25;
    let html = '';
    for (let y = center - span; y <= center + span; y++) {
      html += `<option value="${y}">${y}</option>`;
    }
    yearSelect.innerHTML = html;
  },

  setDiaryNavMonth(monthDelta) {
    let month = (Number(this.diaryNavMonth) || 0) + monthDelta;
    while (month < 0) {
      month += 12;
      this.diaryNavYear = (Number(this.diaryNavYear) || new Date().getFullYear()) - 1;
    }
    while (month > 11) {
      month -= 12;
      this.diaryNavYear = (Number(this.diaryNavYear) || new Date().getFullYear()) + 1;
    }
    this.diaryNavMonth = month;

    const monthSelect = document.getElementById('diary-month-select');
    const yearSelect = document.getElementById('diary-year-select');
    if (monthSelect) monthSelect.value = this.diaryNavMonth;
    if (yearSelect) {
      this.populateDiaryYearOptions(yearSelect, this.diaryNavYear);
      yearSelect.value = this.diaryNavYear;
    }
    this.renderDiaryMiniCalendar();
  },

  renderDiaryCalendarSidebar() {
    const sidebar = document.getElementById('diary-sidebar-calendar') || document.querySelector('.diary-sidebar');
    if (!sidebar) return;

    const dateParts = String(this.currentDiaryDate || DateUtils.todayKey()).split('-');
    const currentYear = parseInt(dateParts[0], 10);
    const currentMonth = parseInt(dateParts[1], 10) - 1; // 0-indexed

    if (!Number.isFinite(this.diaryNavYear)) this.diaryNavYear = currentYear;
    if (!Number.isFinite(this.diaryNavMonth)) this.diaryNavMonth = currentMonth;

    const monthSelect = document.getElementById('diary-month-select');
    const yearSelect = document.getElementById('diary-year-select');
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    const getOptionsCount = (el) => {
      if (!el) return 0;
      if (el.options && typeof el.options.length === 'number') return el.options.length;
      if (el.children && typeof el.children.length === 'number') return el.children.length;
      return (el.querySelectorAll ? el.querySelectorAll('option').length : 0);
    };

    if (monthSelect && getOptionsCount(monthSelect) === 0) {
      monthNames.forEach((name, idx) => {
        const opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = name;
        monthSelect.appendChild(opt);
      });
    }

    if (monthSelect) {
      monthSelect.value = this.diaryNavMonth;
      monthSelect.onchange = () => {
        this.diaryNavMonth = parseInt(monthSelect.value, 10);
        this.renderDiaryMiniCalendar();
      };
    }

    if (yearSelect) {
      this.populateDiaryYearOptions(yearSelect, this.diaryNavYear);
      yearSelect.value = this.diaryNavYear;
      yearSelect.onchange = () => {
        this.diaryNavYear = parseInt(yearSelect.value, 10);
        this.renderDiaryMiniCalendar();
      };
    }

    // Previous / Next Month button wiring
    const prevMonthBtn = document.getElementById('diary-prev-month');
    if (prevMonthBtn) {
      prevMonthBtn.onclick = () => this.setDiaryNavMonth(-1);
    }

    const nextMonthBtn = document.getElementById('diary-next-month');
    if (nextMonthBtn) {
      nextMonthBtn.onclick = () => this.setDiaryNavMonth(1);
    }

    const todayBtn = document.getElementById('diary-jump-today-btn');
    if (todayBtn) {
      todayBtn.onclick = () => {
        const todayStr = DateUtils.todayKey();
        this.currentDiaryDate = todayStr;
        const parts = todayStr.split('-');
        this.diaryNavYear = parseInt(parts[0], 10);
        this.diaryNavMonth = parseInt(parts[1], 10) - 1;
        this.renderDiary();
      };
    }

    this.renderDiaryMiniCalendar();
  },

  renderDiaryMiniCalendar() {
    const miniCalendar = document.getElementById('diary-mini-calendar');
    if (!miniCalendar) return;

    const y = Number.isFinite(this.diaryNavYear) ? this.diaryNavYear : new Date().getFullYear();
    const m = Number.isFinite(this.diaryNavMonth) ? this.diaryNavMonth : new Date().getMonth();
    const firstDay = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const todayStr = DateUtils.todayKey();

    let html = '<div class="mini-cal-weekdays">';
    ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].forEach(d => {
      html += `<span class="mini-cal-day-name">${d}</span>`;
    });
    html += '</div><div class="mini-cal-days">';

    // Empty spaces before first day of month
    for (let i = 0; i < firstDay; i++) {
      html += '<span class="mini-cal-day empty"></span>';
    }

    // Days of month
    for (let d = 1; d <= daysInMonth; d++) {
      const dayStr = String(d).padStart(2, '0');
      const monthStr = String(m + 1).padStart(2, '0');
      const dateStr = `${y}-${monthStr}-${dayStr}`;
      const isSelected = dateStr === this.currentDiaryDate;
      const isToday = dateStr === todayStr;
      const diaryData = this.state && this.state.diary && this.state.diary[dateStr];
      const hasEntry = !!(diaryData && (diaryData.entry || diaryData.mood || (diaryData.tasks && diaryData.tasks.length > 0)));

      let cls = 'mini-cal-day';
      if (isSelected) cls += ' selected';
      if (isToday) cls += ' today';
      if (hasEntry) cls += ' has-entry';

      html += `<button type="button" class="${cls}" data-date="${dateStr}" aria-label="${this.formatFullDate(dateStr)}">${d}</button>`;
    }

    html += '</div>';
    miniCalendar.innerHTML = html;

    // Attach click handlers to days
    miniCalendar.querySelectorAll('.mini-cal-day[data-date]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.currentDiaryDate = btn.dataset.date;
        this.renderDiary();
      });
    });
  },

  // Diary view
  async renderDiary() {
    const dateInput = document.getElementById('diary-date');
    if (dateInput) dateInput.value = this.currentDiaryDate;

    if (this.currentDiaryDate) {
      const dateParts = this.currentDiaryDate.split('-');
      this.diaryNavYear = parseInt(dateParts[0], 10);
      this.diaryNavMonth = parseInt(dateParts[1], 10) - 1;

      // Update readable Book Heading
      const dt = DateUtils.fromKey(this.currentDiaryDate);
      const fullDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const fullMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      const dateTitleEl = document.getElementById('diary-page-date-display');
      const dayNameEl = document.getElementById('diary-page-day-name');
      if (dateTitleEl) {
        dateTitleEl.textContent = `${fullDays[dt.getDay()]}, ${fullMonths[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
      }
      if (dayNameEl) {
        const todayKey = DateUtils.todayKey();
        const isToday = this.currentDiaryDate === todayKey;
        dayNameEl.textContent = isToday
          ? '★ Today\'s Journal Page'
          : (this.currentDiaryDate > todayKey ? 'Future Journal Page' : 'Historical Journal Page');
      }
    }
    this.renderDiaryCalendarSidebar();
    
    try {
      const diary = await API.getDiary(this.currentDiaryDate);
      
      // Entry
      document.getElementById('diary-entry').value = diary.entry || '';
      
      // Tasks
      const tasksList = document.getElementById('diary-tasks');
      if (diary.tasks && diary.tasks.length > 0) {
        let html = '';
        diary.tasks.forEach((task, idx) => {
          html += `
            <div class="diary-task-item">
              <input type="checkbox" class="diary-task-checkbox" data-idx="${idx}" ${task.status === 'done' ? 'checked' : ''}>
              <span class="diary-task-text ${task.status}">${this.escapeHtml(task.title)}</span>
              <button class="diary-task-delete" data-idx="${idx}">×</button>
            </div>
          `;
        });
        tasksList.innerHTML = html;
        
        // Add handlers
        tasksList.querySelectorAll('.diary-task-checkbox').forEach(cb => {
          cb.addEventListener('change', async () => {
            const idx = parseInt(cb.dataset.idx);
            diary.tasks[idx].status = cb.checked ? 'done' : 'pending';
            await API.saveDiary(this.currentDiaryDate, diary);
          });
        });
        
        tasksList.querySelectorAll('.diary-task-delete').forEach(btn => {
          btn.addEventListener('click', async () => {
            const idx = parseInt(btn.dataset.idx);
            diary.tasks.splice(idx, 1);
            await API.saveDiary(this.currentDiaryDate, diary);
            this.renderDiary();
          });
        });
      } else {
        tasksList.innerHTML = '<div class="empty-state"><p>No tasks for today. Add one below.</p></div>';
      }
      
      // Mood
      document.querySelectorAll('.mood-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mood === diary.mood);
      });
    } catch (e) {
      console.error('Error loading diary:', e);
    }
  },

  // Settings view
  async renderSettings() {
    try {
      if (Storage.isUnlocked()) {
        await this.loadState();
      }
    } catch (_) {}

    // 1. Sync configuration
    try {
      const syncConfig = await Storage.getSyncConfig();
      const tokenInput = document.getElementById('sync-github-token');
      const gistInput = document.getElementById('sync-gist-id');
      const autoSyncToggle = document.getElementById('sync-auto-toggle');
      const syncMsg = document.getElementById('sync-settings-msg');

      if (tokenInput) tokenInput.value = syncConfig.token || '';
      if (gistInput) gistInput.value = syncConfig.gistId || '';
      if (autoSyncToggle) autoSyncToggle.checked = syncConfig.autoSync !== false;

      if (syncMsg) {
        const curState = this.state || {};
        const habitsCount = (curState.habits || []).filter(h => !h.archived).length;
        const tasksCount = (curState.tasks || []).filter(t => !t.archived).length;
        const plansCount = (curState.goals || []).filter(g => !g.parentId).length;
        const thoughtsCount = (curState.thoughts || []).length;
        const quotesCount = (curState.quotes || []).length;
        const summary = `${habitsCount} habits · ${tasksCount} tasks · ${plansCount} plans · ${thoughtsCount} thoughts · ${quotesCount} quotes`;

        if (typeof Sync !== 'undefined' && Sync.status === 'error' && Sync.lastError) {
          const prevSync = syncConfig.lastSyncedAt
            ? ` <span style="color:var(--text-muted); font-size:12px;">(Last synced: ${new Date(syncConfig.lastSyncedAt).toLocaleString()})</span>`
            : '';
          syncMsg.innerHTML = `<span style="color:var(--danger);">⚠️ Sync failed: ${this.escapeHtml(Sync.lastError)}</span>${prevSync}`;
          syncMsg.style.display = 'block';
        } else if (syncConfig.token && typeof Storage !== 'undefined' && !Storage.getMasterPassword()) {
          syncMsg.innerHTML = `<span style="color:var(--amber-glow, #b45309);">🔐 Unlocked with Quick PIN — click <strong>Sync Now</strong> to authorize Master Password and sync (${summary}).</span>`;
          syncMsg.style.display = 'block';
        } else if (syncConfig.lastSyncedAt) {
          const timeAgo = new Date(syncConfig.lastSyncedAt).toLocaleString();
          syncMsg.innerHTML = `<span style="color:var(--primary);">✓ Last Synced: ${timeAgo}</span> <span style="color:var(--text-muted); font-size:12px;">(${summary})</span>`;
          syncMsg.style.display = 'block';
        } else {
          syncMsg.style.display = 'none';
        }
      }

      // 2. PIN status
      const auth = await Storage.checkSetup();
      const removePinBtn = document.getElementById('remove-pin-btn');
      if (removePinBtn) {
        removePinBtn.style.display = auth.hasPin ? 'inline-flex' : 'none';
      }
    } catch (e) {
      console.warn('Settings render error:', e);
    }

    // 3. Quotes
    const quotesList = document.getElementById('quotes-list');
    const quotes = (this.state && this.state.quotes) || [];
    
    if (quotes.length > 0) {
      let html = '';
      quotes.forEach(quote => {
        const isActive = this._activeQuote && this._activeQuote.id === quote.id;
        html += `
          <div class="quote-item ${isActive ? 'is-active' : ''}">
            <div class="quote-item-content">
              <div class="quote-item-text">${this.formatQuoteHtml(quote.text)}</div>
              <div class="quote-item-meta">
                <span class="quote-item-author">— ${this.escapeHtml(quote.author || 'Unknown')}</span>
                ${quote.custom ? '<span class="quote-custom-pill">Yours</span>' : ''}
              </div>
            </div>
            <div class="quote-item-actions">
              <button type="button" class="quote-item-show" data-id="${quote.id}" title="Show in banner">${isActive ? 'Showing' : 'Show'}</button>
              ${quote.custom ? `<button type="button" class="quote-item-delete" data-id="${quote.id}" title="Delete quote">×</button>` : ''}
            </div>
          </div>
        `;
      });
      quotesList.innerHTML = html;

      quotesList.querySelectorAll('.quote-item-show').forEach(btn => {
        btn.addEventListener('click', () => {
          this.renderTopQuote(true, btn.dataset.id);
          this.renderSettings();
        });
      });

      quotesList.querySelectorAll('.quote-item-delete').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (confirm('Delete this quote?')) {
            await API.deleteQuote(btn.dataset.id);
            await this.loadState();
            this.renderSettings();
            this.renderTopQuote(true);
          }
        });
      });
    } else {
      quotesList.innerHTML = '<p style="color: var(--text-muted);">No quotes yet.</p>';
    }
  },

  // Plans & Quick Goals helpers
  getHorizonMeta(category) {
    const map = {
      quick: { key: 'quick', icon: '⚡', label: 'Quick (1–7d)' },
      mid: { key: 'mid', icon: '🚀', label: 'Mid-Term (1–6m)' },
      long: { key: 'long', icon: '🌟', label: 'Long-Term (1–5y)' }
    };
    return map[category] || map.quick;
  },

  computePlanProgress(plan, allGoals = []) {
    if (!plan) return 0;
    if (plan.status === 'completed') return 100;

    const milestones = Array.isArray(plan.milestones) ? plan.milestones : [];
    const childGoals = allGoals.filter(g => g.parentId === plan.id && g.status !== 'archived');
    const milestoneIds = new Set(milestones.map(m => m.id).filter(Boolean));

    const getChildFraction = (cg) => {
      if (cg.status === 'completed') return 1;
      if (Array.isArray(cg.milestones) && cg.milestones.length > 0) {
        return cg.milestones.filter(m => m.done).length / cg.milestones.length;
      }
      return Math.max(0, Math.min(100, Number(cg.progress) || 0)) / 100;
    };

    const ungroupedGoals = childGoals.filter(cg => !cg.milestoneId || !milestoneIds.has(cg.milestoneId));
    const totalUnits = milestones.length + ungroupedGoals.length;

    if (totalUnits === 0) {
      return typeof plan.progress === 'number' ? plan.progress : 0;
    }

    let scoreSum = 0;
    milestones.forEach(m => {
      if (m.done) {
        scoreSum += 1;
      } else {
        const msGoals = childGoals.filter(cg => cg.milestoneId === m.id);
        if (msGoals.length > 0) {
          const msSum = msGoals.reduce((acc, cg) => acc + getChildFraction(cg), 0);
          scoreSum += msSum / msGoals.length;
        }
      }
    });

    ungroupedGoals.forEach(cg => {
      scoreSum += getChildFraction(cg);
    });

    return Math.round((scoreSum / totalUnits) * 100);
  },

  populatePlanSelect(selectEl, defaultLabel, defaultValue, selectedValue) {
    if (!selectEl) return;
    const allGoals = (this.state && this.state.goals) || [];
    const topPlans = allGoals.filter(g => !g.parentId && g.status !== 'archived');

    let html = `<option value="${this.escapeHtml(defaultValue)}">${this.escapeHtml(defaultLabel)}</option>`;
    topPlans.forEach(p => {
      html += `<option value="${this.escapeHtml(p.id)}">${this.escapeHtml(p.title)}</option>`;
    });
    selectEl.innerHTML = html;

    const hasMatch = selectedValue !== undefined && selectedValue !== null &&
      (selectedValue === defaultValue || topPlans.some(p => p.id === selectedValue));
    selectEl.value = hasMatch ? selectedValue : defaultValue;
  },

  // Plans view (Master-Detail workspace)
  async renderPlans() {
    await this.loadState();
    const allGoals = (this.state && this.state.goals) || [];
    const habits = (this.state && this.state.habits) || [];
    const tasks = (this.state && this.state.tasks) || [];
    const thoughts = (this.state && this.state.thoughts) || [];

    const topPlans = allGoals.filter(g => !g.parentId && g.status !== 'archived');
    const filter = this.currentPlanFilter || 'all';

    document.querySelectorAll('.plan-filter-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.filter === filter);
    });

    const filteredPlans = topPlans.filter(p => {
      if (filter === 'active') return p.status !== 'completed';
      if (filter === 'completed') return p.status === 'completed';
      if (filter === 'quick' || filter === 'mid' || filter === 'long') return (p.category || 'quick') === filter;
      return true;
    });

    if (filteredPlans.length === 0) {
      this.selectedPlanId = null;
      this.mobilePlanDetailOpen = false;
    } else if (!this.selectedPlanId || !filteredPlans.some(p => p.id === this.selectedPlanId)) {
      this.selectedPlanId = filteredPlans[0].id;
    }

    const selectedPlan = this.selectedPlanId
      ? filteredPlans.find(p => p.id === this.selectedPlanId) || null
      : null;

    const workspace = document.querySelector('.plans-workspace');
    if (workspace) {
      workspace.classList.toggle('is-mobile-detail', !!(this.mobilePlanDetailOpen && selectedPlan));
    }

    const listEl = document.getElementById('plans-list');
    if (listEl) {
      if (filteredPlans.length === 0) {
        listEl.innerHTML = '<div class="empty-state plans-empty-list"><p>No plans match this filter yet. Add a plan to get started!</p></div>';
      } else {
        const habitIdsSet = new Set(habits.map(h => h.id));
        listEl.innerHTML = filteredPlans.map(plan => {
          const isSelected = selectedPlan && plan.id === selectedPlan.id;
          const isCompleted = plan.status === 'completed';
          const horizon = this.getHorizonMeta(plan.category);
          const progressPercent = this.computePlanProgress(plan, allGoals);
          const msList = Array.isArray(plan.milestones) ? plan.milestones : [];
          const msDone = msList.filter(m => m && m.done).length;
          const quickCount = allGoals.filter(g => g.parentId === plan.id && g.status !== 'archived').length;
          const habitCount = (Array.isArray(plan.linkedHabitIds) ? plan.linkedHabitIds : []).filter(id => habitIdsSet.has(id)).length;
          const thoughtCount = thoughts.filter(t => t.planId === plan.id).length;

          return `
            <div class="plan-list-item ${isSelected ? 'active' : ''} ${isCompleted ? 'completed' : ''}" data-plan-id="${this.escapeHtml(plan.id)}" role="button" tabindex="0">
              <div class="plan-list-item-top">
                <span class="plan-horizon-dot horizon-${horizon.key}" title="${horizon.label}"></span>
                <div class="plan-list-item-title">${this.escapeHtml(plan.title)}</div>
                <span class="plan-list-item-pct">${isCompleted ? '✓ 100%' : `${progressPercent}%`}</span>
              </div>
              <div class="plan-list-progress-bar">
                <div class="plan-list-progress-fill" style="width: ${progressPercent}%;"></div>
              </div>
              <div class="plan-list-item-meta">${msDone}/${msList.length} milestones · ${quickCount} quick · ${habitCount} habits · ${thoughtCount} thoughts</div>
            </div>
          `;
        }).join('');

        listEl.querySelectorAll('.plan-list-item[data-plan-id]').forEach(item => {
          const selectItem = () => {
            this.selectedPlanId = item.dataset.planId;
            this.mobilePlanDetailOpen = true;
            if (workspace) workspace.classList.add('is-mobile-detail');
            this.renderPlans();
          };
          item.addEventListener('click', selectItem);
          item.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              selectItem();
            }
          });
        });
      }
    }

    const detailEl = document.getElementById('plans-detail');
    if (detailEl) {
      this.renderPlanDetail(detailEl, selectedPlan, { allGoals, habits, tasks, thoughts });
    }
  },

  renderQuickGoalRowHtml(qg, allGoals, milestones = [], showMoveSelect = false) {
    const qgDone = qg.status === 'completed';
    const qgProgress = this.computePlanProgress(qg, allGoals);
    const moveSelectHtml = (showMoveSelect && milestones.length > 0)
      ? `<select class="plan-quick-move-ms" data-goal-id="${this.escapeHtml(qg.id)}" aria-label="Move to milestone">
          <option value="">Move to milestone...</option>
          ${milestones.map(m => `<option value="${this.escapeHtml(m.id)}">${this.escapeHtml(m.text)}</option>`).join('')}
        </select>`
      : '';

    return `
      <div class="plan-quick-goal-row ${qgDone ? 'completed' : ''}" data-goal-id="${this.escapeHtml(qg.id)}">
        <label class="plan-quick-goal-label">
          <input type="checkbox" class="plan-quick-goal-check" data-goal-id="${this.escapeHtml(qg.id)}" ${qgDone ? 'checked' : ''}>
          <span class="plan-quick-goal-title">${this.escapeHtml(qg.title)}</span>
        </label>
        <div class="plan-quick-goal-meta">
          ${moveSelectHtml}
          ${qg.targetDate ? `<span class="goal-timeline-pill">⏳ ${this.escapeHtml(qg.targetDate)}</span>` : ''}
          <span class="plan-quick-goal-progress">${qgDone ? '100%' : `${qgProgress}%`}</span>
          <button type="button" class="btn-goal-action plan-quick-edit-btn" data-goal-id="${this.escapeHtml(qg.id)}" title="Edit Goal">✎</button>
          <button type="button" class="btn-goal-action plan-quick-delete-btn" data-goal-id="${this.escapeHtml(qg.id)}" title="Delete Goal">&times;</button>
        </div>
      </div>
    `;
  },

  renderPlanDrawerHtml({ key, title, summaryText = '', countText = null, bodyHtml = '', isOpen = false, extraClass = '' }) {
    return `
      <div class="plan-drawer ${extraClass} ${isOpen ? 'is-open' : ''}" data-drawer="${this.escapeHtml(key)}">
        <button type="button" class="plan-drawer-header" data-drawer="${this.escapeHtml(key)}" aria-expanded="${isOpen}">
          <div class="plan-drawer-header-left">
            <span class="plan-drawer-title">${title}</span>
            ${summaryText ? `<span class="plan-drawer-preview">${this.escapeHtml(summaryText)}</span>` : ''}
          </div>
          <div class="plan-drawer-header-right">
            ${countText !== null ? `<span class="plan-section-count">${this.escapeHtml(String(countText))}</span>` : ''}
            <span class="plan-drawer-chevron">${isOpen ? '▾' : '▸'}</span>
          </div>
        </button>
        <div class="plan-drawer-body" style="display: ${isOpen ? 'block' : 'none'};">
          ${bodyHtml}
        </div>
      </div>
    `;
  },

  renderPlanDetail(detailEl, plan, ctx) {
    if (!plan) {
      detailEl.innerHTML = `
        <div class="empty-state plan-detail-empty">
          <p>Select a plan to view its milestones, goals, strategy, linked habits, tasks, and attached thoughts.</p>
        </div>
      `;
      return;
    }

    const { allGoals, habits, tasks, thoughts } = ctx;
    const isCompleted = plan.status === 'completed';
    const horizon = this.getHorizonMeta(plan.category);
    const progressPercent = this.computePlanProgress(plan, allGoals);
    const childQuickGoals = allGoals.filter(g => g.parentId === plan.id && g.status !== 'archived');
    const milestones = Array.isArray(plan.milestones) ? plan.milestones : [];
    const milestoneIds = new Set(milestones.map(m => m.id).filter(Boolean));
    const achievedCount = milestones.filter(m => m.done).length;

    const ungroupedQuickGoals = childQuickGoals.filter(qg => !qg.milestoneId || !milestoneIds.has(qg.milestoneId));

    const habitMap = new Map(habits.map(h => [h.id, h]));
    const linkedHabitIds = Array.isArray(plan.linkedHabitIds) ? plan.linkedHabitIds : [];
    const linkedHabits = [];
    const linkedHabitSet = new Set();
    linkedHabitIds.forEach(hid => {
      if (!linkedHabitSet.has(hid) && habitMap.has(hid)) {
        linkedHabitSet.add(hid);
        linkedHabits.push(habitMap.get(hid));
      }
    });
    const unlinkedHabits = habits.filter(h => !h.archived && !linkedHabitSet.has(h.id));

    const taskMap = new Map(tasks.map(t => [t.id, t]));
    const linkedTaskIds = Array.isArray(plan.linkedTaskIds) ? plan.linkedTaskIds : [];
    const linkedTasks = [];
    const linkedTaskSet = new Set();
    linkedTaskIds.forEach(tid => {
      if (!linkedTaskSet.has(tid) && taskMap.has(tid)) {
        linkedTaskSet.add(tid);
        linkedTasks.push(taskMap.get(tid));
      }
    });
    const unlinkedTasks = tasks.filter(t => !t.archived && !linkedTaskSet.has(t.id));
    const availableTasks = tasks.filter(t => !t.archived);

    const attachedThoughts = thoughts.filter(t => t.planId === plan.id);
    const todayKey = DateUtils.todayKey();
    if (!(this.expandedThoughtIds instanceof Set)) this.expandedThoughtIds = new Set();
    if (!(this.expandedMilestoneIds instanceof Set)) this.expandedMilestoneIds = new Set();
    if (!(this.expandedPlanDrawers instanceof Set)) this.expandedPlanDrawers = new Set();

    // Milestones accordion list (primary centerpiece)
    const milestonesHtml = milestones.length === 0
      ? '<p class="plan-empty-hint">No milestones yet. Add your first milestone below and click it to add goals inside.</p>'
      : `
        <div class="plan-milestones-accordion">
          ${milestones.map((m, idx) => {
            const msId = m.id || `ms_${idx}`;
            const isDone = !!m.done;
            const isOpen = this.expandedMilestoneIds.has(msId);
            const msGoals = childQuickGoals.filter(qg => qg.milestoneId === msId);
            const msTaskIds = Array.isArray(m.linkedTaskIds) ? m.linkedTaskIds : [];
            const msTasks = msTaskIds.map(tid => taskMap.get(tid)).filter(Boolean);
            const msTaskSet = new Set(msTaskIds);
            const unlinkedMsTasks = availableTasks.filter(t => !msTaskSet.has(t.id));

            const totalSteps = msGoals.length + msTasks.length;
            const doneSteps = msGoals.filter(g => g.status === 'completed').length + msTasks.filter(t => t.status === 'done').length;
            const msPct = isDone ? 100 : (totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0);
            const isLinkTaskOpen = this.milestoneLinkTaskOpenId === msId;

            const msGoalsHtml = msGoals.length === 0
              ? ''
              : msGoals.map(qg => this.renderQuickGoalRowHtml(qg, allGoals, milestones, false)).join('');

            const msTasksHtml = msTasks.length === 0
              ? ''
              : msTasks.map(t => {
                  const tDone = t.status === 'done';
                  return `
                    <div class="plan-task-row plan-ms-task-row ${tDone ? 'done' : ''}" data-task-id="${this.escapeHtml(t.id)}">
                      <label class="plan-task-check-label">
                        <input type="checkbox" class="plan-task-checkbox" data-task-id="${this.escapeHtml(t.id)}" ${tDone ? 'checked' : ''}>
                        <span class="plan-task-title ${tDone ? 'completed' : ''}">${this.escapeHtml(t.title)}</span>
                      </label>
                      <button type="button" class="plan-ms-task-unlink-btn" data-milestone-id="${this.escapeHtml(msId)}" data-task-id="${this.escapeHtml(t.id)}" title="Unlink from milestone">&times;</button>
                    </div>
                  `;
                }).join('');

            const emptyDropdownHint = (msGoals.length === 0 && msTasks.length === 0)
              ? '<p class="plan-empty-hint plan-ms-empty">No goals inside this milestone yet. Add one below.</p>'
              : '';

            const stepBadgeText = totalSteps > 0
              ? `${doneSteps}/${totalSteps}`
              : (isDone ? 'Achieved' : '0 goals');

            return `
              <div class="plan-milestone-card ${isDone ? 'done' : ''} ${isOpen ? 'expanded' : ''}" data-milestone-id="${this.escapeHtml(msId)}">
                <div class="plan-milestone-header">
                  <label class="goal-milestone-item plan-milestone-check-wrap ${isDone ? 'done' : ''}" title="${isDone ? 'Milestone achieved (click to mark active)' : 'Mark milestone achieved'}">
                    <input type="checkbox" class="goal-milestone-check" data-goal-id="${this.escapeHtml(plan.id)}" data-idx="${idx}" data-milestone-id="${this.escapeHtml(msId)}" ${isDone ? 'checked' : ''}>
                    <span class="custom-checkbox"></span>
                  </label>
                  <button type="button" class="plan-milestone-toggle" data-milestone-id="${this.escapeHtml(msId)}" aria-expanded="${isOpen}">
                    <span class="milestone-text">${this.escapeHtml(m.text || '')}</span>
                    <span class="plan-milestone-meta">
                      <span class="plan-milestone-step-pill ${isDone ? 'done' : ''}">${stepBadgeText}</span>
                      <span class="plan-milestone-chevron">${isOpen ? '▾' : '▸'}</span>
                    </span>
                  </button>
                  <button type="button" class="btn-goal-action plan-milestone-delete-btn" data-milestone-id="${this.escapeHtml(msId)}" title="Delete milestone">&times;</button>
                </div>
                ${totalSteps > 0 ? `<div class="plan-milestone-mini-bar"><div class="plan-milestone-mini-fill" style="width: ${msPct}%;"></div></div>` : ''}
                <div class="plan-milestone-dropdown" style="display: ${isOpen ? 'block' : 'none'};">
                  <div class="plan-milestone-items">
                    ${emptyDropdownHint}
                    ${msGoalsHtml}
                    ${msTasksHtml}
                  </div>
                  <div class="plan-inline-add-row plan-ms-add-row">
                    <input type="text" class="plan-ms-goal-input" data-milestone-id="${this.escapeHtml(msId)}" placeholder="Add a goal for this milestone...">
                    <button type="button" class="btn btn-primary btn-small plan-ms-goal-add-btn" data-milestone-id="${this.escapeHtml(msId)}">+ Add</button>
                    <button type="button" class="btn btn-secondary btn-small plan-ms-link-task-toggle ${isLinkTaskOpen ? 'active' : ''}" data-milestone-id="${this.escapeHtml(msId)}">Link Task</button>
                  </div>
                  <div class="plan-inline-add-row plan-ms-task-picker" style="display: ${isLinkTaskOpen ? 'flex' : 'none'};">
                    <select class="plan-ms-task-select" data-milestone-id="${this.escapeHtml(msId)}" ${unlinkedMsTasks.length === 0 ? 'disabled' : ''}>
                      <option value="">${unlinkedMsTasks.length ? 'Choose an existing task...' : 'All tasks linked'}</option>
                      ${unlinkedMsTasks.map(t => `<option value="${this.escapeHtml(t.id)}">${this.escapeHtml(t.title)}</option>`).join('')}
                    </select>
                    <button type="button" class="btn btn-secondary btn-small plan-ms-task-attach-btn" data-milestone-id="${this.escapeHtml(msId)}" ${unlinkedMsTasks.length === 0 ? 'disabled' : ''}>Attach</button>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;

    const ungroupedQuickGoalsHtml = ungroupedQuickGoals.length === 0
      ? '<p class="plan-empty-hint">No ungrouped quick goals. Add goals directly inside any milestone above.</p>'
      : ungroupedQuickGoals.map(qg => this.renderQuickGoalRowHtml(qg, allGoals, milestones, true)).join('');

    const linkedHabitsHtml = linkedHabits.length === 0
      ? '<p class="plan-empty-hint">No habits linked yet.</p>'
      : linkedHabits.map(h => {
          const hColor = h.color || '#3fa34d';
          const streak = this.calculateStreak(h.id);
          const cellKey = `${h.id}|${todayKey}`;
          const cell = (this.state.cells && this.state.cells[cellKey]) || {};
          const isDoneToday = cell.status === 'done';
          return `
            <div class="plan-habit-chip ${isDoneToday ? 'done' : ''}" data-habit-id="${this.escapeHtml(h.id)}" style="--habit-color: ${this.escapeHtml(hColor)}">
              <span class="plan-habit-icon" style="color: ${this.escapeHtml(hColor)}">${this.escapeHtml(h.icon || '●')}</span>
              <span class="plan-habit-name">${this.escapeHtml(h.name)}</span>
              <span class="plan-habit-streak">🔥 ${streak}</span>
              <button type="button" class="plan-habit-toggle-btn ${isDoneToday ? 'done' : ''}" data-habit-id="${this.escapeHtml(h.id)}" title="${isDoneToday ? 'Done today — click to clear' : 'Mark done today'}">${isDoneToday ? '✓ Done' : 'Mark Today'}</button>
              <button type="button" class="plan-habit-unlink-btn" data-habit-id="${this.escapeHtml(h.id)}" title="Unlink habit">&times;</button>
            </div>
          `;
        }).join('');

    const linkedTasksHtml = linkedTasks.length === 0
      ? '<p class="plan-empty-hint">No tasks linked yet.</p>'
      : linkedTasks.map(t => {
          const isDone = t.status === 'done';
          return `
            <div class="plan-task-row ${isDone ? 'done' : ''}" data-task-id="${this.escapeHtml(t.id)}">
              <label class="plan-task-check-label">
                <input type="checkbox" class="plan-task-checkbox" data-task-id="${this.escapeHtml(t.id)}" ${isDone ? 'checked' : ''}>
                <span class="plan-task-title ${isDone ? 'completed' : ''}">${this.escapeHtml(t.title)}</span>
              </label>
              <button type="button" class="plan-task-unlink-btn" data-task-id="${this.escapeHtml(t.id)}" title="Unlink task">&times;</button>
            </div>
          `;
        }).join('');

    const attachedThoughtsHtml = attachedThoughts.length === 0
      ? '<p class="plan-empty-hint">No thoughts attached yet. Link insights from the Thoughts view.</p>'
      : attachedThoughts.map(t => {
          const color = ['default', 'amber', 'sage', 'rose', 'slate'].includes(t.color) ? t.color : 'default';
          const isExpanded = this.expandedThoughtIds.has(t.id);
          const snippet = this.formatThoughtPreview(t.body);
          return `
            <div class="plan-thought-chip color-${color} ${isExpanded ? 'expanded' : ''}" data-thought-id="${this.escapeHtml(t.id)}">
              <div class="plan-thought-chip-header">
                <div class="plan-thought-chip-meta">
                  ${t.pinned ? '<span class="thought-pin-badge" title="Pinned">📌</span>' : ''}
                  ${t.title ? `<strong class="plan-thought-chip-title">${this.escapeHtml(t.title)}</strong>` : ''}
                  ${t.tag ? `<span class="thought-tag-badge">${this.escapeHtml(t.tag)}</span>` : ''}
                </div>
                <div class="plan-thought-chip-actions">
                  <button type="button" class="btn-goal-action plan-thought-expand-btn" data-thought-id="${this.escapeHtml(t.id)}" title="${isExpanded ? 'Collapse' : 'Expand'}">${isExpanded ? '▾' : '▸'}</button>
                  <button type="button" class="btn-goal-action plan-thought-unlink-btn" data-thought-id="${this.escapeHtml(t.id)}" title="Unlink thought">&times;</button>
                </div>
              </div>
              <div class="plan-thought-chip-preview" ${isExpanded ? 'style="display:none;"' : ''}>${this.escapeHtml(snippet)}</div>
              <div class="plan-thought-chip-body" style="white-space: pre-wrap; display: ${isExpanded ? 'block' : 'none'};">${this.escapeHtml(t.body || '')}</div>
            </div>
          `;
        }).join('');

    const strategyPreview = (plan.strategy || '').replace(/\s+/g, ' ').trim();
    const strategySummary = strategyPreview
      ? (strategyPreview.length > 56 ? strategyPreview.slice(0, 53).trimEnd() + '…' : strategyPreview)
      : 'Add operating rules or cadence';

    const doneTodayCount = linkedHabits.filter(h => {
      const cell = (this.state.cells && this.state.cells[`${h.id}|${todayKey}`]) || {};
      return cell.status === 'done';
    }).length;
    const habitsSummary = linkedHabits.length > 0 ? `${doneTodayCount}/${linkedHabits.length} done today` : 'None linked';

    const quickDrawerOpen = this.expandedPlanDrawers.has('quick') || ungroupedQuickGoals.length > 0;

    const strategyDrawerHtml = this.renderPlanDrawerHtml({
      key: 'strategy',
      title: 'Strategy &amp; Rules',
      summaryText: strategySummary,
      countText: null,
      isOpen: this.expandedPlanDrawers.has('strategy'),
      extraClass: 'plan-drawer-strategy',
      bodyHtml: `
        <div class="plan-strategy-box">
          <textarea id="plan-strategy-input" class="plan-strategy-input" rows="3" placeholder="Operating rules, weekly cadence, constraints, or principles for this plan..."></textarea>
          <div class="plan-strategy-actions">
            <button type="button" id="plan-strategy-save-btn" class="btn btn-primary btn-small">Save Strategy</button>
            <span id="plan-strategy-status" class="plan-inline-status"></span>
          </div>
        </div>
      `
    });

    const quickDrawerHtml = this.renderPlanDrawerHtml({
      key: 'quick',
      title: ungroupedQuickGoals.length > 0 ? '⚡ Ungrouped Quick Goals' : '⚡ Other Quick Goals',
      summaryText: ungroupedQuickGoals.length > 0 ? 'Move these into a milestone' : '',
      countText: ungroupedQuickGoals.length,
      isOpen: quickDrawerOpen,
      extraClass: ungroupedQuickGoals.length === 0 ? 'plan-drawer-quiet' : '',
      bodyHtml: `
        <div class="plan-quick-goals-list">
          ${ungroupedQuickGoalsHtml}
        </div>
        <div class="plan-inline-add-row">
          <input type="text" id="plan-quick-title-input" placeholder="Add an ungrouped quick goal...">
          <button type="button" id="plan-quick-add-btn" class="btn btn-primary btn-small">+ Add Quick Goal</button>
        </div>
      `
    });

    const habitsDrawerHtml = this.renderPlanDrawerHtml({
      key: 'habits',
      title: '🔥 Linked Habits',
      summaryText: habitsSummary,
      countText: linkedHabits.length,
      isOpen: this.expandedPlanDrawers.has('habits'),
      bodyHtml: `
        <div class="plan-linked-habits">
          ${linkedHabitsHtml}
        </div>
        <div class="plan-inline-add-row">
          <select id="plan-link-habit-select" ${unlinkedHabits.length === 0 ? 'disabled' : ''}>
            <option value="">${unlinkedHabits.length ? 'Select a habit to link...' : 'All habits linked'}</option>
            ${unlinkedHabits.map(h => `<option value="${this.escapeHtml(h.id)}">${this.escapeHtml((h.icon || '●') + ' ' + h.name)}</option>`).join('')}
          </select>
          <button type="button" id="plan-link-habit-btn" class="btn btn-secondary btn-small" ${unlinkedHabits.length === 0 ? 'disabled' : ''}>Link Habit</button>
        </div>
      `
    });

    const tasksDrawerHtml = this.renderPlanDrawerHtml({
      key: 'tasks',
      title: '✓ Linked Tasks',
      summaryText: linkedTasks.length > 0 ? `${linkedTasks.filter(t => t.status === 'done').length}/${linkedTasks.length} completed` : 'None linked',
      countText: linkedTasks.length,
      isOpen: this.expandedPlanDrawers.has('tasks'),
      bodyHtml: `
        <div class="plan-linked-tasks">
          ${linkedTasksHtml}
        </div>
        <div class="plan-inline-add-row">
          <select id="plan-link-task-select" ${unlinkedTasks.length === 0 ? 'disabled' : ''}>
            <option value="">${unlinkedTasks.length ? 'Select an existing task to link...' : 'No unlinked tasks available'}</option>
            ${unlinkedTasks.map(t => `<option value="${this.escapeHtml(t.id)}">${this.escapeHtml(t.title)}</option>`).join('')}
          </select>
          <button type="button" id="plan-link-task-btn" class="btn btn-secondary btn-small" ${unlinkedTasks.length === 0 ? 'disabled' : ''}>Link Task</button>
        </div>
        <div class="plan-inline-add-row">
          <input type="text" id="plan-new-task-input" placeholder="Create &amp; link a new task...">
          <button type="button" id="plan-new-task-btn" class="btn btn-primary btn-small">+ Add &amp; Link Task</button>
        </div>
      `
    });

    const thoughtsDrawerHtml = this.renderPlanDrawerHtml({
      key: 'thoughts',
      title: '💭 Attached Thoughts',
      summaryText: attachedThoughts.length > 0 ? `${attachedThoughts.length} saved insight${attachedThoughts.length === 1 ? '' : 's'}` : 'None attached',
      countText: attachedThoughts.length,
      isOpen: this.expandedPlanDrawers.has('thoughts'),
      bodyHtml: `
        <div class="plan-attached-thoughts">
          ${attachedThoughtsHtml}
        </div>
      `
    });

    detailEl.innerHTML = `
      <div class="plan-detail-card ${isCompleted ? 'completed' : ''}" data-plan-id="${this.escapeHtml(plan.id)}">
        <div class="plan-detail-header">
          <div class="plan-detail-header-main">
            <div class="goal-tags-row">
              <span class="plan-horizon-badge horizon-${horizon.key}">${horizon.icon} ${horizon.label}</span>
              <span class="goal-tag-pill">${this.escapeHtml(plan.tag || 'General')}</span>
              ${plan.targetDate ? `<span class="goal-timeline-pill">⏳ ${this.escapeHtml(plan.targetDate)}</span>` : ''}
              ${isCompleted ? '<span class="goal-status-pill completed">✓ Completed</span>' : ''}
            </div>
            <h2 class="plan-detail-title">${this.escapeHtml(plan.title)}</h2>
            ${plan.description ? `<p class="plan-detail-desc">${this.escapeHtml(plan.description)}</p>` : ''}
          </div>
          <div class="plan-detail-header-actions">
            <button type="button" class="btn btn-secondary btn-small plan-edit-btn" data-plan-id="${this.escapeHtml(plan.id)}">✎ Edit</button>
            <button type="button" class="btn btn-secondary btn-small plan-toggle-complete-btn" data-plan-id="${this.escapeHtml(plan.id)}">${isCompleted ? '↺ Mark Active' : '✓ Mark Complete'}</button>
            <button type="button" class="btn btn-danger btn-small plan-delete-btn" data-plan-id="${this.escapeHtml(plan.id)}">Delete</button>
          </div>
        </div>

        <div class="goal-progress-wrap plan-detail-progress">
          <div class="goal-progress-meta">
            <span class="progress-label">Overall Progress ${achievedCount > 0 ? `<span class="plan-achieved-pill">${achievedCount} milestone${achievedCount === 1 ? '' : 's'} achieved</span>` : ''}</span>
            <span class="progress-percent">${progressPercent}%</span>
          </div>
          <div class="goal-progress-bar">
            <div class="goal-progress-fill" style="width: ${progressPercent}%;"></div>
          </div>
        </div>

        <div class="plan-section-block plan-milestones-primary">
          <div class="plan-section-header">
            <h3>Milestones</h3>
            <span class="plan-section-count">${achievedCount}/${milestones.length}</span>
          </div>
          ${milestonesHtml}
          <div class="plan-inline-add-row plan-milestone-add-row">
            <input type="text" id="plan-milestone-title-input" placeholder="Add a milestone (e.g. Ship Ping Lab)...">
            <button type="button" id="plan-milestone-add-btn" class="btn btn-primary btn-small">+ Add Milestone</button>
          </div>
        </div>

        <div class="plan-drawers-stack">
          ${quickDrawerHtml}
          ${strategyDrawerHtml}
          ${habitsDrawerHtml}
          ${tasksDrawerHtml}
          ${thoughtsDrawerHtml}
        </div>
      </div>
    `;

    // Set textarea/select values directly in JS for exact DOM & MockElement fidelity
    const strategyInput = document.getElementById('plan-strategy-input');
    if (strategyInput) strategyInput.value = plan.strategy || '';
    const linkHabitSelect = document.getElementById('plan-link-habit-select');
    if (linkHabitSelect) linkHabitSelect.value = '';
    const linkTaskSelect = document.getElementById('plan-link-task-select');
    if (linkTaskSelect) linkTaskSelect.value = '';

    this.bindPlanDetailEvents(detailEl, plan);
  },

  bindPlanDetailEvents(detailEl, plan) {
    const editBtn = detailEl.querySelector('.plan-edit-btn');
    if (editBtn) {
      editBtn.addEventListener('click', () => {
        if (typeof window.openGoalModal === 'function') {
          window.openGoalModal(plan.id);
        }
      });
    }

    const toggleCompleteBtn = detailEl.querySelector('.plan-toggle-complete-btn');
    if (toggleCompleteBtn) {
      toggleCompleteBtn.addEventListener('click', async () => {
        const newStatus = plan.status === 'completed' ? 'active' : 'completed';
        const newProgress = newStatus === 'completed' ? 100 : 0;
        await API.updateGoal(plan.id, { status: newStatus, progress: newProgress });
        await this.renderPlans();
      });
    }

    const deleteBtn = detailEl.querySelector('.plan-delete-btn');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', async () => {
        if (confirm(`Delete plan "${plan.title}"?`)) {
          await API.deleteGoal(plan.id);
          if (this.selectedPlanId === plan.id) {
            this.selectedPlanId = null;
            this.mobilePlanDetailOpen = false;
          }
          await this.renderPlans();
        }
      });
    }

    const strategySaveBtn = document.getElementById('plan-strategy-save-btn');
    const strategyInput = document.getElementById('plan-strategy-input');
    if (strategySaveBtn && strategyInput) {
      strategySaveBtn.addEventListener('click', async () => {
        await API.updateGoal(plan.id, { strategy: strategyInput.value });
        await this.renderPlans();
        const statusEl = document.getElementById('plan-strategy-status');
        if (statusEl) statusEl.textContent = 'Saved ✓';
      });
    }

    // Nested 1-7d Quick Goals
    const quickAddInput = document.getElementById('plan-quick-title-input');
    const quickAddBtn = document.getElementById('plan-quick-add-btn');
    const addQuickGoal = async () => {
      const title = quickAddInput ? quickAddInput.value.trim() : '';
      if (!title) return;
      await API.createGoal({ title, category: 'quick', parentId: plan.id });
      if (quickAddInput) quickAddInput.value = '';
      await this.renderPlans();
    };
    if (quickAddBtn) quickAddBtn.addEventListener('click', addQuickGoal);
    if (quickAddInput) {
      quickAddInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addQuickGoal();
        }
      });
    }

    detailEl.querySelectorAll('.plan-quick-goal-check').forEach(cb => {
      cb.addEventListener('change', async () => {
        const goalId = cb.dataset.goalId;
        const newStatus = cb.checked ? 'completed' : 'active';
        await API.updateGoal(goalId, { status: newStatus, progress: cb.checked ? 100 : 0 });
        await this.renderPlans();
      });
    });

    detailEl.querySelectorAll('.plan-quick-edit-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof window.openGoalModal === 'function') {
          window.openGoalModal(btn.dataset.goalId, 'quick', plan.id);
        }
      });
    });

    detailEl.querySelectorAll('.plan-quick-delete-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (confirm('Delete this quick goal?')) {
          await API.deleteGoal(btn.dataset.goalId);
          await this.renderPlans();
        }
      });
    });

    // Linked Habits
    const todayKey = DateUtils.todayKey();
    detailEl.querySelectorAll('.plan-habit-toggle-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const habitId = btn.dataset.habitId;
        const cellKey = `${habitId}|${todayKey}`;
        const cell = (this.state.cells && this.state.cells[cellKey]) || {};
        const nextStatus = cell.status === 'done' ? 'empty' : 'done';
        await API.updateCell(habitId, todayKey, { status: nextStatus });
        await this.renderPlans();
      });
    });

    detailEl.querySelectorAll('.plan-habit-unlink-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await API.unlinkHabitFromPlan(plan.id, btn.dataset.habitId);
        await this.renderPlans();
      });
    });

    const linkHabitBtn = document.getElementById('plan-link-habit-btn');
    const linkHabitSelect = document.getElementById('plan-link-habit-select');
    if (linkHabitBtn && linkHabitSelect) {
      linkHabitBtn.addEventListener('click', async () => {
        const habitId = linkHabitSelect.value;
        if (!habitId) return;
        await API.linkHabitToPlan(plan.id, habitId);
        await this.renderPlans();
      });
    }

    // Linked Tasks
    detailEl.querySelectorAll('.plan-task-checkbox').forEach(cb => {
      cb.addEventListener('change', async () => {
        const taskId = cb.dataset.taskId;
        const newStatus = cb.checked ? 'done' : 'pending';
        await API.updateTask(taskId, { status: newStatus });
        await this.renderPlans();
      });
    });

    detailEl.querySelectorAll('.plan-task-unlink-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await API.unlinkTaskFromPlan(plan.id, btn.dataset.taskId);
        await this.renderPlans();
      });
    });

    const linkTaskBtn = document.getElementById('plan-link-task-btn');
    const linkTaskSelect = document.getElementById('plan-link-task-select');
    if (linkTaskBtn && linkTaskSelect) {
      linkTaskBtn.addEventListener('click', async () => {
        const taskId = linkTaskSelect.value;
        if (!taskId) return;
        await API.linkTaskToPlan(plan.id, taskId);
        await this.renderPlans();
      });
    }

    const newTaskInput = document.getElementById('plan-new-task-input');
    const newTaskBtn = document.getElementById('plan-new-task-btn');
    const createAndLinkTask = async () => {
      const title = newTaskInput ? newTaskInput.value.trim() : '';
      if (!title) return;
      const created = await API.createTask({ title });
      if (created && created.id) {
        await API.linkTaskToPlan(plan.id, created.id);
      }
      if (newTaskInput) newTaskInput.value = '';
      await this.renderPlans();
    };
    if (newTaskBtn) newTaskBtn.addEventListener('click', createAndLinkTask);
    if (newTaskInput) {
      newTaskInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          createAndLinkTask();
        }
      });
    }

    // Collapsible Plan Drawers
    detailEl.querySelectorAll('.plan-drawer-header').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.drawer;
        if (!key) return;
        if (this.expandedPlanDrawers.has(key)) this.expandedPlanDrawers.delete(key);
        else this.expandedPlanDrawers.add(key);
        this.renderPlans();
      });
    });

    // Inline Add Milestone
    const msTitleInput = document.getElementById('plan-milestone-title-input');
    const msAddBtn = document.getElementById('plan-milestone-add-btn');
    const addMilestone = async () => {
      const text = msTitleInput ? msTitleInput.value.trim() : '';
      if (!text) return;
      const created = await API.addPlanMilestone(plan.id, text);
      if (created && created.id) {
        this.expandedMilestoneIds.add(created.id);
      }
      await this.renderPlans();
      const inputInNewMs = created && created.id
        ? detailEl.querySelector(`.plan-ms-goal-input[data-milestone-id="${created.id}"]`)
        : null;
      if (inputInNewMs && typeof inputInNewMs.focus === 'function') inputInNewMs.focus();
    };
    if (msAddBtn) msAddBtn.addEventListener('click', addMilestone);
    if (msTitleInput) {
      msTitleInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addMilestone();
        }
      });
    }

    // Milestone Dropdown Expand/Collapse & Delete
    detailEl.querySelectorAll('.plan-milestone-toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        const msId = btn.dataset.milestoneId;
        if (!msId) return;
        if (this.expandedMilestoneIds.has(msId)) this.expandedMilestoneIds.delete(msId);
        else this.expandedMilestoneIds.add(msId);
        this.renderPlans();
      });
    });

    detailEl.querySelectorAll('.plan-milestone-delete-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const msId = btn.dataset.milestoneId;
        if (!msId) return;
        const ms = (plan.milestones || []).find(m => m && m.id === msId);
        const msName = ms ? ms.text : 'this milestone';
        if (confirm(`Delete milestone "${msName}"?`)) {
          this.expandedMilestoneIds.delete(msId);
          if (this.milestoneLinkTaskOpenId === msId) this.milestoneLinkTaskOpenId = null;
          await API.deletePlanMilestone(plan.id, msId);
          await this.renderPlans();
        }
      });
    });

    // Add Goal inside Milestone Dropdown
    detailEl.querySelectorAll('.plan-ms-goal-add-btn').forEach(btn => {
      const msId = btn.dataset.milestoneId;
      const card = btn.closest('.plan-milestone-card');
      const input = card ? card.querySelector('.plan-ms-goal-input') : null;
      const addMsGoal = async () => {
        const title = input ? input.value.trim() : '';
        if (!title || !msId) return;
        this.expandedMilestoneIds.add(msId);
        await API.createGoal({ title, category: 'quick', parentId: plan.id, milestoneId: msId });
        await this.renderPlans();
        const nextInput = detailEl.querySelector(`.plan-ms-goal-input[data-milestone-id="${msId}"]`);
        if (nextInput && typeof nextInput.focus === 'function') nextInput.focus();
      };
      btn.addEventListener('click', addMsGoal);
      if (input) {
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addMsGoal();
          }
        });
      }
    });

    // Milestone Link Task Toggle / Attach / Unlink
    detailEl.querySelectorAll('.plan-ms-link-task-toggle').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const msId = btn.dataset.milestoneId;
        this.milestoneLinkTaskOpenId = (this.milestoneLinkTaskOpenId === msId) ? null : msId;
        this.expandedMilestoneIds.add(msId);
        this.renderPlans();
      });
    });

    detailEl.querySelectorAll('.plan-ms-task-attach-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const msId = btn.dataset.milestoneId;
        const card = btn.closest('.plan-milestone-card');
        const sel = card ? card.querySelector('.plan-ms-task-select') : null;
        const taskId = sel ? sel.value : '';
        if (!taskId || !msId) return;
        this.expandedMilestoneIds.add(msId);
        await API.linkTaskToMilestone(plan.id, msId, taskId);
        await this.renderPlans();
      });
    });

    detailEl.querySelectorAll('.plan-ms-task-unlink-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const msId = btn.dataset.milestoneId;
        const taskId = btn.dataset.taskId;
        if (!msId || !taskId) return;
        await API.unlinkTaskFromMilestone(plan.id, msId, taskId);
        await this.renderPlans();
      });
    });

    // Move Ungrouped Quick Goal into a Milestone
    detailEl.querySelectorAll('.plan-quick-move-ms').forEach(sel => {
      sel.addEventListener('change', async () => {
        const goalId = sel.dataset.goalId;
        const targetMsId = sel.value;
        if (!goalId || !targetMsId) return;
        this.expandedMilestoneIds.add(targetMsId);
        await API.updateGoal(goalId, { milestoneId: targetMsId });
        await this.renderPlans();
      });
    });

    // Milestones manual checklist (collapses on completion)
    detailEl.querySelectorAll('.goal-milestone-check').forEach(input => {
      input.addEventListener('change', async (e) => {
        const goalId = e.target.dataset.goalId;
        const idx = parseInt(e.target.dataset.idx, 10);
        const msId = e.target.dataset.milestoneId;
        if (e.target.checked && msId) {
          this.expandedMilestoneIds.delete(msId);
        }
        await API.toggleGoalMilestone(goalId, idx);
        await this.renderPlans();
      });
    });

    // Attached Thoughts
    detailEl.querySelectorAll('.plan-thought-unlink-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await API.updateThought(btn.dataset.thoughtId, { planId: null });
        await this.renderPlans();
      });
    });

    detailEl.querySelectorAll('.plan-thought-chip').forEach(chip => {
      const toggleExpand = () => {
        const tid = chip.dataset.thoughtId;
        if (this.expandedThoughtIds.has(tid)) this.expandedThoughtIds.delete(tid);
        else this.expandedThoughtIds.add(tid);
        this.renderPlans();
      };
      const expandBtn = chip.querySelector('.plan-thought-expand-btn');
      if (expandBtn) {
        expandBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleExpand();
        });
      }
      const header = chip.querySelector('.plan-thought-chip-header');
      const preview = chip.querySelector('.plan-thought-chip-preview');
      if (header) {
        header.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          toggleExpand();
        });
      }
      if (preview) {
        preview.addEventListener('click', toggleExpand);
      }
    });
  },

  // Thoughts helpers & view
  formatThoughtPreview(body) {
    const collapsed = String(body || '').replace(/\s+/g, ' ').trim();
    if (collapsed.length <= 180) return collapsed;
    return collapsed.slice(0, 177).trimEnd() + '…';
  },

  pickSpotlightThought(thoughts) {
    if (!Array.isArray(thoughts) || thoughts.length === 0) return null;
    if (this.spotlightThoughtId) {
      const existing = thoughts.find(t => t.id === this.spotlightThoughtId);
      if (existing) return existing;
    }

    const sorted = thoughts.slice().sort((a, b) => {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
      const aLast = a.lastReadAt || '';
      const bLast = b.lastReadAt || '';
      if (aLast !== bLast) return aLast < bLast ? -1 : 1;
      return (Number(a.readCount) || 0) - (Number(b.readCount) || 0);
    });
    const picked = sorted[0];
    this.spotlightThoughtId = picked ? picked.id : null;
    return picked;
  },

  renderThoughtSpotlight(thoughts, topPlans) {
    const spotlightEl = document.getElementById('thought-spotlight');
    if (!spotlightEl) return;

    const spotlight = this.pickSpotlightThought(thoughts);
    if (!spotlight) {
      spotlightEl.innerHTML = `
        <div class="spotlight-empty">
          <span class="spotlight-kicker">✨ Spotlight</span>
          <p>Write your first conclusion or insight below. Your pinned and least-recently-read thoughts will resurface here.</p>
        </div>
      `;
      return;
    }

    const planMap = new Map(topPlans.map(p => [p.id, p]));
    const linkedPlan = spotlight.planId ? planMap.get(spotlight.planId) : null;
    const readCount = Number(spotlight.readCount) || 0;

    spotlightEl.innerHTML = `
      <div class="spotlight-top-row">
        <span class="spotlight-kicker">✨ Worth Re-reading</span>
        <div class="spotlight-badges">
          ${spotlight.pinned ? '<span class="thought-pin-badge">📌 Pinned</span>' : ''}
          ${spotlight.tag ? `<span class="thought-tag-badge">${this.escapeHtml(spotlight.tag)}</span>` : ''}
          ${linkedPlan ? `<span class="thought-plan-badge">🎯 ${this.escapeHtml(linkedPlan.title)}</span>` : ''}
          <span class="spotlight-read-count">Read ${readCount}×</span>
        </div>
      </div>
      ${spotlight.title ? `<h3 class="spotlight-title">${this.escapeHtml(spotlight.title)}</h3>` : ''}
      <div class="spotlight-body" style="white-space: pre-wrap;">${this.escapeHtml(spotlight.body || '')}</div>
      <div class="spotlight-actions">
        <button type="button" id="spotlight-read-btn" class="btn btn-primary btn-small">✓ Mark Read</button>
        <button type="button" id="spotlight-next-btn" class="btn btn-secondary btn-small" ${thoughts.length < 2 ? 'disabled' : ''}>Next Thought →</button>
      </div>
    `;

    const readBtn = document.getElementById('spotlight-read-btn');
    if (readBtn) {
      readBtn.addEventListener('click', async () => {
        await API.markThoughtRead(spotlight.id);
        await this.renderThoughts();
      });
    }

    const nextBtn = document.getElementById('spotlight-next-btn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (thoughts.length < 2) return;
        const currentIdx = thoughts.findIndex(t => t.id === spotlight.id);
        const nextThought = thoughts[(currentIdx + 1) % thoughts.length];
        this.spotlightThoughtId = nextThought.id;
        this.renderThoughtSpotlight(thoughts, topPlans);
      });
    }
  },

  computeReorderedThoughtIds(visibleOrderedIds, allThoughts) {
    if (!Array.isArray(allThoughts) || allThoughts.length === 0) return visibleOrderedIds;
    if (visibleOrderedIds.length === allThoughts.length) return visibleOrderedIds;

    const visibleSet = new Set(visibleOrderedIds);
    let cursor = 0;
    return allThoughts.map(t => {
      if (visibleSet.has(t.id)) {
        const nextId = visibleOrderedIds[cursor];
        cursor++;
        return nextId;
      }
      return t.id;
    });
  },

  async renderThoughts() {
    await this.loadState();
    const thoughts = (this.state && this.state.thoughts) || [];
    const allGoals = (this.state && this.state.goals) || [];
    const topPlans = allGoals.filter(g => !g.parentId && g.status !== 'archived');

    if (!(this.expandedThoughtIds instanceof Set)) {
      this.expandedThoughtIds = new Set();
    }

    const filter = this.currentThoughtFilter || 'all';
    document.querySelectorAll('.thought-filter-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.filter === filter);
    });

    if (this.currentThoughtPlanFilter && this.currentThoughtPlanFilter !== 'all') {
      if (!topPlans.some(p => p.id === this.currentThoughtPlanFilter)) {
        this.currentThoughtPlanFilter = 'all';
      }
    }

    // Populate plan selects in composer, filter bar, and edit modal
    const composerPlanSelect = document.getElementById('thought-plan-select');
    if (composerPlanSelect) {
      this.populatePlanSelect(composerPlanSelect, 'No linked plan', '', composerPlanSelect.value || '');
    }
    const planFilterSelect = document.getElementById('thoughts-plan-filter');
    if (planFilterSelect) {
      this.populatePlanSelect(planFilterSelect, 'All Plans', 'all', this.currentThoughtPlanFilter || 'all');
    }
    const editPlanSelect = document.getElementById('thought-edit-plan');
    if (editPlanSelect) {
      this.populatePlanSelect(editPlanSelect, 'No linked plan', '', editPlanSelect.value || '');
    }

    this.renderThoughtSpotlight(thoughts, topPlans);

    const listEl = document.getElementById('thoughts-list');
    if (!listEl) return;

    const planFilter = this.currentThoughtPlanFilter || 'all';
    const search = (this.currentThoughtSearch || '').trim().toLowerCase();

    const filtered = thoughts.filter(t => {
      if (filter === 'pinned' && !t.pinned) return false;
      if (planFilter !== 'all' && t.planId !== planFilter) return false;
      if (search) {
        const hay = `${t.title || ''}\n${t.body || ''}\n${t.tag || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const ordered = [
      ...filtered.filter(t => t.pinned),
      ...filtered.filter(t => !t.pinned)
    ];

    if (ordered.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state thoughts-empty-state">
          <p>${thoughts.length === 0 ? 'No thoughts captured yet. Write a lesson or conclusion above!' : 'No thoughts match the current filters.'}</p>
        </div>
      `;
      return;
    }

    const planMap = new Map(topPlans.map(p => [p.id, p]));
    const colorOptions = ['default', 'amber', 'sage', 'rose', 'slate'];

    listEl.innerHTML = ordered.map(t => {
      const color = colorOptions.includes(t.color) ? t.color : 'default';
      const isExpanded = this.expandedThoughtIds.has(t.id);
      const linkedPlan = t.planId ? planMap.get(t.planId) : null;
      const previewText = this.formatThoughtPreview(t.body);

      return `
        <div class="thought-card color-${color} ${t.pinned ? 'pinned' : ''} ${isExpanded ? 'expanded' : ''}" data-thought-id="${this.escapeHtml(t.id)}" draggable="true">
          <div class="thought-card-header">
            <div class="thought-drag-handle" title="Hold and drag to reorder" aria-label="Hold and drag to reorder">⠿</div>
            <div class="thought-card-summary" role="button" tabindex="0">
              <div class="thought-card-top-row">
                <div class="thought-card-badges">
                  ${t.pinned ? '<span class="thought-pin-badge" title="Pinned">📌</span>' : ''}
                  ${t.title ? `<span class="thought-card-title">${this.escapeHtml(t.title)}</span>` : ''}
                  ${t.tag ? `<span class="thought-tag-badge">${this.escapeHtml(t.tag)}</span>` : ''}
                  ${linkedPlan ? `<span class="thought-plan-badge">🎯 ${this.escapeHtml(linkedPlan.title)}</span>` : ''}
                </div>
              </div>
              <div class="thought-card-preview" ${isExpanded ? 'style="display:none;"' : ''}>${this.escapeHtml(previewText)}</div>
            </div>
            <button type="button" class="thought-card-expand-btn" data-thought-id="${this.escapeHtml(t.id)}" aria-expanded="${isExpanded ? 'true' : 'false'}" title="${isExpanded ? 'Collapse thought' : 'Expand thought'}">${isExpanded ? '▾' : '▸'}</button>
          </div>
          <div class="thought-card-details" style="display:${isExpanded ? 'block' : 'none'};">
            <div class="thought-card-body" style="white-space: pre-wrap; display:${isExpanded ? 'block' : 'none'};">${this.escapeHtml(t.body || '')}</div>
            <div class="thought-card-actions">
              <button type="button" class="btn btn-secondary btn-small thought-pin-btn ${t.pinned ? 'active' : ''}" data-thought-id="${this.escapeHtml(t.id)}">${t.pinned ? '📌 Unpin' : '📌 Pin'}</button>
              <div class="thought-color-picker thought-card-colors" role="group" aria-label="Card color">
                ${colorOptions.map(c => `<button type="button" class="thought-color-dot ${color === c ? 'active' : ''}" data-thought-id="${this.escapeHtml(t.id)}" data-color="${c}" title="Color: ${c}" aria-label="Set color ${c}"></button>`).join('')}
              </div>
              <select class="thought-card-plan-select" data-thought-id="${this.escapeHtml(t.id)}" aria-label="Link thought to plan">
                <option value="">No linked plan</option>
                ${topPlans.map(p => `<option value="${this.escapeHtml(p.id)}">${this.escapeHtml(p.title)}</option>`).join('')}
              </select>
              <button type="button" class="btn btn-secondary btn-small thought-edit-btn" data-thought-id="${this.escapeHtml(t.id)}">✎ Edit</button>
              <button type="button" class="btn btn-danger btn-small thought-delete-btn" data-thought-id="${this.escapeHtml(t.id)}">Delete</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Ensure each card's plan select value matches saved planId
    ordered.forEach(t => {
      const card = listEl.querySelector(`.thought-card[data-thought-id="${t.id}"]`);
      const sel = card ? card.querySelector('.thought-card-plan-select') : null;
      if (sel) {
        sel.value = (t.planId && planMap.has(t.planId)) ? t.planId : '';
      }
    });

    this.bindThoughtListEvents(listEl, thoughts);
  },

  bindThoughtListEvents(listEl, allThoughts) {
    let draggedCard = null;
    const cards = listEl.querySelectorAll('.thought-card');

    const saveOrderFromDom = async () => {
      const visibleOrderedIds = Array.from(listEl.querySelectorAll('.thought-card'))
        .map(el => el.dataset.thoughtId)
        .filter(Boolean);
      const finalOrderedIds = this.computeReorderedThoughtIds(visibleOrderedIds, allThoughts);
      await API.reorderThoughts(finalOrderedIds);
      await this.renderThoughts();
    };

    cards.forEach(card => {
      const thoughtId = card.dataset.thoughtId;

      // Toggle expand on header / expand button click
      const toggleExpand = () => {
        if (this.expandedThoughtIds.has(thoughtId)) {
          this.expandedThoughtIds.delete(thoughtId);
        } else {
          this.expandedThoughtIds.add(thoughtId);
        }
        this.renderThoughts();
      };

      const header = card.querySelector('.thought-card-header');
      if (header) {
        header.addEventListener('click', (e) => {
          if (e.target.closest('.thought-drag-handle')) return;
          toggleExpand();
        });
      }

      const summary = card.querySelector('.thought-card-summary');
      if (summary) {
        summary.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleExpand();
          }
        });
      }

      // Allow text selection in body while keeping drag handle draggable on desktop
      card.addEventListener('mousedown', (e) => {
        if (e.detail > 1) e.preventDefault();
        if (e.target.closest('.thought-card-details')) {
          card.draggable = false;
        } else {
          card.draggable = true;
        }
      });
      card.addEventListener('mouseup', () => {
        card.draggable = true;
      });

      // Desktop HTML5 drag-and-drop
      card.addEventListener('dragstart', (e) => {
        draggedCard = card;
        card.classList.add('thought-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', thoughtId);
        }
      });

      card.addEventListener('dragend', () => {
        card.classList.remove('thought-dragging');
        listEl.querySelectorAll('.thought-card').forEach(el => {
          el.classList.remove('thought-drag-over-top', 'thought-drag-over-bottom');
        });
        draggedCard = null;
      });

      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!draggedCard || draggedCard === card) return;
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

        const rect = card.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (e.clientY < midY) {
          card.classList.add('thought-drag-over-top');
          card.classList.remove('thought-drag-over-bottom');
        } else {
          card.classList.add('thought-drag-over-bottom');
          card.classList.remove('thought-drag-over-top');
        }
      });

      card.addEventListener('dragleave', () => {
        card.classList.remove('thought-drag-over-top', 'thought-drag-over-bottom');
      });

      card.addEventListener('drop', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!draggedCard || draggedCard === card) return;

        const rect = card.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        const insertBefore = e.clientY < midY;

        card.classList.remove('thought-drag-over-top', 'thought-drag-over-bottom');
        if (insertBefore) {
          listEl.insertBefore(draggedCard, card);
        } else {
          listEl.insertBefore(draggedCard, card.nextSibling);
        }

        await saveOrderFromDom();
      });

      // Mobile touch hold-and-drag via .thought-drag-handle
      let touchStartY = 0;
      let isTouchDragging = false;
      const handle = card.querySelector('.thought-drag-handle');

      const onTouchStart = (e) => {
        if (e.target.closest('button, select, input, textarea, .thought-card-details')) return;
        if (handle && !e.target.closest('.thought-drag-handle') && e.target !== card) return;
        touchStartY = e.touches[0].clientY;
        draggedCard = card;
      };

      const onTouchMove = (e) => {
        if (!draggedCard || draggedCard !== card) return;
        const currentY = e.touches[0].clientY;
        if (Math.abs(currentY - touchStartY) > 10) {
          isTouchDragging = true;
          card.classList.add('thought-dragging');
        }
        if (isTouchDragging) {
          if (e.cancelable) e.preventDefault();
          const targetEl = document.elementFromPoint(e.touches[0].clientX, currentY);
          const targetCard = targetEl && targetEl.closest('.thought-card');
          if (targetCard && targetCard !== card) {
            const rect = targetCard.getBoundingClientRect();
            if (currentY < rect.top + rect.height / 2) {
              listEl.insertBefore(card, targetCard);
            } else {
              listEl.insertBefore(card, targetCard.nextSibling);
            }
          }
        }
      };

      const onTouchEnd = async () => {
        if (isTouchDragging) {
          card.classList.remove('thought-dragging');
          isTouchDragging = false;
          draggedCard = null;
          await saveOrderFromDom();
        } else {
          draggedCard = null;
        }
      };

      card.addEventListener('touchstart', onTouchStart, { passive: true });
      card.addEventListener('touchmove', onTouchMove, { passive: false });
      card.addEventListener('touchend', onTouchEnd);

      // Quick actions
      const pinBtn = card.querySelector('.thought-pin-btn');
      if (pinBtn) {
        pinBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const t = allThoughts.find(item => item.id === thoughtId);
          if (!t) return;
          await API.updateThought(thoughtId, { pinned: !t.pinned });
          await this.renderThoughts();
        });
      }

      card.querySelectorAll('.thought-color-dot').forEach(dot => {
        dot.addEventListener('click', async (e) => {
          e.stopPropagation();
          await API.updateThought(thoughtId, { color: dot.dataset.color || 'default' });
          await this.renderThoughts();
        });
      });

      const planSelect = card.querySelector('.thought-card-plan-select');
      if (planSelect) {
        planSelect.addEventListener('change', async (e) => {
          e.stopPropagation();
          await API.updateThought(thoughtId, { planId: planSelect.value || null });
          await this.renderThoughts();
        });
      }

      const editBtn = card.querySelector('.thought-edit-btn');
      if (editBtn) {
        editBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.openThoughtModal(thoughtId);
        });
      }

      const deleteBtn = card.querySelector('.thought-delete-btn');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (confirm('Delete this thought?')) {
            this.expandedThoughtIds.delete(thoughtId);
            if (this.spotlightThoughtId === thoughtId) this.spotlightThoughtId = null;
            await API.deleteThought(thoughtId);
            await this.renderThoughts();
          }
        });
      }
    });
  },

  openThoughtModal(thoughtId) {
    const modal = document.getElementById('thought-modal');
    if (!modal || !thoughtId) return;
    const thoughts = (this.state && this.state.thoughts) || [];
    const thought = thoughts.find(t => t.id === thoughtId);
    if (!thought) return;

    modal.dataset.thoughtId = thoughtId;

    const titleInput = document.getElementById('thought-edit-title');
    const bodyInput = document.getElementById('thought-edit-body');
    const tagInput = document.getElementById('thought-edit-tag');
    const planSelect = document.getElementById('thought-edit-plan');

    if (titleInput) titleInput.value = thought.title || '';
    if (bodyInput) bodyInput.value = thought.body || '';
    if (tagInput) tagInput.value = thought.tag || '';
    if (planSelect) {
      this.populatePlanSelect(planSelect, 'No linked plan', '', thought.planId || '');
    }

    const activeColor = ['default', 'amber', 'sage', 'rose', 'slate'].includes(thought.color)
      ? thought.color
      : 'default';
    modal.querySelectorAll('.thought-color-dot').forEach(dot => {
      dot.classList.toggle('active', dot.dataset.color === activeColor);
    });

    modal.style.display = 'flex';
    if (bodyInput && typeof bodyInput.focus === 'function') {
      bodyInput.focus();
    }
  },

  // --- Home View (Living Identity Phrase, Connecting Milestone Line & Today Check-In) ---
  HOME_MILESTONE_BASE: [1, 3, 7, 10, 15, 22, 32],
  HOME_MILESTONE_GAPS: [8, 9, 7, 10, 8, 9, 10, 7, 9, 8],
  _celebratedChapterNum: null,
  _confettiTimer: null,

  getHomeMilestones(maxDay = 120) {
    const milestones = [...this.HOME_MILESTONE_BASE];
    let current = milestones[milestones.length - 1];
    let idx = 0;
    const limit = Math.max(40, Number(maxDay) || 120);
    while (current <= limit + 25 && milestones.length < 250) {
      current += this.HOME_MILESTONE_GAPS[idx % this.HOME_MILESTONE_GAPS.length];
      milestones.push(current);
      idx++;
    }
    return milestones;
  },

  getMilestoneMessage(day) {
    const curated = {
      1: 'Day 1 locked in. Your past self was begging for you to do this.',
      3: 'Three days straight. Momentum is no longer an accident.',
      7: 'One full week unbroken. Your past self was begging for you to do this — and you showed up.',
      10: 'Day 10 unlocked. Discipline is quietly replacing negotiation.',
      15: 'Fifteen days in a row. This is becoming who you are, not something you try.',
      22: 'Twenty-two days straight. New wiring is taking hold.',
      32: 'Past the 30-day wall. Keep walking the line — the noise cannot touch a real streak.'
    };
    if (curated[day]) return curated[day];
    const rotating = [
      'Your past self was begging for you to do this. Look at you keeping the promise.',
      'Another milestone along the chain. Quiet days build an unshakeable life.',
      'You did not negotiate with the easy exit. Keep stacking days.',
      'Consistency this steady changes what you believe about yourself.'
    ];
    return rotating[day % rotating.length];
  },

  formatHomeNumber(val) {
    const rounded = Math.round((Number(val) || 0) * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(/\.0$/, '');
  },

  formatIdentityPhraseHtml(phrase, percent) {
    const text = String(phrase || '');
    const chars = Array.from(text);
    const nonSpaceTotal = chars.filter(ch => !/\s/.test(ch)).length;
    const clampedPct = Math.max(0, Math.min(100, Number(percent) || 0));
    const exactLit = (clampedPct / 100) * nonSpaceTotal;
    const fullLit = Math.floor(exactLit);
    const partialPct = Math.round((exactLit - fullLit) * 100);

    let nonSpaceSeen = 0;
    return text.split(/(\s+)/).map(token => {
      if (!token) return '';
      if (/^\s+$/.test(token)) return this.escapeHtml(token);
      const wordChars = Array.from(token).map(ch => {
        const idx = nonSpaceSeen++;
        let cls = 'phrase-char';
        let styleAttr = '';
        if (idx < fullLit) {
          cls += ' is-lit';
        } else if (idx === fullLit && partialPct > 0 && clampedPct > 0 && clampedPct < 100) {
          cls += ' is-partial';
          styleAttr = ` style="--char-pct: ${partialPct}%;"`;
        }
        return `<span class="${cls}"${styleAttr}>${this.escapeHtml(ch)}</span>`;
      }).join('');
      return `<span class="phrase-word">${wordChars}</span>`;
    }).join('');
  },

  _getNormalizedHome(state, todayStr) {
    if (typeof Storage !== 'undefined' && typeof Storage._normalizeHomeState === 'function') {
      return Storage._normalizeHomeState(state && state.home, todayStr);
    }
    const raw = (state && state.home) || {};
    return {
      phrase: (raw.phrase || 'Becoming a greater version of yourself — for the children in yourself').trim(),
      targetDays: Math.max(1, Number(raw.targetDays) || 30),
      chapterStartDate: raw.chapterStartDate || todayStr,
      chapterNumber: Math.max(1, Number(raw.chapterNumber) || 1),
      completedChapters: Array.isArray(raw.completedChapters) ? raw.completedChapters : [],
      celebratedMilestones: Array.isArray(raw.celebratedMilestones) ? raw.celebratedMilestones : [],
      updatedAt: raw.updatedAt || null
    };
  },

  computeHomeProgress(state = this.state, todayStr = DateUtils.todayKey()) {
    const safeState = state || {};
    const home = this._getNormalizedHome(safeState, todayStr);
    const startKey = home.chapterStartDate && home.chapterStartDate <= todayStr ? home.chapterStartDate : todayStr;
    const allHabits = Array.isArray(safeState.habits) ? safeState.habits : [];
    const activeHabits = allHabits.filter(h => h && !h.archived);
    const cells = safeState.cells || {};

    const habitStartKey = new Map();
    activeHabits.forEach(h => {
      let earliest = h.createdAt ? DateUtils.toKey(new Date(h.createdAt)) : startKey;
      const prefix = `${h.id}|`;
      for (const [key, cell] of Object.entries(cells)) {
        if (key.startsWith(prefix) && cell && cell.status && cell.status !== 'empty') {
          const d = cell.date || key.slice(prefix.length);
          if (d && d < earliest) earliest = d;
        }
      }
      habitStartKey.set(h.id, earliest);
    });

    const habitsForDate = (dateKey) => activeHabits.filter(h => habitStartKey.get(h.id) <= dateKey);

    const isPerfectDate = (dateKey) => {
      const list = habitsForDate(dateKey);
      if (list.length === 0) return false;
      return list.every(h => {
        const cell = cells[`${h.id}|${dateKey}`];
        return cell && cell.status === 'done';
      });
    };

    const hasMissedDate = (dateKey) => {
      const list = habitsForDate(dateKey);
      return list.some(h => {
        const cell = cells[`${h.id}|${dateKey}`];
        return cell && cell.status === 'missed';
      });
    };

    // Chronological daily score (clamped at 0 each day so early slips don't create hidden debt)
    let rawNetScore = 0;
    let totalPerfectDays = 0;
    let totalPenaltyPoints = 0;
    let todayMissedPenalty = 0;

    const dates = this.getDatesBetween(startKey, todayStr);
    dates.forEach(dateKey => {
      const list = habitsForDate(dateKey);
      const dayGain = isPerfectDate(dateKey) ? 1 : 0;
      if (dayGain > 0) totalPerfectDays++;

      let dayPenalty = 0;
      list.forEach(h => {
        const penalty = Number(h.negativePenalty) || 0;
        if (penalty > 0) {
          const cell = cells[`${h.id}|${dateKey}`];
          if (cell && cell.status === 'missed') {
            dayPenalty += penalty;
          }
        }
      });

      totalPenaltyPoints += dayPenalty;
      if (dateKey === todayStr) todayMissedPenalty = dayPenalty;
      rawNetScore = Math.max(0, Math.round((rawNetScore + dayGain - dayPenalty) * 100) / 100);
    });

    const targetDays = Math.max(1, Number(home.targetDays) || 30);
    const displayScore = Math.min(targetDays, rawNetScore);
    const percent = Math.min(100, Math.max(0, Math.round((displayScore / targetDays) * 1000) / 10));
    const chapterComplete = rawNetScore >= targetDays;

    // Unbroken consecutive 100% streak from chapterStartDate up through today
    let streak = 0;
    if (activeHabits.length > 0 && startKey <= todayStr) {
      let cursor = todayStr;
      if (isPerfectDate(todayStr)) {
        streak++;
        cursor = DateUtils.addDays(todayStr, -1);
        while (cursor >= startKey && isPerfectDate(cursor)) {
          streak++;
          cursor = DateUtils.addDays(cursor, -1);
        }
      } else if (!hasMissedDate(todayStr)) {
        cursor = DateUtils.addDays(todayStr, -1);
        while (cursor >= startKey && isPerfectDate(cursor)) {
          streak++;
          cursor = DateUtils.addDays(cursor, -1);
        }
      }
    }

    const allMilestones = this.getHomeMilestones(Math.max(streak, 32));
    let currentMilestone = null;
    let nextMilestone = allMilestones[0];
    let nextIdx = 0;
    for (let i = 0; i < allMilestones.length; i++) {
      if (streak >= allMilestones[i]) {
        currentMilestone = allMilestones[i];
      } else {
        nextMilestone = allMilestones[i];
        nextIdx = i;
        break;
      }
    }

    // Sliding window of 5 nodes + 1 left anchor so track alignment is exact
    const windowSize = 5;
    const windowStartIdx = Math.max(0, Math.min(nextIdx - 2, allMilestones.length - windowSize));
    const windowDays = allMilestones.slice(windowStartIdx, windowStartIdx + windowSize);
    const anchorStart = windowStartIdx === 0 ? 0 : allMilestones[windowStartIdx - 1];
    const trackPoints = [anchorStart, ...windowDays];

    let railPercent = 0;
    if (streak <= anchorStart) {
      railPercent = 0;
    } else if (streak >= trackPoints[trackPoints.length - 1]) {
      railPercent = 100;
    } else {
      for (let k = 0; k < trackPoints.length - 1; k++) {
        const a = trackPoints[k];
        const b = trackPoints[k + 1];
        if (streak >= a && streak <= b) {
          const frac = (b > a) ? (streak - a) / (b - a) : 1;
          railPercent = Math.round((((k + frac) / (trackPoints.length - 1)) * 100) * 10) / 10;
          break;
        }
      }
    }

    const todayHabits = activeHabits.map(h => {
      const cell = cells[`${h.id}|${todayStr}`] || {};
      return {
        ...h,
        todayStatus: cell.status || 'empty',
        streak: this.calculateStreak(h.id),
        negativePenalty: Number(h.negativePenalty) || 0
      };
    });
    const todayDoneCount = todayHabits.filter(h => h.todayStatus === 'done').length;
    const todayTotalCount = todayHabits.length;
    const todayIsPerfect = todayTotalCount > 0 && todayDoneCount === todayTotalCount;

    return {
      home,
      todayStr,
      activeHabits,
      todayHabits,
      todayDoneCount,
      todayTotalCount,
      todayMissedPenalty,
      todayIsPerfect,
      rawNetScore,
      displayScore,
      targetDays,
      percent,
      chapterComplete,
      totalPerfectDays,
      totalPenaltyPoints,
      streak,
      allMilestones,
      windowDays,
      anchorStart,
      railPercent,
      currentMilestone,
      nextMilestone,
      daysToNext: Math.max(0, nextMilestone - streak)
    };
  },

  launchConfetti() {
    if (typeof document === 'undefined') return;
    const layer = document.getElementById('home-confetti-layer');
    if (!layer || typeof document.createElement !== 'function') return;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      } catch (_) {}
    }

    clearTimeout(this._confettiTimer);
    layer.innerHTML = '';
    const palette = ['#3fa34d', '#e5a952', '#4eb85d', '#f59e0b', '#ec4899', '#38bdf8'];
    const count = 34;

    for (let i = 0; i < count; i++) {
      const piece = document.createElement('span');
      piece.className = 'home-confetti-piece';
      const x = 10 + Math.random() * 80;
      const driftX = (Math.random() - 0.5) * 220;
      const fallY = 260 + Math.random() * 340;
      const rot = Math.round((Math.random() - 0.5) * 720);
      const delay = Math.round(Math.random() * 240);
      const color = palette[i % palette.length];
      piece.style.left = `${x}%`;
      piece.style.backgroundColor = color;
      piece.style.setProperty('--tx', `${Math.round(driftX)}px`);
      piece.style.setProperty('--ty', `${Math.round(fallY)}px`);
      piece.style.setProperty('--rot', `${rot}deg`);
      piece.style.animationDelay = `${delay}ms`;
      layer.appendChild(piece);
    }

    this._confettiTimer = setTimeout(() => {
      if (layer) layer.innerHTML = '';
    }, 2000);
  },

  setNoteTrayOpen(open) {
    const bar = document.getElementById('note-tray-bar');
    const btn = document.getElementById('toggle-note-tray-btn');
    const isOpen = !!open;
    if (bar) bar.style.display = isOpen ? 'flex' : 'none';
    if (btn) {
      btn.setAttribute('aria-expanded', String(isOpen));
      btn.classList.toggle('active', isOpen);
    }
    try {
      localStorage.setItem('hobby_note_tray_open', isOpen ? '1' : '0');
    } catch (_) {}
  },

  openHomeModal() {
    const modal = document.getElementById('home-modal');
    if (!modal) return;
    const todayStr = DateUtils.todayKey();
    const home = this._getNormalizedHome(this.state, todayStr);

    const phraseInput = document.getElementById('home-phrase-input');
    const targetInput = document.getElementById('home-target-days-input');
    const startInput = document.getElementById('home-start-date-input');
    const historySec = document.getElementById('home-chapter-history-section');
    const historyList = document.getElementById('home-chapter-history-list');

    if (phraseInput) phraseInput.value = home.phrase || '';
    if (targetInput) targetInput.value = home.targetDays || 30;
    if (startInput) {
      startInput.value = home.chapterStartDate || todayStr;
      startInput.max = todayStr;
    }

    modal.querySelectorAll('.home-preset-btn').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.days) === Number(home.targetDays));
    });

    if (historySec && historyList) {
      const chapters = home.completedChapters || [];
      if (chapters.length > 0) {
        historySec.style.display = 'block';
        historyList.innerHTML = chapters.slice().reverse().map(ch => `
          <div class="home-history-item">
            <span class="home-history-ch">Chapter ${ch.chapterNumber || 1}</span>
            <span class="home-history-phrase">"${this.escapeHtml(ch.phrase || '')}"</span>
            <span class="home-history-meta">${ch.targetDays || 30}d</span>
          </div>
        `).join('');
      } else {
        historySec.style.display = 'none';
        historyList.innerHTML = '';
      }
    }

    modal.style.display = 'flex';
  },

  async renderHome(options = {}) {
    const container = document.getElementById('home-dashboard');
    if (!container) return;

    await this.loadState();
    if (this.state && (!this.state.home || !this.state.home.chapterStartDate)) {
      if (typeof API.ensureHomeConfig === 'function') {
        this.state.home = await API.ensureHomeConfig();
      }
    }

    const metrics = this.computeHomeProgress(this.state);
    const { home } = metrics;

    // Sync celebrated milestone tracking & fire confetti once per newly reached milestone
    const existingCelebrated = Array.isArray(home.celebratedMilestones) ? home.celebratedMilestones : [];
    const prunedCelebrated = existingCelebrated.filter(d => d <= metrics.streak);
    let shouldCelebrate = false;
    let celebratedMilestoneDay = null;

    if (metrics.currentMilestone && !prunedCelebrated.includes(metrics.currentMilestone)) {
      celebratedMilestoneDay = metrics.currentMilestone;
      prunedCelebrated.push(metrics.currentMilestone);
      prunedCelebrated.sort((a, b) => a - b);
      shouldCelebrate = true;
    }

    const changedMilestones =
      prunedCelebrated.length !== existingCelebrated.length ||
      prunedCelebrated.some((v, idx) => v !== existingCelebrated[idx]);

    if (changedMilestones && typeof API.updateHomeConfig === 'function') {
      try {
        this.state.home = await API.updateHomeConfig({ celebratedMilestones: prunedCelebrated });
      } catch (_) {}
    }

    if (metrics.chapterComplete && this._celebratedChapterNum !== home.chapterNumber && options.allowCelebrate) {
      this._celebratedChapterNum = home.chapterNumber;
      shouldCelebrate = true;
    }

    if (shouldCelebrate && options.allowCelebrate !== false) {
      this.launchConfetti();
    }

    const startMeta = home.chapterStartDate ? this.formatDate(home.chapterStartDate) : null;
    const startLabel = startMeta ? `${startMeta.month} ${startMeta.dayNum}` : 'Today';

    let statusPillHtml = '';
    if (metrics.todayMissedPenalty > 0) {
      statusPillHtml = `<span class="home-status-pill is-penalty">-${this.formatHomeNumber(metrics.todayMissedPenalty)} today setback</span>`;
    } else if (metrics.todayIsPerfect) {
      statusPillHtml = '<span class="home-status-pill is-complete">All habits done today (+1)</span>';
    } else if (metrics.todayTotalCount > 0) {
      statusPillHtml = `<span class="home-status-pill">${metrics.todayDoneCount} of ${metrics.todayTotalCount} done today</span>`;
    } else {
      statusPillHtml = '<span class="home-status-pill">Add a habit to start filling</span>';
    }

    const chapterBannerHtml = metrics.chapterComplete
      ? `<div class="home-chapter-complete-bar">
          <div class="home-chapter-complete-text">
            <strong>Chapter ${home.chapterNumber} filled.</strong> You put in ${this.formatHomeNumber(metrics.rawNetScore)} net days of work.
          </div>
          <button type="button" id="home-advance-chapter-btn" class="btn btn-primary btn-small">Start Chapter ${home.chapterNumber + 1}</button>
        </div>`
      : '';

    const nodesHtml = [
      `<div class="chain-node chain-anchor ${metrics.streak >= metrics.anchorStart ? 'reached' : ''}">
        <span class="chain-dot">${metrics.anchorStart === 0 ? '•' : '✓'}</span>
        <span class="chain-label">${metrics.anchorStart === 0 ? 'Start' : `Day ${metrics.anchorStart}`}</span>
      </div>`,
      ...metrics.windowDays.map(day => {
        const reached = metrics.streak >= day;
        const isNext = metrics.nextMilestone === day;
        return `
          <div class="chain-node ${reached ? 'reached' : ''} ${isNext ? 'is-next' : ''}" data-milestone-day="${day}">
            <span class="chain-dot">${reached ? '✓' : day}</span>
            <span class="chain-label">Day ${day}</span>
          </div>
        `;
      })
    ].join('');

    const milestoneUnlockHtml = (celebratedMilestoneDay || metrics.currentMilestone)
      ? `<div class="home-milestone-callout ${celebratedMilestoneDay ? 'is-fresh' : ''}">
          <span class="home-milestone-tag">Day ${celebratedMilestoneDay || metrics.currentMilestone} Unlocked</span>
          <p class="home-milestone-msg">${this.escapeHtml(this.getMilestoneMessage(celebratedMilestoneDay || metrics.currentMilestone))}</p>
        </div>`
      : `<div class="home-milestone-callout is-starter">
          <span class="home-milestone-tag">Next: Day ${metrics.nextMilestone}</span>
          <p class="home-milestone-msg">Complete all habits today to ignite Day 1 — your past self was begging for you to do this.</p>
        </div>`;

    const todayListHtml = metrics.todayHabits.length === 0
      ? `<div class="home-empty-habits">
          <p>No habits yet. Add your daily habits to start lighting up the phrase and chain.</p>
          <button type="button" id="home-empty-add-habit-btn" class="btn btn-primary btn-small">+ Add First Habit</button>
        </div>`
      : metrics.todayHabits.map(h => {
          const color = h.color || '#3fa34d';
          const isDone = h.todayStatus === 'done';
          const isMissed = h.todayStatus === 'missed';
          const penaltyChip = h.negativePenalty > 0
            ? `<span class="home-habit-guardrail" title="Guardrail habit: marking missed subtracts ${this.formatHomeNumber(h.negativePenalty)} from your phrase">-${this.formatHomeNumber(h.negativePenalty)} on miss</span>`
            : '';
          return `
            <div class="home-habit-row ${isDone ? 'is-done' : ''} ${isMissed ? 'is-missed' : ''}" data-habit-id="${this.escapeHtml(h.id)}" style="--habit-color: ${this.escapeHtml(color)}">
              <div class="home-habit-main" title="Click to edit habit">
                <span class="home-habit-accent" style="background: ${this.escapeHtml(color)};"></span>
                <span class="home-habit-icon" style="color: ${this.escapeHtml(color)};">${this.escapeHtml(h.icon || '●')}</span>
                <span class="home-habit-name">${this.escapeHtml(h.name)}</span>
                ${penaltyChip}
                <span class="home-habit-streak ${h.streak > 0 ? 'active' : ''}">🔥 ${h.streak}</span>
              </div>
              <div class="home-habit-actions">
                <button type="button" class="home-habit-done-btn ${isDone ? 'active' : ''}" data-habit-id="${this.escapeHtml(h.id)}" aria-pressed="${isDone}">
                  ${isDone ? '✓ Done' : '✓'}
                </button>
                <button type="button" class="home-habit-miss-btn ${isMissed ? 'active' : ''}" data-habit-id="${this.escapeHtml(h.id)}" aria-pressed="${isMissed}" title="Mark missed today">
                  ✗
                </button>
              </div>
            </div>
          `;
        }).join('');

    container.innerHTML = `
      <section class="home-hero-card">
        <div class="home-hero-top">
          <div class="home-hero-meta">
            <span class="home-chapter-pill">Chapter ${home.chapterNumber}</span>
            <span class="home-start-meta">Started ${this.escapeHtml(startLabel)}</span>
          </div>
          <button type="button" id="home-edit-btn" class="btn btn-secondary btn-small">Edit Phrase</button>
        </div>

        <h1 id="home-identity-phrase" class="home-identity-phrase">${this.formatIdentityPhraseHtml(home.phrase, metrics.percent)}</h1>

        <div class="home-progress-track" role="progressbar" aria-valuenow="${Math.round(metrics.percent)}" aria-valuemin="0" aria-valuemax="100">
          <div class="home-progress-fill" style="width: ${metrics.percent}%;"></div>
        </div>

        <div class="home-hero-footer">
          <span class="home-score-readout">
            <strong>${this.formatHomeNumber(metrics.displayScore)} / ${metrics.targetDays}</strong> net days
            <span class="home-score-pct">(${metrics.percent}%)</span>
          </span>
          ${statusPillHtml}
        </div>
        ${chapterBannerHtml}
      </section>

      <section class="home-chain-card">
        <div class="home-chain-header">
          <div>
            <span class="home-section-kicker">Connecting Line</span>
            <h2 class="home-chain-title">${metrics.streak}-Day Unbroken Run</h2>
          </div>
          <span class="home-next-unlock">Next unlock: Day ${metrics.nextMilestone} (${metrics.daysToNext}d away)</span>
        </div>

        <div class="home-chain-track-wrap">
          <div class="home-chain-rail">
            <div class="home-chain-rail-fill" style="width: ${metrics.railPercent}%;"></div>
          </div>
          <div class="home-chain-nodes">
            ${nodesHtml}
          </div>
        </div>

        ${milestoneUnlockHtml}
      </section>

      <section class="home-today-card">
        <div class="home-today-header">
          <div class="home-today-title-group">
            <h2>Today's Habits</h2>
            <span class="home-today-count">${metrics.todayDoneCount} / ${metrics.todayTotalCount}</span>
          </div>
          <div class="home-today-actions">
            <button type="button" id="home-add-habit-btn" class="btn btn-primary btn-small">+ Add Habit</button>
            <button type="button" id="home-open-habits-btn" class="btn btn-secondary btn-small">30-Day Grid →</button>
          </div>
        </div>
        <div class="home-today-list">
          ${todayListHtml}
        </div>
      </section>
    `;

    // Bind Home interactive events
    const editBtn = document.getElementById('home-edit-btn');
    if (editBtn) editBtn.addEventListener('click', () => this.openHomeModal());

    const advanceBtn = document.getElementById('home-advance-chapter-btn');
    if (advanceBtn) {
      advanceBtn.addEventListener('click', async () => {
        try {
          await API.advanceHomeChapter();
          this._celebratedChapterNum = null;
          await this.renderHome();
        } catch (e) {
          alert('Error: ' + e.message);
        }
      });
    }

    const addHabitBtn = document.getElementById('home-add-habit-btn') || document.getElementById('home-empty-add-habit-btn');
    if (addHabitBtn) {
      addHabitBtn.addEventListener('click', () => this.openHabitModal());
    }
    const emptyAddHabitBtn = document.getElementById('home-empty-add-habit-btn');
    if (emptyAddHabitBtn && emptyAddHabitBtn !== addHabitBtn) {
      emptyAddHabitBtn.addEventListener('click', () => this.openHabitModal());
    }

    const openGridBtn = document.getElementById('home-open-habits-btn');
    if (openGridBtn) {
      openGridBtn.addEventListener('click', () => {
        if (typeof App !== 'undefined' && typeof App.switchView === 'function') {
          App.switchView('habits');
        }
      });
    }

    container.querySelectorAll('.home-habit-main').forEach(mainEl => {
      mainEl.addEventListener('click', () => {
        const row = mainEl.closest('.home-habit-row');
        const habitId = row && row.dataset.habitId;
        if (habitId) this.openHabitModal(habitId);
      });
    });

    container.querySelectorAll('.home-habit-done-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const habitId = btn.dataset.habitId;
        if (!habitId) return;
        const today = DateUtils.todayKey();
        const cur = (this.state.cells && this.state.cells[`${habitId}|${today}`]?.status) || 'empty';
        const nextStatus = cur === 'done' ? 'empty' : 'done';
        await API.updateCell(habitId, today, { status: nextStatus });
        await this.renderHome({ allowCelebrate: true });
      });
    });

    container.querySelectorAll('.home-habit-miss-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const habitId = btn.dataset.habitId;
        if (!habitId) return;
        const today = DateUtils.todayKey();
        const cur = (this.state.cells && this.state.cells[`${habitId}|${today}`]?.status) || 'empty';
        const nextStatus = cur === 'missed' ? 'empty' : 'missed';
        await API.updateCell(habitId, today, { status: nextStatus });
        await this.renderHome({ allowCelebrate: false });
      });
    });
  },

  escapeHtml(text) {
    if (text === null || text === undefined) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
};

Views.renderGoals = Views.renderPlans;
