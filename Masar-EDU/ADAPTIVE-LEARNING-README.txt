MASAR EDU — Phase 04.4 — Adaptive Learning Engine
Candidate for v2.12.0 (not a released/tagged version)

Base: reconstructed from the full Phase 03.1 Runtime Fix archive and subsequent patches through Phase 04.3 Recommendation Filter Fix (v2.11.0). The user's live Git working tree was not accessed or modified. Apply only to v2.11.0.

Install: stop runner; back up performance from /progress/; create feature/adaptive-learning from updated main; extract the ZIP and overlay its Masar-EDU directory onto the existing Masar-EDU directory. No Docker rebuild required: existing /api/coding/grade and runner are unchanged. Run node runner.cjs. Open http://127.0.0.1:5500/learn/ and hard refresh.

Implementation: six navigation tabs, actual 146 bank questions and 16 coding challenges, 26 tagged concepts, independent evidence-based mastery, prerequisite guidance, seven modes including 14-question diagnostic, weighted selection, per-concept difficulty thresholds, non-repeating session questions, concept/type-based progressive hints, recovery evidence after two distinct independent correct answers following an error, grading via existing coding API, elapsed (not active) session time, history, persistence, notebook save, summary report export and analytics integration. Unknown assistance from historical records is not treated as independent evidence. Learning sessions are never counted as timed exam simulations. Backup includes the new versioned local store. Existing spaced repetition record and scheduling are not modified by adaptive recovery; review page links to adaptive recovery. No external AI API. Course question prompts and original Arabic explanations retain source language. Prerequisite map is a chapter-grouped dependency list, not a node graph. There are limited question counts per concept: mastery may not be provable from the available pool. Local storage revision checks reject stale edits but are not a transactional concurrency guarantee. No new questions added. Report PDF is browser print; print trigger tested, final PDF layout needs local visual check. No actual Docker execution in this environment; coding integration tested using simulated receipts and explicit failure, not actual Docker. Existing code runner unchanged.

Checks run:
  node tests/test_adaptive.cjs
  node tests/test_analytics.cjs
  node tests/test_advanced_exam.cjs (146 grading, 120 randomized blueprint)
  node tests/test_coding_engine.cjs
  node tests/test_guided_lab.cjs (27 grading fixtures)
  python tests/test_adaptive_ui.py (isolated Chromium, simulated storage/receipt)
  python tests/test_analytics_ui.py
  CHROMIUM_PATH=/usr/bin/chromium python tests/test_unified_exam_center.py
  CHROMIUM_PATH=/usr/bin/chromium python tests/test_coding_ui.py
  node build.cjs
  git diff --check

Local acceptance pending: real Docker coding tests including public/hidden cases, refresh/resume with real browser localStorage, two-tab behavior, report print layout, recovery and diagnostic workflows, real backup/restore, regression checks. Do not tag until approved.
