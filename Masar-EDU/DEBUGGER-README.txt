Masar EDU — Phase 03.3.1 / Python trace replay

Installation: stop Masar Runner (Ctrl+C), merge the patch into the existing workspace (do not replace .git), then from Masar-EDU run:
  docker build -t masar-studio-runner:1 .\runner
  node runner.cjs
Open http://127.0.0.1:5500/studio/ and hard refresh. Use the Python file type. Click Debug, then navigate the recorded snapshots in the panel below the terminal. Run continues to use the normal runtime. If Debug is disabled, rebuild the image and restart the runner.

Trace replay uses Python sys.settrace inside the existing isolated Docker job. Line snapshots show values before execution of that line; call/return/exception events are also recorded. Breakpoints and step controls navigate the recorded history; they do not pause or rewind a live process. Watch selects an observed variable, never evaluates arbitrary expressions. The source is a snapshot taken when Debug was clicked. Trace export JSON contains source, observed values and output; it may contain personal data, so share carefully. Snapshots are not persisted automatically.

Limits: Python only, main-thread project source files, maximum 200 events and a bounded trace size. Up to 16 local variables per frame and 20 stack frames; values and collections are abbreviated, output capped. Program may continue after trace limit until the existing execution timeout. Interactive input is not supported (provide stdin before starting). Native writes, custom trace changes, other threads and external library internals are not traced. Objects are represented by type, not memory addresses; full memory visualization and Java debugging are later phases. This is a local development runner, not a public execution service. Docker isolation settings are unchanged.

Validation: node --check, project build, five trusted Python fixture tests (multi-file calls, values/output, input and Unicode, exception, limit, safe object representation), and Chromium isolated UI tests using actual trace data (step controls, breakpoint replay, timeline, export, LTR). Docker unavailable in the build environment; end-to-end Docker test is still required on the user's machine. The browser blocked direct local navigation; the UI tests used injected assets and simulated API responses.
