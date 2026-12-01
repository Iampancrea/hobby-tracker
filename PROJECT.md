# Project: Hobby Tracker PWA Enhancement & Fixes

## Architecture
- **Client Stack**: Vanilla JavaScript (ES6+), HTML5, CSS3 with CSS variables, Service Worker (`sw.js`). No external frontend frameworks or bundlers.
- **Storage Layer**: Local-first IndexedDB (`HobbyTrackerVault` v1) with stores `kv` (auth config, sync config) and `state` (key `'main'`: home, habits, cells, notes, tasks, goals, thoughts, diary, quotes, tombstones).
- **Cryptography & Sync**: Web Crypto API (`AES-256-GCM` + `PBKDF2-SHA-256`, 100k iterations, 16-byte salt, 12-byte IV) client-side zero-knowledge encryption syncing to GitHub Private Gists (`hobby_tracker_vault.json.enc`).
- **Server & Serving**: Node.js built-in HTTP server (`server.js`) serving static files from `public/` and optional REST API. Root files serve GitHub Pages native branch deployment.
- **Dual Folder Discipline**: All client modifications must be synchronized identically across both root (`index.html`, `manifest.webmanifest`, `sw.js`, `css/`, `js/`, `icons/`) and `public/`.

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Top Header Quote Banner | Move motivational quote to permanent top header banner across all views | M1 | R4 |
| 2 | Button Cleanup | Remove redundant Exit button; retain full-width Lock Vault button | M1 | R4 |
| 3 | PWA Desktop Identity | Update manifest (id, scope, display_override, icon separation), meta tags, and dynamic document.title for Windows Task Manager | M1 | R4 |
| 4 | Dual Directory Parity | Synchronize root and public/ trees identically | M1 | Architecture Survey |
| 5 | Habits 30-Day Calendar Grid | Expand habits view from 11-day window to 30-day historical and current calendar grid | M2 | R2 |
| 6 | Cell Marking & Future Dates | Standardize local date keys; allow today (Nov 13) marking; disable future dates (Nov 14 onwards) with clear disabled visual styling | M2 | R3 |
| 7 | Habit Color Picker | Apply custom habit color to icons, badges, and completed cells in UI | M2 | R3 |
| 8 | Alert Spam Fix | Add idempotency guard to App.init() to eliminate duplicate alert popups on unlock | M2 | R3 |
| 9 | Categorized Habit Cell Notes | Fix cell.noteId linkage in storage; implement Default, Love, Discipline categories with distinct visual badges/indicators, reason tooltips, click and context menu | M2 | R3 |
| 10 | Diary Date Navigation Sidebar | Left sidebar calendar navigation supporting arbitrary past date jumping (months, past years) and day-by-day navigation | M3 | R1 |
| 11 | Diary Mood Selector | Add click listeners, visual active state toggling, and persistence of selected mood in diary entries | M3 | R1 |
| 12 | Diary Autosave & Integrity | Ensure entries and tasks load and save cleanly across all dates without loss | M3 | R1 |
| 13 | Revamped Dedicated Tasks View | Replace 2D calendar matrix with dedicated task checklist modeled on diary checklist with interactive checkboxes, task creation, and management | M4 | R2 |
| 14 | Task Filtering & Actions | Support active, completed, all task filtering and task status management | M4 | R2 |
| 15 | Encrypted Cloud Sync Interface | Cloud sync UI for backup and restore with zero plaintext exposure | M5 | R5 |
| 16 | PIN Key-Wrapping Fix | Wrap master password with PIN key so encrypted sync works when unlocked via PIN | M5 | R5 |
| 17 | Client-Side Encryption | AES-256-GCM zero-knowledge client-side encryption of habits, tasks, notes, diary entries before sync and encrypted backup export/import | M5 | R5 |
| 18 | E2E Testing Suite (Tiers 1-4) | Comprehensive opaque-box test suite verifying all requirements | E2E Track | All |
| 19 | Adversarial Coverage Hardening | White-box stress testing and edge-case validation | Final Milestone | All |
| 20 | Infinite Habit Timeline | Extend the horizontal habit grid by 21-day chunks as the user reaches either edge, with scroll anchoring, a visible date-range label, and a jump-to-date picker | M7 | UX Fix |
| 21 | Non-overlapping Collapsed Topbar | Replace the fixed floating expand button with an in-flow topbar so the menu control can never cover the quote banner | M7 | UX Fix |
| 22 | Local-time Calendar Correctness | Central `DateUtils` helpers keep today keys, streaks, diary navigation, and future-date checks aligned with the device's local calendar | M7 | UX Fix |
| 23 | Endless Diary Month/Year Navigation | Rebuild the year picker around the selected year so month navigation can continue indefinitely in both directions | M7 | UX Fix |
| 24 | Love Note & Discipline Note Renaming | Rename Love/Discipline modes to Love Note and Discipline Note across tray and modal; enable touch stamp activation | M8 | UX Polish |
| 25 | Sidebar Sync Cleanup | Hide sidebar sync status box to reduce visual clutter; keep sync accessible in Settings | M8 | UX Polish |
| 26 | Background Update Check | Check for updates asynchronously without hard page reload or wiping vault unlock session | M8 | Reliability |
| 27 | Streak Flame & Habit Color Styling | Replace old 0 badge with `🔥 [streak]` before habit name; apply chosen color to habit label, icon, text, and completed cells | M8 | Feature |
| 28 | Draggable Tasks Checklist | Smooth drag-and-drop task reordering with desktop mouse and mobile touch hold-and-drag | M8 | Feature |
| 29 | Double-Click Popup Elimination | Prevent browser text selection / context callout menu on rapid double clicking of checkboxes and habit cells | M8 | UX Polish |
| 30 | Life Horizons & Goals View | 3 distinct horizon columns (Quick Goals 1-7d, Mid-Term 1-6m, Long-Term 1-5y) with interactive milestones, dynamic progress calculation, category filter tabs, summary metrics, and encrypted sync | M9 | Feature |
| 31 | Compact Diary Calendar & Full-Page Ruled Journal | Streamline top calendar bar into a sleek, low-profile ribbon with compact mini calendar; widen diary book and expand ruled lines across the whole page with authentic red margin line and footer mood selector | M9 | UX Polish |
| 32 | Warm Candlelit Dark Mode & Toggle | Aesthetic warm espresso/walnut dark mode with amber glow toggles across sidebar, topbars, login screen, and Settings swatch selector; includes full candlelit ruled leather-bound diary styling and zero-flash persistence | M10 | Feature |
| 33 | Plans Master-Detail Workspace | Master-detail Plans view replacing legacy Goals board (`#view-plans`, `'goals'` aliased to `'plans'`) with Strategy & Rules, nested 1–7d Quick Goals (`parentId`), computed multi-unit progress, live Habit/Task linking & daily toggling, attached Thoughts, horizon/status filters, mobile back toggle, and orphan-safe delete cleanup | M11 | Feature |
| 34 | Thoughts (Conclusions & Insights) | Write-first Thought composer with post-write optional title, tag, accent color (`default`/`amber`/`sage`/`rose`/`slate`), and Plan link; Re-read Spotlight (`markThoughtRead`, Next cycling); pinned-first + drag/touch reordering (`reorderThoughts`); collapsible preview/full cards, Expand/Collapse All, edit modal, and tombstone-aware encrypted sync | M11 | Feature |
| 35 | Home Motivation Engine & Declutter | Default `#view-home` landing view featuring sequential character-by-character Living Identity Phrase fill (all-or-nothing `+1` full-day growth, custom chapter targets/phrases/start dates, per-habit `negativePenalty` subtraction on `missed`), Connecting Milestone Line (`1, 3, 7, 10, 15, 22, 32` + deterministic `7–10d` gaps, confetti + milestone quotes), one-tap Today's Habits check-in strip, slimmer `#top-quote-banner`, and collapsible Habits `#note-tray-bar` | M12 | Feature |
| 36 | Milestones-First Living Plans & Dropdowns | Milestones-first Plan detail layout with expandable per-milestone dropdowns (inline goal creation, task linking, manual milestone completion keeping living plans active, inline completed-milestone collapsing), weighted milestone progress, ungrouped quick-goal migration (`Move to milestone`), and collapsible drawers for Strategy, Habits, Tasks, and Thoughts | M13 | Feature |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Shell, PWA Desktop Identity & Controls | Quote banner relocation, Exit button removal, manifest & Task Manager title, dual folder parity | none | DONE |
| M2 | Habits 30-Day Grid, Cell Marking, Notes & Bug Fixes | 30-day grid, local date logic, future cell disabling, habit colors, alert spam fix, categorized cell notes | M1 | DONE |
| M3 | Diary Redesign, Date Picker Sidebar & Mood Selector | Left sidebar calendar navigation (past dates/years), mood selector click/visual/persistence, diary data integrity | M1 | DONE |
| M4 | Revamped Dedicated Tasks View | Dedicated task checklist modeled on diary checklist, interactive checkboxes, task management | M1 | DONE |
| M5 | Encrypted Cloud Sync & Cryptographic Fixes | PIN key-wrapping fix, encrypted sync interface, encrypted backup export/import, zero plaintext transmission | M1, M2, M3, M4 | DONE |
| E2E | E2E Test Suite Creation | Test infrastructure, automated runner, and test cases across Tiers 1-4 | none | DONE |
| M6 | Final Milestone: 100% E2E Pass & Adversarial Hardening | Phase 1: Pass 100% E2E tests (Tiers 1-4); Phase 2: Adversarial coverage hardening (Tier 5) | M1, M2, M3, M4, M5, E2E | DONE |
| M7 | UX, Timeline & Calendar Polish | Infinite habit timeline, non-overlapping collapsed topbar, local-time date consistency, endless diary year navigation | M1-M5 | DONE |
| M8 | Polish, Draggable Tasks & Streak Engine | Love/Discipline Note renaming, sidebar cleanup, seamless update check, flame streak system, full habit color styling, draggable tasks, rapid click popup removal | M1-M7 | DONE |
| M9 | Life Horizons Goals & Authentic Journal Polish | Quick/Mid/Long Goals view with milestones, compact top calendar ribbon, full-page ruled diary with margin line | M1-M8 | DONE |
| M10 | Warm Candlelit Dark Mode | Tactile warm dark mode toggle across shell, login, and Settings; full candlelit espresso/walnut/sage theme | M1-M9 | DONE |
| M11 | Plans Master-Detail & Thoughts Insights | Plans master-detail workspace, nested 1-7d quick goals, live habit/task linking, Thoughts write-first capture, Re-read Spotlight, drag reordering, sync & tombstones (`hobby-tracker-v3.8`) | M1-M10 | DONE |
| M12 | Home Motivation Engine & Declutter | Default Home landing view (`#view-home`), sequential Living Identity Phrase fill & chapters, Connecting Milestone Line + confetti, per-habit negative growth penalties, Today check-in strip, slimmer quote bar & collapsible Note Tray (`hobby-tracker-v3.13`) | M1-M11 | DONE |
| M13 | Milestones-First Living Plans | Expandable milestone dropdowns (`goal.milestoneId`, `milestone.linkedTaskIds`), manual milestone completion keeping plans active, weighted progress, ungrouped quick-goal move picker, and slim collapsible Plan drawers (`hobby-tracker-v3.14`) | M1-M12 | DONE |

