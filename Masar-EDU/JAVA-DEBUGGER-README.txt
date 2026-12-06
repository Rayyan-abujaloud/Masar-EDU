Masar EDU — Phase 03.3.2 / Java trace replay (JDI)

This patch builds on v2.6.0 (Python Debugger). Stop Masar Runner (Ctrl+C), merge the Masar-EDU directory into the existing workspace (keep .git and .vscode). From the outer workspace use:
  git switch main
  git pull --ff-only origin main
  git switch -c feature/java-debugger
After installing the patch, from the outer workspace use:
  cd Masar-EDU
  docker build -t masar-studio-runner:1 .\runner
  node runner.cjs
Open http://127.0.0.1:5500/studio/ and hard refresh. Docker Desktop must be running. Live Server must be stopped. Choose the .java file with the main method, then Debug. Run is unchanged. The Java Debug button is enabled only if the Docker image advertises the Java trace label. Python remains available.

The Java recorder compiles the project's .java files with javac -g, then launches the real JVM through JDI inside the existing isolated job. It records actual executable line locations, local variables and types, project call stack, exceptions and bounded array/object snapshots. References sharing the same JDI object ID are grouped; IDs are not physical memory addresses. No student toString or getters are invoked. Step into/over/out, continue, breakpoints, and back navigate recorded events, not a live process. Java trace captures line and uncaught exception events, not all JVM instructions or explicit method entry/exit events. Compiler diagnostics appear in the terminal. Output at individual snapshots is approximate due to asynchronous process streams; final output is captured (subject to limit).

Limits: Java 17 target, ordinary class-based projects with an entry class matching the active source filename, main thread/project sources only, up to 200 frames, 240 KB trace data, 16 KB output, 16 variables, 20 displayed stack frames, 12 fields/elements per object, 256 classes and 4000 executable locations. Object fields are shallow snapshots of project-defined classes; arrays include up to 12 values. Debug stops the child JVM if the recording or time limit is reached. Native/external library internals, arbitrary watch expressions, multithread stepping and live execution pausing are not supported. Standard input is supplied before starting; no interactive prompts. The trace contains source and values; review before sharing exports. Local development only; do not expose this runner as a public service. No Docker isolation settings have been relaxed.

Validation: project build, JS syntax, Python syntax, 5 Java JDI fixture tests using local OpenJDK 21 with recorder compiled for Java 17, 5 prior Python fixture tests, isolated Chromium UI test with real Java trace and simulated API (variables, references, array, source navigation, step controls, breakpoints, timeline, JSON export, LTR). Docker unavailable in this environment, so actual JDK 17 container build/execution and Windows integration require user validation.
