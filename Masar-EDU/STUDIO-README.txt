Masar EDU — Phase 03.1 Universal Studio Foundation

Route: /studio/ (بيئة البرمجة / Code Studio)
Open via the existing Live Server setup (root /Masar-EDU/dist).
Build: node build.cjs from Masar-EDU. All editor assets are bundled locally.

Editor: bundled CodeMirror 5.58.3 (MIT, see dist/studio-vendor/LICENSE.txt).
12 programming/markup languages plus plain text; mode inferred from file extension.
Project language selects a starter file, not a runtime for other files.
Source, line numbers, file tabs, terminal, input and output remain LTR.
Run uses the original Java worker on the currently open .java file only.
This is the existing educational Java subset, not javac/JDK; no multi-file execution.
Other languages are edit-only. No external compiler or backend is configured.
Existing eight Java labs retain their existing editor and grader.

Ctrl+Enter: run; Ctrl+S: snapshot/save; Ctrl+Space: basic word suggestions; Ctrl+F: search.
Projects and files autosave to localStorage (masar-studio-v1). This is separate from
course progress, lab drafts, notebook and mistakes. Browser storage can be cleared
or run out of quota, so export JSON backups. Avoid simultaneous editing in two tabs.
Export project JSON can be re-imported; Download exports the current source file.
Limits: 20 projects, 40 files/project, 100,000 characters/file, 8 snapshots/file.
The educational Java runtime separately enforces its own 16,000-character code limit
and 4,000-character input limit; run is stopped after five seconds.
Folders in Phase 03.1 are virtual paths (e.g. src/Main.java), listed by path.
ZIP project export, IndexedDB migration, full compiler runtimes, full Java language
server, debugger and integration with Notebook are future stages, not simulated.
