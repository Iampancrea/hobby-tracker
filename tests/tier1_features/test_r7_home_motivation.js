'use strict';

const { describe, test, beforeEach, afterEach } = require('../runner');
const assert = require('../helpers/assert');
const { bootApp } = require('../helpers/env');

describe('Tier 1: Feature R7 - Home Motivation Engine, Guardrail Penalties & Declutter', () => {
  let env;

  beforeEach(async () => {
    env = await bootApp({ systemDate: '2026-11-30' });
    await env.unlockVault('TestPassword123!');
  });

  afterEach(() => {
    if (env) env.teardown();
  });

  test('T1-R7-01: App unlocks onto Home view by default with quote banner visible', async () => {
    const homeView = env.document.getElementById('view-home');
    assert.domVisible(env.document, homeView, '#view-home must be visible after unlock');
    assert.ok(env.document.title.includes('Home'), `Title must include Home, got "${env.document.title}"`);

    const banner = env.document.getElementById('top-quote-banner');
    assert.domVisible(env.document, banner, '#top-quote-banner must remain visible on Home');

    const phraseEl = env.document.getElementById('home-identity-phrase');
    assert.ok(phraseEl && phraseEl.textContent.trim().length > 0, 'Living identity phrase must render on Home');
  });

  test('T1-R7-02: Milestone sequence includes 1,3,7,10,15,22,32 and 7-10 day gaps afterward', async () => {
    const list = Array.from(env.Views.getHomeMilestones(120));
    assert.deepStrictEqual(list.slice(0, 7), [1, 3, 7, 10, 15, 22, 32]);

    for (let i = 7; i < list.length; i++) {
      const gap = list[i] - list[i - 1];
      assert.ok(gap >= 7 && gap <= 10, `Milestone gap at index ${i} must be 7-10 days, got ${gap}`);
    }
  });

  test('T1-R7-03: All-or-nothing fill, partial stall, and custom per-habit negative penalty', async () => {
    // Configure chapter starting 2026-11-26 (4-day window ending 2026-11-30) with target 10
    await env.Storage.updateHomeConfig({
      phrase: 'Becoming unstoppable',
      targetDays: 10,
      chapterStartDate: '2026-11-26'
    });

    const h1 = await env.Storage.createHabit({ name: 'Workout', icon: '💪', color: '#3fa34d' });
    const h2 = await env.Storage.createHabit({ name: 'Clean Mind', icon: '🛡️', color: '#e03e3e', negativePenalty: 2 });

    // Nov 26: both done -> +1 (score 1)
    await env.Storage.setHabitStatus(h1.id, '2026-11-26', 'done');
    await env.Storage.setHabitStatus(h2.id, '2026-11-26', 'done');

    // Nov 27: both done -> +1 (score 2)
    await env.Storage.setHabitStatus(h1.id, '2026-11-27', 'done');
    await env.Storage.setHabitStatus(h2.id, '2026-11-27', 'done');

    // Nov 28: only h1 done, h2 empty -> partial day, +0 (score remains 2)
    await env.Storage.setHabitStatus(h1.id, '2026-11-28', 'done');

    // Nov 29: h1 done, h2 missed (guardrail -2) -> score 2 - 2 = 0
    await env.Storage.setHabitStatus(h1.id, '2026-11-29', 'done');
    await env.Storage.setHabitStatus(h2.id, '2026-11-29', 'missed');

    // Nov 30 (today): both done -> +1 (chronological clamp means net score becomes 1)
    await env.Storage.setHabitStatus(h1.id, '2026-11-30', 'done');
    await env.Storage.setHabitStatus(h2.id, '2026-11-30', 'done');

    await env.Views.renderHome({ allowCelebrate: true });
    const metrics = env.Views.computeHomeProgress(env.Views.state, '2026-11-30');

    assert.strictEqual(metrics.totalPerfectDays, 3, 'Must count 3 perfect days (Nov 26, 27, 30)');
    assert.strictEqual(metrics.totalPenaltyPoints, 2, 'Must count 2 negative penalty points from Nov 29');
    assert.strictEqual(metrics.rawNetScore, 1, 'Net score must equal 1 with chronological clamping');
    assert.strictEqual(metrics.percent, 10, '1 / 10 target days must equal 10%');
    assert.strictEqual(metrics.streak, 1, 'Nov 29 miss broke earlier streak; Nov 30 starts 1-day run');
    assert.strictEqual(metrics.nextMilestone, 3, 'At 1-day streak, next milestone must be Day 3');
  });

  test('T1-R7-04: Home Today strip toggles habit status and Habit modal persists negativePenalty', async () => {
    env.Views.openHabitModal();
    env.document.getElementById('habit-name').value = 'No Doomscroll';
    const negCheck = env.document.getElementById('habit-negative-enabled');
    const negVal = env.document.getElementById('habit-negative-penalty');
    negCheck.checked = true;
    negVal.value = '3.5';
    env.click('#save-habit-btn');
    await new Promise(r => setTimeout(r, 25));

    await env.Views.renderHome();
    const row = env.document.querySelector('.home-habit-row');
    assert.ok(row, 'Created habit must appear in Home Today strip');
    assert.domContains(env.document, row, '-3.5 on miss', 'Guardrail penalty badge must render');

    const doneBtn = row.querySelector('.home-habit-done-btn');
    env.click(doneBtn);
    await new Promise(r => setTimeout(r, 25));

    const state = await env.Storage.getRawState();
    const habit = state.habits[0];
    assert.strictEqual(habit.negativePenalty, 3.5, 'Habit negativePenalty must persist');
    assert.strictEqual(state.cells[`${habit.id}|2026-11-30`]?.status, 'done', 'Home button must mark today done');
  });

  test('T1-R7-05: Chapter completion, advancement, and Sync.mergeStates Home merge', async () => {
    await env.Storage.updateHomeConfig({
      phrase: 'Phase One Phrase',
      targetDays: 1,
      chapterStartDate: '2026-11-30'
    });
    const h = await env.Storage.createHabit({ name: 'Read', icon: '📚', color: '#3fa34d' });
    await env.Storage.setHabitStatus(h.id, '2026-11-30', 'done');
    await env.Views.renderHome();

    const advBtn = env.document.getElementById('home-advance-chapter-btn');
    assert.ok(advBtn, 'Chapter complete bar must show advance button at 100%');
    env.click(advBtn);
    await new Promise(r => setTimeout(r, 25));

    const updatedState = await env.Storage.getRawState();
    assert.strictEqual(updatedState.home.chapterNumber, 2, 'Chapter number must advance to 2');
    assert.strictEqual(updatedState.home.completedChapters.length, 1, 'Completed chapter must be archived');

    // Sync merge test: newer remote home wins
    const newerRemote = {
      ...updatedState,
      home: {
        ...updatedState.home,
        phrase: 'Synced Phrase From Phone',
        targetDays: 60,
        updatedAt: new Date(Date.now() + 60000).toISOString()
      }
    };
    const merged = env.Sync.mergeStates(updatedState, newerRemote);
    assert.strictEqual(merged.home.phrase, 'Synced Phrase From Phone', 'Sync must pick newer Home phrase');
    assert.strictEqual(merged.home.targetDays, 60, 'Sync must pick newer targetDays');
  });

  test('T1-R7-06: Habits Note Tray is collapsed by default and toggles cleanly', async () => {
    env.switchView('habits');
    const tray = env.document.getElementById('note-tray-bar');
    const toggleBtn = env.document.getElementById('toggle-note-tray-btn');
    assert.ok(tray && toggleBtn, 'Note tray and toggle button must exist');
    assert.strictEqual(tray.style.display, 'none', 'Note tray must be collapsed by default');

    env.click(toggleBtn);
    assert.strictEqual(tray.style.display, 'flex', 'Clicking toggle button must expand note tray');

    env.click(toggleBtn);
    assert.strictEqual(tray.style.display, 'none', 'Clicking toggle button again must collapse note tray');
  });
});
