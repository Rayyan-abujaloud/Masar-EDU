"""Container entry point. Never run directly against untrusted files on the host."""
import json, os, pathlib, re, shutil, subprocess, sys
src=pathlib.Path('/source'); work=pathlib.Path('/work/project')
job=json.loads((src/'job.json').read_text())
shutil.copytree(src/'files', work, dirs_exist_ok=True)
os.chdir(work)
active=work/job['active']; lang=job['language']; stdin=job.get('input','').encode()
def run(args, data=b''):
    subprocess.run([str(v) for v in args],input=data,check=True)
try:
    if lang=='python':
        if job.get('debug') is True: run(['python3','/opt/masar/trace_python.py',active],stdin)
        else: run(['python3',active],stdin)
    elif lang=='javascript': run(['node',active],stdin)
    elif lang=='typescript':
        run(['tsc','--target','ES2022','--module','commonjs','--skipLibCheck','--outDir','/tmp/ts',active]); out=pathlib.Path('/tmp/ts')/(active.stem+'.js')
        run(['node',out],stdin)
    elif lang in ('c','cpp'):
        run(['gcc' if lang=='c' else 'g++','-std=c17' if lang=='c' else '-std=c++17',active,'-o','/tmp/program']); run(['/tmp/program'],stdin)
    elif lang=='java':
        if 'gradeInputs' in job:
            from grade_java import grade
            print(json.dumps(grade(active,job['gradeInputs'],job.get('gradeHarness')),ensure_ascii=True))
            sys.exit(0)
        files=sorted(work.rglob('*.java')); pathlib.Path('/tmp/classes').mkdir()
        debug=job.get('debug') is True
        run(['javac',*(['-g','-proc:none','-encoding','UTF-8'] if debug else []),'-d','/tmp/classes',*files]); text=active.read_text(); pkg=re.search(r'^\s*package\s+([\w.]+)\s*;',text,re.M); cls=(pkg.group(1)+'.' if pkg else '')+active.stem
        if debug:
            if not re.fullmatch(r'[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*',cls): raise ValueError('Invalid Java entry class name')
            run(['java','--add-modules','jdk.jdi','-Xmx128m','-XX:ActiveProcessorCount=1','-cp','/opt/masar/jdi','TraceJava',cls,'/tmp/classes',work],stdin)
        else: run(['java','-cp','/tmp/classes',cls],stdin)
    elif lang=='php': run(['php',active],stdin)
    elif lang=='go': run(['go','run',active],stdin)
    elif lang=='sql':
        seed="CREATE TABLE students(id INTEGER PRIMARY KEY,name TEXT,grade INTEGER); INSERT INTO students VALUES(1,'Ahmad',95),(2,'Omar',88),(3,'Ali',82),(4,'Sara',76);\n"
        run(['sqlite3','-bail','-header','-column','/tmp/masar.db'],(seed+active.read_text()).encode())
    elif lang=='csharp':
        # Run the SDK's Roslyn compiler directly; no MSBuild, NuGet restore or first-run CLI migration.
        cs=pathlib.Path('/tmp/csharp'); cs.mkdir()
        dotnet=pathlib.Path(shutil.which('dotnet')).resolve(); root=dotnet.parent
        def version_key(path):
            return tuple(int(x) for x in re.findall(r'\d+', path.name.split('-')[0]))
        sdk=max((root/'sdk').glob('8.*'),key=version_key)
        ref=max((root/'packs/Microsoft.NETCore.App.Ref').glob('8.*'),key=version_key)/'ref/net8.0'
        runtime=max((root/'shared/Microsoft.NETCore.App').glob('8.*'),key=version_key)
        dll=cs/'Masar.dll'
        # Writable per-job location for runtime facilities in an unprivileged container.
        xdg=cs/'xdg'; xdg.mkdir(mode=0o700); os.environ['XDG_RUNTIME_DIR']=str(xdg)
        run([dotnet,'exec',sdk/'Roslyn/bincore/csc.dll','-nologo','-noconfig','-nostdlib+','-target:exe','-langversion:12','-out:'+str(dll),*('-reference:'+str(r) for r in sorted(ref.glob('*.dll'))),active])
        (cs/'Masar.runtimeconfig.json').write_text(json.dumps({'runtimeOptions':{'tfm':'net8.0','framework':{'name':'Microsoft.NETCore.App','version':runtime.name}}}))
        run([dotnet,'exec',dll],stdin)
    else: raise ValueError('Unsupported language')
except subprocess.CalledProcessError as exc: sys.exit(exc.returncode or 1)
except Exception as exc: print(str(exc),file=sys.stderr); sys.exit(1)
