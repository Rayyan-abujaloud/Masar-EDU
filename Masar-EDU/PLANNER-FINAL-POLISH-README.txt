Masar EDU — Phase 04.5 Smart Study Planner / Final Polish
Base: Phase 04.5 Smart Study Planner Candidate Patch.
Install on feature/smart-study-planner: stop runner, export backup, copy Masar-EDU folder over existing project, restart node runner.cjs, open /planner/ and Ctrl+F5. No Docker rebuild. Do not clear localStorage. Existing plans and evidence IDs are unchanged; storage version remains 1.

Changes:
- Compact week/month/day/list calendar; calendar weeks start Saturday; month navigation uses calendar months; selected day has a separate task panel. Rest/outside-plan days distinguished; load bars based on actual scheduled minutes. Mobile adapts layout.
- Move selector lists only future/current eligible dates with enough time, excludes current date, rest days and deadline. Clear success and no-available-day messages. Engine distinguishes invalid dates, rest, capacity, completed tasks. No time-budget overrides.
- Plan preview and reports show available, scheduled and unallocated time. Existing active plan names can be edited (saving edits reschedules pending tasks as before). Ratio display LTR. Native date inputs follow browser locale.
- Review queue groups entries by concept without changing original due dates; dashboard count is now groups, not raw items. Existing review destinations retained.
- Circular focus timer; localized duration choices; existing timer persistence retained. Active adaptive time below one minute is shown as such if recorded; missing legacy time remains unknown.
- Branded print layout with daily calendar summary and task details, localized CSV column headings, additive JSON budget summary. No student code exported. Long plans may print multiple pages.

Tests: node --test tests/test_planner.cjs tests/test_adaptive.cjs tests/test_adaptive_polish.cjs tests/test_analytics.cjs tests/test_coding_engine.cjs tests/test_advanced_exam.cjs tests/test_guided_lab.cjs
Optional browser tests (Python Playwright and Chromium required): python tests/test_planner_ui.py
Browser test uses isolated storage and does not execute Docker. Native Windows print and local runner remain acceptance checks. Reconstructed project from prior patches, not a live GitHub checkout.
