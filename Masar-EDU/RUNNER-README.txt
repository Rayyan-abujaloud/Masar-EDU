Masar Code Studio — runtime and history repair

Keep the existing VS Code project and .git directory. Merge the patch at the same root as before. Stop Live Server before using the runner. Keep the exact origin http://127.0.0.1:5500/ to preserve browser storage (localhost is a different origin).

Windows setup (one time): install Docker Desktop with Linux containers / WSL2, open it and wait for the engine to start. Install Node.js if node --version is unavailable. In the existing workspace terminal:
  cd Masar-EDU
  docker build -t masar-studio-runner:1 .\runner
  node runner.cjs
Open http://127.0.0.1:5500/studio/ . The runtime badge should read LOCAL RUNNER for executable languages. Leave the terminal running; Ctrl+C stops it. On subsequent sessions just start Docker Desktop and run node runner.cjs from Masar-EDU. No API key. Internet is required for initial image download/build; jobs have no network. The initial image is large. Docker Desktop licensing/requirements depend on use and machine. Do not expose this local development server to the internet.

Java (JDK 17), Python 3, SQLite SQL, JavaScript Node, TypeScript, C, C++, C# (.NET 8), PHP, Go run via Docker when ready. HTML/CSS preview runs in a sandboxed browser frame (scripts/external resources disabled). Live Server alone still supports basic Java and HTML/CSS; other languages show a setup message. SQL uses a fresh SQLite database seeded with students(id,name,grade); each run starts fresh. Compilers use installed versions; external packages and network access are not supported. Python/JavaScript can import local project files; Java compiles project .java files; C/C++/Go/C# are currently single-entry-file execution (not full multi-file build systems). TypeScript transpiles the selected entry and can resolve local imports subject to compiler layout. Input is collected before execution, not an interactive terminal.

Runner accepts requests only from 127.0.0.1:5500 with an origin/header check; each job runs as an unprivileged user with network disabled, read-only root and source mount, ephemeral writable work/tmp, CPU/memory/process/output/time limits. This is a local development setup, not a public multi-tenant production sandbox. A production service would need separate infrastructure and security review.

History: edit, pause about 1.5 seconds, edit again, then open History, select a version and Restore. Ctrl+S captures a version immediately. Up to 8 versions per file. Export project JSON downloads the current project; use Import file/project to select that JSON and create a new project. Browser storage limits still apply.

Verification: node --check, Python syntax compilation, build, and isolated Chromium tests for history restoration, actual download, import, HTML preview, LTR. Docker is not installed in the test environment; image build and end-to-end language execution need validation on the user's PC. No changes to existing labs or course content.

Runtime repair 2: stop node runner.cjs (Ctrl+C), merge patch, then rebuild using docker build -t masar-studio-runner:1 .\runner and restart node runner.cjs. C# now uses .NET 8 Roslyn directly (no NuGet or MSBuild); single-file console programs only. HTML/CSS preview uses an isolated local URL when runner is active, with srcdoc fallback and Open preview link. Keep HTML and CSS files in the same project. Direct Chromium local browsing blocked in test environment; isolated HTML/CSS rendering and local HTTP preview API were tested separately. Docker/.NET execution not verified here.
