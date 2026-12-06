"""Trusted fixtures only. Never pass untrusted code to the recorder on the host."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

RECORDER = Path(__file__).resolve().parents[1] / 'runner' / 'trace_python.py'

class TraceTests(unittest.TestCase):
    def trace(self, code, extra=None, stdin=''):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'main.py').write_text(code, encoding='utf8')
            for file, content in (extra or {}).items():
                (root/file).write_text(content, encoding='utf8')
            result = subprocess.run([sys.executable, str(RECORDER), str(root/'main.py')], cwd=root, input=stdin, text=True, capture_output=True, check=True, timeout=10)
            return json.loads(result.stdout)

    def test_multi_file(self):
        data = self.trace('from helper import add\ns = 0\nfor i in range(1, 4):\n    s = add(s,i)\nprint(s)\n', {'helper.py':'def add(a,b):\n    return a+b\n'})
        self.assertEqual(data['output'], '6\n')
        self.assertFalse(data['error'])
        self.assertTrue(any(f['file']=='helper.py' and f['depth']==2 for f in data['frames']))
        self.assertTrue(any(v['name']=='s' and v['value']=='6' for f in data['frames'] for v in f['variables']))

    def test_input_and_unicode(self):
        data = self.trace('name=input()\nprint(name)\n', stdin='مسار 😀\n')
        self.assertEqual(data['output'], 'مسار 😀\n')
        self.assertTrue(any(f['outputLength']==len(data['output']) for f in data['frames']))

    def test_exception(self):
        data = self.trace('x=1\nprint(x/0)\n')
        self.assertIn('ZeroDivisionError', data['error'])
        self.assertTrue(any(f['event']=='exception' for f in data['frames']))

    def test_limits(self):
        data = self.trace('for i in range(1000):\n    x=i\nprint("done")\n')
        self.assertTrue(data['truncated'])
        self.assertLessEqual(len(data['frames']), 200)
        self.assertEqual(data['output'],'done\n')

    def test_structured_collections(self):
        data = self.trace('a=[10,20,30]\nb=a\nd={"x":1}\nprint(a[0])\n')
        self.assertEqual(data['output'], '10\n')
        frame = next(f for f in data['frames'] if {'a','b','d'} <= {v['name'] for v in f['variables']})
        v = {x['name']: x for x in frame['variables']}
        self.assertEqual(v['a']['object']['id'],v['b']['object']['id'])
        self.assertEqual(v['a']['object']['children'][1]['value'],'20')
        self.assertEqual(v['d']['object']['children'][0]['value'],'1')

    def test_does_not_call_repr(self):
        data = self.trace('class X:\n    def __repr__(self):\n        raise RuntimeError("must not be called")\nx=X()\nprint("done")\n')
        self.assertFalse(data['error'])
        self.assertEqual(data['output'],'done\n')

if __name__ == '__main__': unittest.main()
