Masar EDU — Phase 04.1 Advanced Exam Simulator Plus
Base reconstructed from the supplied v2.8.0 patches (merge f05dcce reported by user).
Copy Masar-EDU into the outer project directory and replace matching files.
Start as usual: cd Masar-EDU; node runner.cjs
Open http://127.0.0.1:5500/exam/java/simulator/ or Exams > Advanced Exam Simulator.
No Docker image changes in this patch. No new dependencies.

Scope: 70 existing bank entries + 66 new base entries; 6 alternate versions across
3 question families (not counted as new base entries). 300 is a future target.
All questions use the existing seven-chapter curriculum. Basic constructors/this
are present in the source chapter 7; no advanced OOP or array questions added.
University blueprints are proposed, not official: midterm chapters 1–5, 20
questions / 30 points / 60 min; final chapters 1–7, 30 / 50 / 90 min.
Progressive exam targets 10/20/30/25/15% (availability may change the mix).
Adaptive training is separate; it changes target level +/-1 based on correctness.
Fill-in grading accepts documented equivalent expressions, not arbitrary Java.
Post-exam trace uses the existing bounded browser Java subset, not full JDI.
Some snippets cannot be traced; the interface reports unsupported code.
Answers/history live in localStorage; this is a practice simulator, not secure
proctoring. Use one tab for an attempt. Timer uses device clock and deadline;
when closed, expiration is processed on return. Per-question time is approximate.

Tests: node tests/test_advanced_exam.cjs; python tests/test_advanced_exam_java.py;
node tests/test_guided_lab.cjs; python tests/test_python_trace.py;
python tests/test_java_trace.py.
Local Chromium component tests used mocked storage and actual browser Worker via
Blob; direct localhost browser navigation was blocked in the test environment.
No full Docker or server integration test performed; verify locally before merge.
