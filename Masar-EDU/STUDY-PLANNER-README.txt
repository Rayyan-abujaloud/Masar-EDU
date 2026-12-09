Masar EDU | Phase 04.5 Smart Study Planner | v2.13.0 release candidate
Base: reconstructed from the previously delivered Phase 01–04.4 patches, ending with Adaptive Final Polish. Apply only over that baseline. No Docker runner changes.

INSTALL
- Back up student performance data via /progress/ before installing. Close other Masar tabs.
- Create feature/smart-study-planner from updated main after verifying v2.12.0 is the intended base.
- Stop runner; extract the archive and copy the Masar-EDU folder into the existing project's parent directory, replacing files. Do not create a nested duplicate.
- Run node runner.cjs and open http://127.0.0.1:5500/planner/; Ctrl+F5.

FEATURES
- Six tabs: Today, Calendar, My plans, Review, Focus, Progress & reports. Arabic/English.
- Plan goals: Midterm (1–5), Final (1–7), mastery, custom chapters. Date range excludes the deadline day, max 180 days. Daily capacity per weekday (zero = rest), all arithmetic in whole minutes and calendar dates.
- Plans prioritize recorded weaknesses and chapter coverage; exam preparation is an adaptive practice task, not an official exam. Some daily capacity is reserved when possible. Unscheduled items remain visible; no forced overbooking.
- Daily/weekly goals reflect scheduled task counts. Lesson/custom completion is self-reported; adaptive practice/coding/review tasks require a matching finished session (target or exhausted, at least one graded answer) tagged with the task ID. One session cannot complete two tasks. Completion is not mastery. If a linked session's settings change, it will not count for the task.
- Calendar day/week/month, move pending tasks, add custom tasks in free capacity. Multiple plans, one active at a time; edit active deadline/availability and reschedule, pause and archive. Completed tasks remain intact. Availability changes that conflict with completed work are rejected.
- Automatic rescheduling is opt-in and evaluated on opening/returning to planner; manual rescheduling also available. No background processing.
- Review queue uses existing mistake dates as authoritative for those concepts. Other concepts get simple evidence-based intervals (1,3,7,14 days); not a calibrated memory model. Plan includes eligible concept reviews where capacity permits. Old mistake records and dates unchanged.
- Focus timer: 25/50 minute focus, 5/15 minute breaks; pause/resume, persistent wall-clock countdown, completed intervals only. It can elapse with the page closed; not measured attention. Linked adaptive estimated active time displayed separately; no adding the two.
- Local reminders, no push or server notifications. PDF uses browser print, CSV/JSON exports report data (no student source code or answers). Planner data included in existing analytics backup, old backups remain accepted. Storage checks reject stale writes but cannot guarantee atomic multi-tab transactions.
- Existing dashboard hero/animation, runner, exam engine, lesson content, notebook, adaptive engine unchanged. Navigation links added; adaptive UI supports planner task association; analytics engine recognizes planner backup data.

TESTS
node --test tests/test_planner.cjs tests/test_adaptive.cjs tests/test_adaptive_polish.cjs tests/test_analytics.cjs tests/test_coding_engine.cjs tests/test_advanced_exam.cjs tests/test_guided_lab.cjs
Result in build environment: 13 passed, 0 failed (7 planner subtests and 6 legacy script suites). Legacy suites include 146 bank grading, 120 blueprint, 27 lab fixtures.
Python Chromium tests: test_planner_ui.py, test_adaptive_ui.py, test_analytics_ui.py passed in isolated generated HTML/scripts and simulated localStorage. Adaptive coding transport is mocked in these UI tests, not a Docker run. Planner test uses a deliberately shortened fixture task to exercise completion without a lengthy session. Chromium print trigger tested, not final physical/PDF rendering. Actual local runner, real browser origin, PDF print appearance and Docker should be checked during quick acceptance testing.

QUICK ACCEPTANCE
1. Create a 1-day custom plan with 165 available minutes; confirm 2h 45m / ساعتان و45 دقيقة, no overflow and backlog if needed. Create a longer plan with a rest day, check calendar and editing.
2. Start a linked adaptive task, finish without changing settings, return to planner, check automatic completion and persistent progress. Real coding task as available.
3. Start/pause focus timer and reload, verify resume. Open review queue; verify due items and rescheduling.
4. View report, PDF preview, CSV/JSON, and backup/restore the same newly downloaded backup (close other tabs first).
5. Check home animation and existing exam history, then commit/push only if all checks pass.
