"""Verify authored code outputs and trace tables with actual javac/java (not the browser interpreter)."""
import json, pathlib, subprocess, tempfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
questions=json.loads((ROOT/'content/advanced-exam.json').read_text(encoding='utf-8'))
cases=[]
for q in questions:
    if q['type']=='output':
        for i,v in enumerate([q,*q.get('variants',[])]):
            item={**q,**v};cases.append((q['id']+':'+str(i),item['code'],item.get('methods',''),item.get('input',''),item['answer']))
    elif 'verifyCode' in q:
        expected=q.get('verifyOutput')
        if q['type']=='table': expected='\n'.join(','.join(q['answer'][i:i+len(q['columns'])]) for i in range(0,len(q['answer']),len(q['columns'])))
        cases.append((q['id'],q['verifyCode'],q.get('methods',''),q.get('input',''),expected))
with tempfile.TemporaryDirectory() as temp:
    p=pathlib.Path(temp)
    classes=[]
    for i,(name,code,methods,stdin,expected) in enumerate(cases):
        classes.append(f'class Q{i} {{ {methods}\n public static void main(String[] args) {{\n{code}\n}}\n}}')
    (p/'Cases.java').write_text('import java.util.Scanner;\n'+'\n'.join(classes),encoding='utf-8')
    subprocess.run(['javac','-encoding','UTF-8','--release','17',str(p/'Cases.java')],check=True,capture_output=True,text=True)
    for i,(name,code,methods,stdin,expected) in enumerate(cases):
        result=subprocess.run(['java','-cp',temp,f'Q{i}'],input=stdin,text=True,capture_output=True,timeout=5,check=True)
        assert result.stdout.rstrip('\n')==expected, (name,repr(result.stdout),repr(expected))
print(f'Java verification: {len(cases)} cases passed')
