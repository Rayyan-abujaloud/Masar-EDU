MASAR EDU — Phase 04.6 / Content Expansion candidate (target v2.14.0)
Base: v2.13.0 reconstructed from the previously delivered project archives and patches.

INSTALL
1. Back up local student data, stop node runner.cjs, and confirm a clean main at the latest merged v2.13.0.
2. Create feature/content-expansion from main (or use it if already created).
3. Extract this ZIP into the parent of the inner Masar-EDU project, replacing the listed files. Do not delete the existing project or local browser storage. Do not reapply older patches.
4. In the inner Masar-EDU folder, run node build.cjs, then node runner.cjs; Docker Desktop must be running for real coding grades. No runner or Dockerfile changes, so a new image build is not needed when the existing image works.
5. Ctrl+F5 on /chapters/7/, /exam/java/, /exam/java/coding/, /learn/, /progress/ and /planner/.

CONTENT
- 70 preserved legacy questions + 250 advanced questions = 320 base questions (174 added).
- 55 coding challenges (39 added), 279 test cases. 9 newly added chapter-seven challenges directly call required methods using the existing method harness.
- 40 exam traps (10 added). Four new base-question variants do not count toward the 320.
- Questions per chapter: 20, 35, 55, 35, 50, 60, 65. Coding per chapter: 0, 4, 9, 6, 9, 12, 15.
- Chapter 7: added a slide-to-topic review, working Java examples and interactive learning models for String, Math, method call/return, pass by value and overloading. Based on the supplied Chapter 7 methods new.pptx (33 slides). Existing objects and constructors content retained; no new OOP content added. The existing eight lab routes and student IDs are preserved.
- All legacy question, coding and trap records retained. New content has new stable IDs and concept tags. No storage key or schema change. Exam quotas preserved while requiring chapter representation. The coding library now pages 12 at a time; question bank adds concept and recorded-answer status filters, plus a page list. Status is latest recorded result, not mastery.

TEST
node --test tests/test_content_expansion.cjs tests/test_planner.cjs tests/test_adaptive.cjs tests/test_adaptive_polish.cjs tests/test_analytics.cjs tests/test_coding_engine.cjs tests/test_advanced_exam.cjs tests/test_guided_lab.cjs
Expected: 19 passed, 0 failures. Legacy exact-record hash assertions included.
Optional real Java checks (Python and JDK 17+ required, run on Linux/WSL because the worker uses POSIX resource limits):
python tests/test_advanced_exam_java.py
python tests/test_coding_grade.py
python tests/test_content_java.py
Optional isolated UI checks (Python Playwright and Chromium required): tests/test_content_expansion_ui.py, tests/test_unified_exam_center.py, tests/test_coding_ui.py. Set CHROMIUM_PATH appropriately.

LIMITATIONS / ACCEPTANCE
This is a release candidate. Local Docker is not available in the preparation environment; real Java worker checks were executed outside Docker, and prior coding UI tests use simulated transport responses. Local Docker and Windows acceptance remain required. The new learning visualizers are deterministic educational models, not a replacement for the Java debugger or an arbitrary Java runtime. Math uses bounded double-style browser arithmetic; String visualization uses printable ASCII. Chapter 7 additions supplement the original lesson and do not replace the old lab workspace. The new question set emphasizes output tracing; all current levels and question types remain supported. The 25 L5 questions in the resulting bank are fewer than the initial illustrative target of 45; do not equate output length with difficulty. Exact duplicate record checks and Java validation do not substitute for a human academic and semantic near-duplicate review. Not all questions have individualized hints; existing concept-specific hints are used when no question-specific hint is supplied. Hidden cases are hidden in the student UI, not confidential against direct local file access. Method harness checks signatures and output, not every implementation constraint or hardcoded solution. No direct modification of GitHub.