## Interface Contracts
### App Shell ↔ Views
- `Views.renderTopQuote()`: Global method called on state load and quote modifications. Populates `#top-quote-banner` blockquote and cite.
- `App.switchView(viewName)`: Toggles active view and updates `document.title` to `${ViewTitle} — Hobby Tracker`.
- `Auth.lockApp()`: Locks vault, switches to login screen, clears cached keys, sets `document.title = 'Hobby Tracker (Locked)'`.

### Storage ↔ Habits & Notes
- `Storage.createNote(noteData)`: Must accept `{ habitId, date, type, text }`. Must update `state.cells[`${habitId}|${date}`].noteId = note.id`. Returns created note.
- `Storage.deleteNote(id)`: Removes note from `state.notes` and clears `noteId` from any corresponding cell in `state.cells`.
- `Storage.setHabitStatus(habitId, date, status)`: Validates that `date <= todayStr` before setting status.
- `Views.renderHabits(options)`: Browser timeline renderer. `preserveScroll` keeps the date range and horizontal position after cell edits; `centerToday` scrolls today into view on first load. Without real layout (test DOM), it renders exactly 30 columns.
- `Views.scrollHabitGridToDate(dateKey)`: Centres any date in the habit timeline, rebuilding the range when the date lies outside the loaded window.
- `#habit-range-label` and `#habit-jump-date`: Show the loaded range and allow direct jumps; the range grows by 21-day chunks at either edge.
- `Habit Object`: `{ id, name, icon, color, negativePenalty, archived, createdAt, updatedAt }`. Color must be rendered on `.habit-icon` and `.cell-status.done`; `negativePenalty` (> 0) subtracts configured points from Home phrase progress when marked `missed`.

