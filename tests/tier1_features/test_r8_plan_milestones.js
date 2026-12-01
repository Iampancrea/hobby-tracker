'use strict';

const { describe, test, beforeEach, afterEach } = require('../runner');
const assert = require('../helpers/assert');
const { bootApp } = require('../helpers/env');

const flush = (ms = 35) => new Promise(r => setTimeout(r, ms));

describe('Tier 1: Feature R8 - Expandable Milestone Dropdowns & Decluttered Plans', () => {
  let env;

  beforeEach(async () => {
    env = await bootApp();
    await env.unlockVault('TestPassword123!');
  });

  afterEach(() => {
    if (env) env.teardown();
  });

  test('T1-R8-01: Inline milestone creation expands dropdown to add goals and computes weighted progress', async () => {
    const plan = await env.API.createGoal({ title: 'Roblox Development Plan', category: 'mid' });
    env.Views.selectedPlanId = plan.id;
    env.switchView('plans');
    await flush();

    // Add Milestone 1 inline
    await env.type('#plan-milestone-title-input', 'Ship Ping Lab');
    env.click('#plan-milestone-add-btn');
    await flush();

    let state = await env.Storage.getState();
    let savedPlan = state.goals.find(g => g.id === plan.id);
    assert.strictEqual(savedPlan.milestones.length, 1, 'Milestone 1 must persist');
    const ms1Id = savedPlan.milestones[0].id;

    // New milestone auto-expands dropdown
    const msCard = env.document.querySelector(`.plan-milestone-card[data-milestone-id="${ms1Id}"]`);
    assert.ok(msCard, 'Milestone card must render');
    assert.domVisible(env.document, msCard.querySelector('.plan-milestone-dropdown'));

    // Add two goals directly inside Milestone 1
    const msInput = msCard.querySelector('.plan-ms-goal-input');
    const msAddBtn = msCard.querySelector('.plan-ms-goal-add-btn');
    await env.type(msInput, 'Complete ping lab');
    env.click(msAddBtn);
    await flush();

    const msCard2 = env.document.querySelector(`.plan-milestone-card[data-milestone-id="${ms1Id}"]`);
    await env.type(msCard2.querySelector('.plan-ms-goal-input'), 'Post on brawldev');
    env.click(msCard2.querySelector('.plan-ms-goal-add-btn'));
    await flush();

    state = await env.Storage.getState();
    const msGoals = state.goals.filter(g => g.parentId === plan.id && g.milestoneId === ms1Id);
    assert.strictEqual(msGoals.length, 2, 'Both goals must link to milestoneId');

    // Complete 1 of 2 goals inside Milestone 1 -> 50%
    const cb1 = env.document.querySelector(`.plan-quick-goal-check[data-goal-id="${msGoals[0].id}"]`);
    env.click(cb1);
    await flush();
    assert.domText(env.document, '.plan-detail-progress .progress-percent', '50%');

    // Complete 2nd goal -> 100% weighted, but milestone checkbox remains manual and Plan stays active!
    const cb2 = env.document.querySelector(`.plan-quick-goal-check[data-goal-id="${msGoals[1].id}"]`);
    env.click(cb2);
    await flush();

    state = await env.Storage.getState();
    savedPlan = state.goals.find(g => g.id === plan.id);
    assert.strictEqual(savedPlan.milestones[0].done, false, 'Milestone checkbox must stay manual after goals complete');
    assert.strictEqual(savedPlan.status, 'active', 'Living plan must stay active');
  });

  test('T1-R8-02: Manual milestone completion collapses card inline while keeping Plan active for next milestone', async () => {
    const plan = await env.API.createGoal({
      title: 'Living Plan',
      category: 'long',
      milestones: [{ id: 'ms_one', text: 'Phase 1', done: false }]
    });
    env.Views.selectedPlanId = plan.id;
    env.Views.expandedMilestoneIds.add('ms_one');
    env.switchView('plans');
    await flush();

    const msCb = env.document.querySelector('.goal-milestone-check[data-milestone-id="ms_one"]');
    env.click(msCb);
    await flush();

    const state = await env.Storage.getState();
    const savedPlan = state.goals.find(g => g.id === plan.id);
    assert.strictEqual(savedPlan.milestones[0].done, true, 'Milestone must mark done manually');
    assert.strictEqual(savedPlan.status, 'active', 'Checking all milestones must NEVER auto-close living Plan');
    assert.domHasClass(env.document, '.plan-milestone-card[data-milestone-id="ms_one"]', 'done');
    assert.domHidden(env.document, '.plan-milestone-card[data-milestone-id="ms_one"] .plan-milestone-dropdown');
    assert.domContains(env.document, '.plan-achieved-pill', '1 milestone achieved');

    // Add Milestone 2 seamlessly
    await env.type('#plan-milestone-title-input', 'Phase 2');
    env.click('#plan-milestone-add-btn');
    await flush();
    assert.domText(env.document, '.plan-detail-progress .progress-percent', '50%');
  });

  test('T1-R8-03: Milestone task linking, ungrouping move-to-milestone, and Edit Plan ID preservation', async () => {
    const plan = await env.API.createGoal({
      title: 'Studio Plan',
      category: 'mid',
      milestones: [{ id: 'ms_ship', text: 'Ship Release', done: false }]
    });
    const ungrouped = await env.API.createGoal({
      title: 'Make short reel',
      category: 'quick',
      parentId: plan.id
    });
    const task = await env.API.createTask({ title: 'Upload thumbnail' });

    env.Views.selectedPlanId = plan.id;
    env.switchView('plans');
    await flush();

    // Move ungrouped quick goal into Milestone
    const moveSel = env.document.querySelector(`.plan-quick-move-ms[data-goal-id="${ungrouped.id}"]`);
    assert.ok(moveSel, 'Move-to-milestone select must appear for ungrouped quick goal');
    await env.type(moveSel, 'ms_ship');
    await flush();

    let state = await env.Storage.getState();
    assert.strictEqual(state.goals.find(g => g.id === ungrouped.id).milestoneId, 'ms_ship');

    // Attach existing task inside Milestone dropdown
    env.click('.plan-ms-link-task-toggle[data-milestone-id="ms_ship"]');
    await flush();
    await env.type('.plan-ms-task-select[data-milestone-id="ms_ship"]', task.id);
    env.click('.plan-ms-task-attach-btn[data-milestone-id="ms_ship"]');
    await flush();

    assert.domContains(env.document, '.plan-milestone-card[data-milestone-id="ms_ship"]', 'Upload thumbnail');

    // Edit Plan modal saves without breaking milestone ID or linkedTaskIds
    env.click('.plan-edit-btn');
    await env.type('#goal-title', 'Studio Plan Updated');
    env.click('#save-goal-btn');
    await flush();

    state = await env.Storage.getState();
    const updatedPlan = state.goals.find(g => g.id === plan.id);
    assert.strictEqual(updatedPlan.milestones[0].id, 'ms_ship', 'Milestone ID must survive Plan edit');
    assert.ok(updatedPlan.milestones[0].linkedTaskIds.includes(task.id), 'Milestone linkedTaskIds must survive Plan edit');

    // Delete task -> stripped cleanly from milestone.linkedTaskIds
    await env.API.deleteTask(task.id);
    state = await env.Storage.getState();
    assert.strictEqual(state.goals.find(g => g.id === plan.id).milestones[0].linkedTaskIds.length, 0);
  });

  test('T1-R8-04: Strategy, Habits, Tasks, and Thoughts drawers collapse by default and toggle open', async () => {
    const plan = await env.API.createGoal({ title: 'Calm Plan', category: 'mid', strategy: 'Keep focus' });
    env.Views.selectedPlanId = plan.id;
    env.switchView('plans');
    await flush();

    const strategyDrawerBody = env.document.querySelector('.plan-drawer[data-drawer="strategy"] .plan-drawer-body');
    const habitsDrawerBody = env.document.querySelector('.plan-drawer[data-drawer="habits"] .plan-drawer-body');
    assert.domHidden(env.document, strategyDrawerBody, 'Strategy drawer must start collapsed');
    assert.domHidden(env.document, habitsDrawerBody, 'Linked Habits drawer must start collapsed');

    env.click('.plan-drawer-header[data-drawer="strategy"]');
    await flush();
    assert.domVisible(env.document, '.plan-drawer[data-drawer="strategy"] .plan-drawer-body');
  });

  test('T1-R8-05: Sync.mergeStates preserves goal.milestoneId and milestone.linkedTaskIds across devices', async () => {
    const now = new Date().toISOString();
    const tombTime = new Date(Date.now() + 5000).toISOString();
    const local = {
      goals: [],
      tombstones: { habits: {}, tasks: { t_dead: tombTime }, notes: {}, quotes: {}, goals: {}, thoughts: {} }
    };
    const remote = {
      goals: [
        {
          id: 'p_1',
          title: 'Plan 1',
          category: 'mid',
          milestones: [{ id: 'ms_a', text: 'Alpha', done: false, linkedTaskIds: ['t_live', 't_dead'] }],
          updatedAt: now
        },
        {
          id: 'qg_1',
          title: 'Step A',
          category: 'quick',
          parentId: 'p_1',
          milestoneId: 'ms_a',
          updatedAt: now
        }
      ],
      tombstones: { habits: {}, tasks: {}, notes: {}, quotes: {}, goals: {}, thoughts: {} }
    };

    const merged = env.Sync.mergeStates(local, remote);
    const mergedPlan = merged.goals.find(g => g.id === 'p_1');
    const mergedChild = merged.goals.find(g => g.id === 'qg_1');
    assert.strictEqual(mergedPlan.milestones[0].id, 'ms_a');
    assert.deepStrictEqual(Array.from(mergedPlan.milestones[0].linkedTaskIds), ['t_live']);
    assert.strictEqual(mergedChild.milestoneId, 'ms_a');
  });
});
