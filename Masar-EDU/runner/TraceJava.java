import com.sun.jdi.*;
import com.sun.jdi.connect.*;
import com.sun.jdi.event.*;
import com.sun.jdi.request.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.regex.*;
import java.util.concurrent.TimeUnit;

/** JDI trace recorder. Only run in the isolated per-job container. */
public final class TraceJava {
    static final int MAX_FRAMES=200, MAX_BYTES=240000, MAX_OUTPUT=16000;
    static final List<Map<String,Object>> frames=new ArrayList<>();
    static final Map<String,String> sources=new HashMap<>();
    static final Set<String> classes=new HashSet<>();
    static final Set<String> installed=new HashSet<>();
    static final Pattern PACKAGE=Pattern.compile("(?m)^\\s*package\\s+([\\w.]+)\\s*;");
    static int used=0, breakpointCount=0;
    static long mainThread=-1;
    static boolean truncated=false;
    static String error="";
    static VirtualMachine vm;
    static Process child;
    static final Output output=new Output();
    static Map<String,Object> obj(Object... kv) {
        Map<String,Object> m=new LinkedHashMap<>();
        for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);
        return m;
    }
    static String clip(String s,int n){return s.length()>n?s.substring(0,n)+"…":s;}
    static String json(Object o){
        if(o==null)return "null";
        if(o instanceof Number || o instanceof Boolean)return o.toString();
        if(o instanceof Map<?,?> m){StringJoiner j=new StringJoiner(",","{","}");m.forEach((k,v)->j.add(json(k.toString())+":"+json(v)));return j.toString();}
        if(o instanceof Iterable<?> a){StringJoiner j=new StringJoiner(",","[","]");for(Object v:a)j.add(json(v));return j.toString();}
        String s=o.toString();StringBuilder b=new StringBuilder("\"");
        for(int i=0;i<s.length();i++){char c=s.charAt(i);if(c=='"'||c=='\\')b.append('\\').append(c);else if(c<32||c>126)b.append(String.format("\\u%04x",(int)c));else b.append(c);}
        return b.append('"').toString();
    }
    static final class Output {
        private final ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        private boolean clipped=false;
        synchronized void append(byte[] b,int n){int k=Math.min(n,MAX_OUTPUT-bytes.size());if(k>0)bytes.write(b,0,k);if(k<n)clipped=true;}
        synchronized String text(){return bytes.toString(StandardCharsets.UTF_8);}
        synchronized int length(){String s=text();return s.codePointCount(0,s.length());}
        synchronized boolean clipped(){return clipped;}
    }
    static Thread drain(InputStream in){Thread t=new Thread(()->{try(in){byte[] b=new byte[2048];int n;while((n=in.read(b))!=-1)output.append(b,n);}catch(IOException ignored){}});t.setDaemon(true);t.start();return t;}
    static String source(Location l){
        if(!classes.contains(l.declaringType().name()))return null;
        try{return sources.get(l.sourcePath().replace('\\','/'));}catch(AbsentInformationException e){return null;}
    }
    static String method(Location l){return clip(l.declaringType().name()+"."+l.method().name()+"()",100);}
    static String value(Value v){
        if(v==null)return "null";
        if(v instanceof StringReference s)return clip(json(clip(s.value(),100)),180);
        if(v instanceof ArrayReference a)return clip(a.referenceType().name()+" [length="+a.length()+"] #"+a.uniqueID(),180);
        if(v instanceof ObjectReference r)return clip(r.referenceType().name()+" #"+r.uniqueID(),180);
        return clip(v.toString(),180); // JDI primitive mirror, not a call into the student JVM
    }
    static Map<String,Object> inspect(Value v){
        if(!(v instanceof ObjectReference r)||v instanceof StringReference)return null;
        List<Map<String,Object>> children=new ArrayList<>();int count=0;
        if(r instanceof ArrayReference a){count=a.length();List<Value> values=a.getValues(0,Math.min(12,count));for(int i=0;i<values.size();i++)children.add(obj("name","["+i+"]","value",value(values.get(i))));}
        else if(classes.contains(r.referenceType().name())){
            for(Field field:r.referenceType().allFields())if(!field.isStatic()&&!field.isSynthetic()){
                count++;if(children.size()<12)children.add(obj("name",clip(field.declaringType().name()+"."+field.name(),100),"value",value(r.getValue(field))));
            }
        }else return null;
        return obj("id",Long.toString(r.uniqueID()),"type",clip(r.referenceType().name(),100),"kind",r instanceof ArrayReference?"array":"object","children",children,"count",count);
    }
    static void record(ThreadReference thread,Location loc,String event,String detail){
        if(mainThread!=-1&&thread.uniqueID()!=mainThread)return;
        String file=source(loc);if(file==null||loc.lineNumber()<1)return;
        try {
            List<StackFrame> stackFrames=thread.frames();List<Map<String,Object>> stack=new ArrayList<>(),variables=new ArrayList<>();
            int depth=0;
            for(StackFrame sf:stackFrames){String p=source(sf.location());if(p!=null){depth++;if(stack.size()<20)stack.add(obj("file",p,"line",sf.location().lineNumber(),"function",method(sf.location())));}}
            if(!stackFrames.isEmpty()){
                StackFrame top=stackFrames.get(0);List<LocalVariable> locals;
                try{locals=top.visibleVariables();}catch(AbsentInformationException ex){locals=List.of();}
                ObjectReference self=top.thisObject();if(self!=null){Map<String,Object> m=obj("name","this","type",clip(self.referenceType().name(),100),"value",value(self));Map<String,Object> o=inspect(self);if(o!=null)m.put("object",o);variables.add(m);}
                for(LocalVariable local:locals){if(variables.size()>=16)break;Value v=top.getValue(local);Map<String,Object> m=obj("name",clip(local.name(),80),"type",clip(local.typeName(),100),"value",value(v));Map<String,Object> o=inspect(v);if(o!=null)m.put("object",o);variables.add(m);}
            }
            Map<String,Object> item=obj("file",file,"line",loc.lineNumber(),"event",event,"function",method(loc),"depth",depth,"stack",stack,"variables",variables,"outputLength",output.length());
            if(!detail.isEmpty())item.put("detail",clip(detail,180));
            int size=json(item).length();if(frames.size()>=MAX_FRAMES||used+size>MAX_BYTES){truncated=true;return;}used+=size;frames.add(item);
        }catch(IncompatibleThreadStateException | InvalidStackFrameException | ObjectCollectedException ignored){}
    }
    static void install(ReferenceType type)throws AbsentInformationException{
        if(!installed.add(type.name())||!classes.contains(type.name()))return;
        EventRequestManager mgr=vm.eventRequestManager();Set<String> seen=new HashSet<>();
        for(Location l:type.allLineLocations()){
            if(source(l)==null||l.lineNumber()<1||!seen.add(l.method().name()+l.method().signature()+":"+l.codeIndex()))continue;
            if(++breakpointCount>4000){truncated=true;error="Java debug supports up to 4000 executable locations";return;}
            BreakpointRequest bp=mgr.createBreakpointRequest(l);bp.setSuspendPolicy(EventRequest.SUSPEND_ALL);bp.enable();
        }
    }
    static void run(String main,Path classesDir,Path root)throws Exception{
        try(var paths=Files.walk(classesDir)){paths.filter(p->p.toString().endsWith(".class")).forEach(p->{String s=classesDir.relativize(p).toString().replace(File.separatorChar,'.');classes.add(s.substring(0,s.length()-6));});}
        if(classes.size()>256)throw new IOException("Debug supports up to 256 compiled classes");
        try(var paths=Files.walk(root)){for(Path p:paths.filter(p->p.toString().endsWith(".java")).toList()){
            Matcher m=PACKAGE.matcher(Files.readString(p));String key=(m.find()?m.group(1).replace('.','/')+"/":"")+p.getFileName();
            if(sources.putIfAbsent(key,root.relativize(p).toString().replace(File.separatorChar,'/'))!=null)throw new IOException("Ambiguous Java source: "+key);
        }}
        LaunchingConnector connector=Bootstrap.virtualMachineManager().defaultConnector();Map<String,Connector.Argument> a=connector.defaultArguments();
        a.get("main").setValue(main);a.get("options").setValue("-Xmx256m -XX:ActiveProcessorCount=1 -Dfile.encoding=UTF-8 -cp "+classesDir.toAbsolutePath());a.get("suspend").setValue("true");
        vm=connector.launch(a);child=vm.process();Thread stdout=drain(child.getInputStream()),stderr=drain(child.getErrorStream());
        byte[] input=System.in.readAllBytes();Thread feeder=new Thread(()->{try(OutputStream out=child.getOutputStream()){out.write(input);}catch(IOException ignored){}});feeder.setDaemon(true);feeder.start();
        EventRequestManager mgr=vm.eventRequestManager();
        for(String name:classes){ClassPrepareRequest req=mgr.createClassPrepareRequest();req.addClassFilter(name);req.setSuspendPolicy(EventRequest.SUSPEND_ALL);req.enable();}
        ExceptionRequest exceptions=mgr.createExceptionRequest(null,false,true);exceptions.setSuspendPolicy(EventRequest.SUSPEND_ALL);exceptions.enable();
        for(ReferenceType type:vm.allClasses())if(classes.contains(type.name()))install(type);
        long deadline=System.nanoTime()+TimeUnit.SECONDS.toNanos(55);boolean ended=false;
        while(!ended&&!truncated){
            if(System.nanoTime()>deadline){truncated=true;error="Java trace time limit reached";break;}
            EventSet events;
            try{events=vm.eventQueue().remove(250);}catch(VMDisconnectedException ex){break;}
            if(events==null)continue;
            try{for(Event e:events){
                if(e instanceof VMStartEvent start)mainThread=start.thread().uniqueID();
                else if(e instanceof ClassPrepareEvent cp)install(cp.referenceType());
                else if(e instanceof BreakpointEvent bp)record(bp.thread(),bp.location(),"line","");
                else if(e instanceof ExceptionEvent ex){record(ex.thread(),ex.location(),"exception",ex.exception().referenceType().name());error="Uncaught "+ex.exception().referenceType().name();}
                else if(e instanceof VMDeathEvent||e instanceof VMDisconnectEvent)ended=true;
                if(truncated)break;
            }}finally{if(!ended&&!truncated)try{events.resume();}catch(VMDisconnectedException ignored){ended=true;}}
        }
        if(truncated){try{vm.exit(0);}catch(VMDisconnectedException ignored){}}
        if(!child.waitFor(3,TimeUnit.SECONDS)){child.destroyForcibly();child.waitFor(2,TimeUnit.SECONDS);if(!truncated)error="Java process did not terminate";}
        stdout.join(1000);stderr.join(1000);
        if(!child.isAlive()&&child.exitValue()!=0&&error.isEmpty()&&!truncated)error="Java exited with code "+child.exitValue();
    }
    public static void main(String[] args){
        try{run(args[0],Path.of(args[1]),Path.of(args[2]));}catch(Exception e){error=clip(e.getClass().getSimpleName()+": "+e.getMessage(),1000);}
        finally{if(child!=null&&child.isAlive())child.destroyForcibly();if(vm!=null)try{vm.dispose();}catch(RuntimeException ignored){}}
        System.out.println(json(obj("format","masar-java-trace-v1","frames",frames,"output",output.text(),"outputTruncated",output.clipped(),"truncated",truncated,"error",error)));
    }
}