### Storage ↔ Home Motivation Engine
- `state.home`: `{ phrase: string, targetDays: number, chapterStartDate: string|null, chapterNumber: number, completedChapters: Array, celebratedMilestones: number[], updatedAt: string|null }`.
- `Storage.ensureHomeConfig()`, `updateHomeConfig(updates)`, `advanceHomeChapter(options)` (and matching `API.*` async wrappers): Manage chapter phrase, target net days, chapter start date, and chapter completion history, merged by `updatedAt` in `Sync.mergeStates(local, remote)`.
- `Views.computeHomeProgress(state, todayStr)`: Computes chronological daily net score (all active habits `done` = `+1`, partial = `0`, `missed` on negative-growth habits subtracts `negativePenalty`, clamped `>= 0` each day), unbroken 100% streak from `chapterStartDate`, and sliding window along milestones (`[1, 3, 7, 10, 15, 22, 32]` + deterministic `7–10d` gaps).
- `Views.renderHome(options)`: Default landing view on vault unlock (`App.currentViewName = 'home'`); renders Living Identity Phrase sequential character fill, Connecting Milestone Line with confetti (`Views.launchConfetti()`), and Today's Habits check-in strip.

### Storage ↔ Diary
- `state.diary[date]`: `{ entry: string, tasks: Array<{ title: string, status: string }>, mood: string|null, updatedAt: string }`.
- `Views.currentDiaryDate`: `YYYY-MM-DD` string in local time.
- `Views.renderDiaryCalendarSidebar()`: Renders left sidebar calendar allowing arbitrary month/year jumping and date selection.

