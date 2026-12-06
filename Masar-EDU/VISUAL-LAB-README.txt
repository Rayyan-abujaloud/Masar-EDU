Masar EDU — Phase 03.3.3 / Visual Lab + Guided Debug

Apply this patch over V2.7.0, from the outer repository folder. Stop the Node runner before changing files. Keep .git and .vscode.

From the inner Masar-EDU folder:
  docker build -t masar-studio-runner:1 .\runner
  node runner.cjs

The Docker rebuild adds structured Python list/tuple/dict snapshots. Java JDI and the server/runner are unchanged. The Dockerfile explicitly compiles TraceJava.java with UTF-8. Studio Visual Lab reads the recorded trace (not a live debugger), supports current-snapshot object aliases, observed repeated line visits, call depth, variable differences, trace columns, prediction, CSV and notebook notes. Python arbitrary objects and full heap graphs are not inspected. Array indexing/loop iteration counts are not inferred from line visits. Exported notebook tables are bounded; use CSV for larger traces.

Java 1 labs: the optional Guided Debug button uses a separate browser worker and the existing educational Java subset. It needs no Docker or Node backend. It records before/after statements, actual condition outcomes, loop entries and call/return frames, without writing grades. It supports optional output prediction before recording. Normal Run and automatic grading are unchanged. Existing lab tasks, answer keys, expected outputs, and content remain unchanged. Trace cap: 200 frames and bounded snapshot/output size; the existing browser worker timeout applies. Advanced Java syntax still requires Studio's full runtime.

Validation: node build.cjs; node tests/test_guided_lab.cjs (27 official model/input fixtures, conditions, loop and limit); python -m unittest discover -s tests -q (11 passing Java and Python tests). All content files, original grading worker and lab app, dashboard, and server runner compared unchanged. Chromium isolated UI test used genuine trace data and simulated worker response and storage; prediction, replay, CSV and notebook save passed. Direct server browser navigation was blocked and Docker is unavailable in this test environment; integrated deployment needs testing on the user's device.
