"""Bounded compile and execution for coding assessment. Called inside existing Docker sandbox only."""
import json, pathlib, subprocess, tempfile, resource, signal, os

def limit():
    resource.setrlimit(resource.RLIMIT_FSIZE, (32768, 32768))

def invoke(argv, data, seconds):
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        p=subprocess.Popen(argv,stdin=subprocess.PIPE,stdout=out,stderr=err,start_new_session=True,preexec_fn=limit)
        timed=False
        try: p.communicate(data,timeout=seconds)
        except subprocess.TimeoutExpired: timed=True
        finally:
            # Kill any descendants in this process group before proceeding.
            try: os.killpg(p.pid,signal.SIGKILL)
            except ProcessLookupError: pass
            p.wait()
        out.seek(0);err.seek(0);a=out.read(32768);b=err.read(32768)
        return {'status':'output-limit' if len(a)>=32768 or len(b)>=32768 else 'timeout' if timed else 'ok' if p.returncode==0 else 'runtime-error','output':a.decode('utf-8','replace')[:12000],'diagnostic':b.decode('utf-8','replace')[:4000]}

def grade(source, inputs, harness=None):
    with tempfile.TemporaryDirectory(prefix='masar-classes-') as tmp:
        sources=[str(source)]
        if harness:
            h=pathlib.Path(tmp)/'MasarMethodHarness.java';h.write_text(harness,encoding='utf-8');sources.append(str(h))
        c=invoke(['javac','-encoding','UTF-8','-proc:none','--release','17','-d',tmp,*sources],b'',12)
        if c['status']!='ok': return {'compile':c,'runs':[]}
        runs=[]
        for text in inputs:
            runs.append(invoke(['java','-Xmx128m','-XX:ActiveProcessorCount=1','-Dfile.encoding=UTF-8','-cp',tmp,'MasarMethodHarness' if harness else 'Main'],text.encode('utf-8'),2))
        return {'compile':c,'runs':runs}