### Storage ↔ Tasks
- `state.tasks`: Array of task items `{ id, title, status: 'pending'|'done', archived: boolean, createdAt, updatedAt }`.
- `Views.renderTasks()`: Renders vertical checklist with checkboxes, inline add, deletion, and filter controls.

### Storage ↔ Plans & Horizons
- `state.goals`: Array of plan/goal items `{ id, title, category: 'quick'|'mid'|'long', tag: string, targetDate: string, progress: number, status: 'active'|'completed'|'archived', description: string, strategy: string, parentId: string|null, milestoneId: string|null, linkedHabitIds: string[], linkedTaskIds: string[], order: number, milestones: Array<{ id, text, done, linkedTaskIds }>, createdAt, updatedAt }`.
- `Views.renderPlans()` (aliased as `Views.renderGoals`, with `App.switchView('goals')` routing to `'plans'`): Renders master-detail `#view-plans` workspace with Milestones-first detail view (expandable per-milestone dropdowns for milestone goals via `milestoneId` and linked tasks via `linkedTaskIds`, weighted `computePlanProgress(plan, allGoals)`, manual milestone completion collapsing checked milestones inline while keeping the Plan `active`, ungrouped quick-goal `Move to milestone` picker, and slim collapsible drawers for Strategy, Linked Habits, Linked Tasks, and Attached Thoughts).
- `Storage.createGoal(data)`, `updateGoal(id, updates)`, `toggleGoalMilestone(id, index)`, `addPlanMilestone(planId, text)`, `deletePlanMilestone(planId, milestoneId)`, `linkTaskToMilestone(planId, milestoneId, taskId)`, `unlinkTaskFromMilestone(planId, milestoneId, taskId)`, `linkHabitToPlan(planId, habitId)`, `unlinkHabitFromPlan(planId, habitId)`, `linkTaskToPlan(planId, taskId)`, `unlinkTaskFromPlan(planId, taskId)`, `deleteGoal(id)` (plus matching `API.*` async wrappers): Full CRUD & linking lifecycle with `tombstones.goals` and orphan-safe cleanup (`deleteHabit`/`deleteTask` strip linked IDs from plans and milestone `linkedTaskIds`; `deletePlanMilestone` resets child `milestoneId = null`; `deleteGoal` resets child `parentId = null` and attached `thought.planId = null`).

