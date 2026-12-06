"""Trusted test fixtures only. Never execute untrusted code on the host."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

RECORDER=Path(__file__).resolve().parents[1]/'runner'/'TraceJava.java'

class JavaTraceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory()
        cls.bin=Path(cls.temp.name)
        subprocess.run(['javac','--release','17','--add-modules','jdk.jdi','-d',str(cls.bin),str(RECORDER)],check=True,timeout=30)
    @classmethod
    def tearDownClass(cls): cls.temp.cleanup()
    def trace(self,code,extra=None,stdin='',entry='Main.java',main='Main'):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/'project'; root.mkdir(); classes=Path(tmp)/'classes'; classes.mkdir()
            for name,text in {entry:code,**(extra or {})}.items():
                p=root/name; p.parent.mkdir(parents=True,exist_ok=True); p.write_text(text,encoding='utf8')
            subprocess.run(['javac','-g','-proc:none','-d',str(classes),*map(str,root.rglob('*.java'))],check=True,timeout=20)
            r=subprocess.run(['java','--add-modules','jdk.jdi','-Xmx128m','-cp',str(self.bin),'TraceJava',main,str(classes),str(root)],input=stdin,text=True,capture_output=True,check=True,timeout=30)
            return json.loads(r.stdout)
    def test_multifile_arrays_and_aliases(self):
        d=self.trace('''public class Main {
 public static void main(String[] args) {
  int[] a = {10,20,30};
  Student s = new Student(95);
  Student alias = s;
  int total = 0;
  for(int i=0;i<a.length;i++) {
   total += a[i];
  }
  int grade = alias.getGrade();
  System.out.println(total+grade);
 }
}''', {'Student.java':'''class Student {
 int grade;
 Student(int g) { grade=g; }
 int getGrade() { return grade; }
}'''})
        self.assertEqual(d['output'].strip(),'155'); self.assertFalse(d['error'])
        self.assertTrue(any(f['file']=='Student.java' and f['depth']==2 for f in d['frames']))
        frames=[{v['name']:v for v in f['variables']} for f in d['frames']]
        frame=next(f for f in frames if 'alias' in f)
        self.assertEqual(frame['alias']['object']['id'],frame['s']['object']['id'])
        self.assertEqual([x['value'] for x in frame['a']['object']['children']],['10','20','30'])
        self.assertEqual(frame['s']['object']['children'][0]['value'],'95')
        self.assertTrue(any(f.get('total',{}).get('value')=='60' for f in frames))
    def test_package_input_unicode(self):
        d=self.trace('''package sample;
import java.util.Scanner;
public class Main {
 public static void main(String[] args) {
  String name=new Scanner(System.in).nextLine();
  System.out.println(name);
 }
}''', stdin='مسار 😀\n',entry='sample/Main.java',main='sample.Main')
        self.assertEqual(d['output'].strip(),'مسار 😀'); self.assertFalse(d['error'])
        self.assertTrue(all(f['file']=='sample/Main.java' for f in d['frames']))
    def test_runtime_error(self):
        d=self.trace('''public class Main {
 public static void main(String[] args) {
  int x = 0;
  System.out.println(4 / x);
 }
}''')
        self.assertIn('ArithmeticException',d['error']);self.assertTrue(any(f['event']=='exception' for f in d['frames']))
    def test_trace_limit(self):
        d=self.trace('''public class Main {
 public static void main(String[] args) {
  for(int i=0;i<10000;i++) {
   int x=i+1;
  }
 }
}''')
        self.assertTrue(d['truncated']);self.assertLessEqual(len(d['frames']),200)
    def test_does_not_call_to_string(self):
        d=self.trace('''public class Main {
 static class Obj {
  int n=3;
  public String toString(){throw new Error("must not call");}
 }
 public static void main(String[] args) {
  Obj a=new Obj();
  System.out.println("done");
 }
}''')
        self.assertFalse(d['error']);self.assertEqual(d['output'].strip(),'done')
        self.assertTrue(any(v.get('object',{}).get('children') for f in d['frames'] for v in f['variables'] if v['name']=='a'))
if __name__=='__main__': unittest.main()
