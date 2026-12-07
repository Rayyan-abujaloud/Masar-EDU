Masar EDU - Phase 04.2 Interactive Coding Assessment (initial increment)
Base: v2.9.0 reconstructed from previous published patches; target v2.10.0 after local acceptance.

Installation (Windows PowerShell, Masar-EDU repository):
1. Stop node runner.cjs (Ctrl+C), make sure main is up to date and working tree clean.
2. Create feature/interactive-coding-assessment from main. Copy this patch's Masar-EDU folder into the repository's parent layout, replacing files in the existing Masar-EDU folder.
3. In the nested Masar-EDU directory, with Docker Desktop running:
   docker build -t masar-studio-runner:1 .\runner
   node runner.cjs
4. Open http://127.0.0.1:5500/exam/java/coding/ and hard refresh.

Implementation: 16 authored challenges and 87 input/expected-output cases, Java 1 chapters 2–7, all five levels. Shared exam history, saved source, final grading retry after infrastructure errors, coding boss, public tests during exam, optional coding in custom and progressive exams, optional substitution for a 3-point fill question in the existing midterm/final blueprint, coding mistakes and notebook, and post-submission JVM traces where supported. Normal exams retain their defaults. Dedicated grading endpoint uses the existing localhost-only Docker runner restrictions. Compiler and execution output are bounded; per-case execution timeout is 2 seconds, compile timeout is 12 seconds, JVM heap is capped to 128 MB. Scores are proportional to successful cases. Comparison preserves leading spaces and line breaks while ignoring trailing line spaces and terminal newlines. Method c09 is graded by direct invocation; other method tasks are output-based and don't prove a specific implementation strategy. Local hidden inputs/solutions are excluded from the initial browser bank but are not secure against technical inspection of a local installation. No official anti-cheat, no separate MLE classification, no complete bank of 50 yet. 

Verified: 16 reference programs/87 cases and failure cases in real OpenJDK 21 (compiled for Java 17); node scoring and regression tests (146 questions, 120 blueprints, 27 lab fixtures); isolated Chromium UI using mocked transport/storage, including interruption/resume and mixed midterm mark totals. Docker is unavailable in the development environment, so integrated execution with the actual image needs local testing before commit. No GitHub changes were made.

Tests:
  node tests/test_coding_engine.cjs
  node tests/test_advanced_exam.cjs
  node tests/test_guided_lab.cjs
  python tests/test_coding_grade.py
  python tests/test_coding_ui.py
  python tests/test_unified_exam_center.py