### Storage ↔ Thoughts
- `state.thoughts`: Array of insight items `{ id, title: string, body: string, tag: string, color: 'default'|'amber'|'sage'|'rose'|'slate', pinned: boolean, expanded: boolean, planId: string|null, readCount: number, lastReadAt: string|null, createdAt, updatedAt }` (newest inserted at index `0`; non-empty `body` required).
- `Storage.createThought(data)`, `updateThought(id, updates)`, `deleteThought(id)`, `reorderThoughts(orderedIds)`, `markThoughtRead(id)` (and matching `API.*` async wrappers): Full CRUD, drag/touch ordering, read-tracking (`lastReadAt`, `readCount`), and `tombstones.thoughts`.
- `Views.renderThoughts()`, `Views.openThoughtModal(id)`: Renders Re-read Spotlight (`#thought-spotlight` with `#spotlight-read-btn` & `#spotlight-next-btn`), write-first `#thought-composer` revealing `#thought-post-write-panel` on Save (supporting optional title or Save Untitled), filter/plan/search toolbar, Expand/Collapse All, and pinned-first collapsible `.thought-card` list with desktop HTML5 + mobile touch drag handles.
- `Sync.mergeStates(local, remote)`: Merges `tombstones.thoughts`, `state.thoughts`, and extended `state.goals` fields by `updatedAt/createdAt` while pruning tombstoned plan, habit, and task references.

### Auth ↔ Cryptographic Sync
- `Storage.loginWithPin(pin)`: Decrypts `auth.wrappedMasterKey` using PIN-derived key, sets `_cachedPassword` and `sessionStorage.setItem('ht_vault_key', password)` so sync functions under PIN unlock.
- `Sync.syncNow()`: Encrypts snapshot with AES-256-GCM using `Storage.getMasterPassword()`. Sends only encrypted envelope `{ version: 1, salt, iv, ciphertext, encryptedAt }` to private Gist.

## Code Layout
```
/ (Project Root)
├── index.html               # Main app shell & views container (mirrored in public/)
├── manifest.webmanifest     # PWA Web App Manifest (mirrored in public/)
├── manifest.json            # Fallback manifest link (mirrored in public/)
├── sw.js                    # Service Worker caching app shell (mirrored in public/)
├── server.js                # Built-in Node.js HTTP server & API
├── css/
│   └── style.css            # Global design tokens, layout & view styling (mirrored in public/)
├── js/
│   ├── app.js               # Event bindings, routing, view switching (mirrored in public/)
│   ├── auth.js              # Vault unlock, PIN, master password handling (mirrored in public/)
│   ├── views.js             # DOM rendering for habits, tasks, diary, settings (mirrored in public/)
│   ├── storage.js           # IndexedDB storage layer & data models (mirrored in public/)
│   ├── crypto.js            # Web Crypto API AES-GCM / PBKDF2 encryption (mirrored in public/)
│   ├── sync.js              # GitHub Gist encrypted cloud sync (mirrored in public/)
│   ├── api.js               # Storage wrapper facade (mirrored in public/)
│   └── util.js              # Date & DOM utility helpers (mirrored in public/)
├── public/                  # Exact mirror of root files served by server.js
├── tests/                   # E2E test suite and runner
│   ├── runner.js            # Automated test runner
│   ├── tier1_features/      # Tier 1 tests (>=5 per feature)
│   ├── tier2_boundaries/    # Tier 2 tests (boundary & corner cases)
│   ├── tier3_pairwise/      # Tier 3 tests (cross-feature interactions)
│   └── tier4_scenarios/     # Tier 4 tests (real-world workflows)
└── .agents/teamwork/        # Teamwork agent state directories
```
