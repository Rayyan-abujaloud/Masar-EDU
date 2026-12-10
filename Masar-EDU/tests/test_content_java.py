"""Additional trusted-content checks using the same Java worker as the Docker runner."""
import json, pathlib, sys, tempfile
root=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'runner'))
from grade_java import grade
traps=json.loads((root/'content/exam-traps.json').read_text(encoding='utf-8'))[30:]
with tempfile.TemporaryDirectory() as temp:
    source=pathlib.Path(temp)/'Main.java'
    for q in traps:
        source.write_text('import java.util.Scanner; public class Main { '+q['setup']+' public static void main(String[] args){ '+q['code']+' }}',encoding='utf-8')
        r=grade(source,[''])
        if q['answer']=='Compilation error':assert r['compile']['status']!='ok',q['id']
        else:assert r['compile']['status']=='ok' and r['runs'][0]['status']=='ok' and r['runs'][0]['output'].rstrip('\n')==q['answer'],(q['id'],r)
    q=json.loads((root/'content/coding-assessment.json').read_text(encoding='utf-8'))[-1]
    source.write_text('public class Main { public static void main(String[] args){System.out.println("6\\n7.3");} }',encoding='utf-8')
    r=grade(source,[q['cases'][0]['input']],q['methodHarness']);assert r['compile']['status']!='ok'
print(f'{len(traps)} new traps and main-only bypass rejection passed.')
