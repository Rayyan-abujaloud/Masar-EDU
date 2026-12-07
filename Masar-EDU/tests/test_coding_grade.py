"""Run trusted authored reference programs only, using the same Java grading worker as Docker."""
import json,pathlib,sys,tempfile
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'runner'))
from grade_java import grade
bank=json.loads((ROOT/'content/coding-assessment.json').read_text());total=0
with tempfile.TemporaryDirectory() as temp:
    source=pathlib.Path(temp)/'Main.java'
    for q in bank:
        source.write_text(q['reference']); r=grade(source,[x['input'] for x in q['cases']],q.get('methodHarness'));assert r['compile']['status']=='ok',(q['id'],r['compile']);
        for c,a in zip(q['cases'],r['runs']):
            assert a['status']=='ok' and a['output'].rstrip('\n')==c['expected'],(q['id'],c,a);total+=1
    source.write_text('public class Main { public static void main(String[] args) { System.out.println(2); }}');assert grade(source,[''])['runs'][0]['output']=='2\n'
    source.write_text('public class Main { public static void main(String[] args) { nope; }}');assert grade(source,[''])['compile']['status']=='runtime-error'
    source.write_text('public class Main { public static void main(String[] args) { throw new RuntimeException("test"); }}');assert grade(source,[''])['runs'][0]['status']=='runtime-error'
    source.write_text('public class Main { public static void main(String[] args) { while(true) {} }}');assert grade(source,[''])['runs'][0]['status']=='timeout'
    source.write_text('public class Main { public static void main(String[] args) { while(true) System.out.println("test"); }}');assert grade(source,[''])['runs'][0]['status']=='output-limit'
print(f'{len(bank)} reference programs, {total} real Java cases, compile/runtime/timeout/output limit checks passed')
