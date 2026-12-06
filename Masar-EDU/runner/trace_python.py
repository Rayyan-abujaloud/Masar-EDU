"""Educational Python trace recorder. Run only inside the existing Docker sandbox."""
import contextlib
import io
import json
import os
import pathlib
import runpy
import sys
import traceback

ROOT = pathlib.Path.cwd().resolve()
ENTRY = pathlib.Path(sys.argv[1]).resolve()
MAX_FRAMES = 200
MAX_BYTES = 260_000
MAX_OUTPUT = 16_000
frames = []
used = 0
truncated = False

class BoundedOutput(io.TextIOBase):
    def __init__(self):
        self.text = ''
        self.clipped = False
    def write(self, s):
        remaining = MAX_OUTPUT - len(self.text)
        self.text += s[:remaining]
        self.clipped |= len(s) > remaining
        return len(s)
    def flush(self):
        pass

output = BoundedOutput()

def display(value, depth=0):
    """Never invoke student-defined repr, getters, or arbitrary watch expressions."""
    typ = type(value)
    if value is None or typ is bool:
        return repr(value)
    if typ is int:
        return str(value) if value.bit_length() < 256 else '<large int>'
    if typ is float or typ is complex:
        return repr(value)
    if typ is str or typ is bytes:
        return repr(value[:80]) + ('…' if len(value) > 80 else '')
    if depth < 1 and (typ is list or typ is tuple):
        return ('[' if typ is list else '(') + ', '.join(display(x, depth+1) for x in value[:6]) + (', …' if len(value)>6 else '') + (']' if typ is list else ')')
    if depth < 1 and typ is dict:
        import itertools
        return '{' + ', '.join(display(k, depth+1)+': '+display(v, depth+1) for k,v in itertools.islice(value.items(),6)) + (', …' if len(value)>6 else '') + '}'
    return '<'+type.__getattribute__(typ, '__name__')[:64]+'>'

def location(frame):
    name = frame.f_code.co_filename
    if not os.path.isabs(name):
        return None
    try:
        return str(pathlib.Path(name).relative_to(ROOT)).replace(os.sep, '/')
    except ValueError:
        return None

def record(frame, event, arg):
    global used, truncated
    if truncated:
        return None
    file = location(frame)
    if file is None:
        return None
    if event not in ('call', 'line', 'return', 'exception'):
        return record
    stack = []
    cursor = frame
    while cursor is not None and len(stack) < 20:
        name = location(cursor)
        if name is not None:
            stack.append({'file': name, 'line': cursor.f_lineno, 'function': cursor.f_code.co_name[:80]})
        cursor = cursor.f_back
    variables = []
    identities = {}
    for name, value in frame.f_locals.items():
        if name.startswith('__'):
            continue
        typ = type(value)
        if typ is type(sys) or typ is type(record) or typ is type:
            continue
        item = {'name':name[:80], 'type':type.__getattribute__(typ,'__name__')[:64], 'value':display(value)[:180]}
        # Identity is only meaningful within one snapshot (Python may reuse ids later).
        if typ is list or typ is tuple:
            item['object'] = {'id':str(identities.setdefault(id(value), len(identities)+1)), 'type':typ.__name__, 'kind':'array', 'count':len(value), 'children':[{'name':'['+str(i)+']', 'value':display(v)[:180]} for i,v in enumerate(value[:12])]}
        elif typ is dict:
            import itertools
            item['object'] = {'id':str(identities.setdefault(id(value), len(identities)+1)), 'type':'dict', 'kind':'object', 'count':len(value), 'children':[{'name':display(k)[:100], 'value':display(v)[:180]} for k,v in itertools.islice(value.items(),12)]}
        variables.append(item)
        if len(variables) == 16:
            break
    item = {'file':file,'line':frame.f_lineno,'event':event,'function':frame.f_code.co_name[:80], 'depth':len(stack), 'stack':stack,'variables':variables,'outputLength':len(output.text)}
    if event == 'exception':
        item['detail'] = type.__getattribute__(arg[0], '__name__')[:80]
    if event == 'return':
        item['detail'] = display(arg)[:180]
    size = len(json.dumps(item, ensure_ascii=True))
    if len(frames) >= MAX_FRAMES or used + size > MAX_BYTES:
        truncated = True
        sys.settrace(None)
        return None
    used += size
    frames.append(item)
    return record

error = ''
original_stdout = sys.stdout
sys.argv = [str(ENTRY)]
sys.path.insert(0, str(ENTRY.parent))
try:
    with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
        sys.settrace(record)
        try:
            runpy.run_path(str(ENTRY), run_name='__main__')
        finally:
            sys.settrace(None)
except SystemExit as exc:
    if exc.code is not None and exc.code != 0:
        error = 'SystemExit: '+display(exc.code)
except BaseException:
    error = traceback.format_exc(limit=8)[-4000:]
finally:
    sys.settrace(None)
result = {'format':'masar-python-trace-v1','frames':frames,'output':output.text,'outputTruncated':output.clipped,'truncated':truncated,'error':error}
original_stdout.write(json.dumps(result, ensure_ascii=True)+'\n')
original_stdout.flush()
