'use strict';
// Language definitions are deliberately independent of the editor and UI.
window.MasarStudioLanguages = Object.freeze([
 {id:'java',name:'Java',ext:'java',mode:'text/x-java',runtime:'java-basic',file:'Main.java',starter:'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, Masar!");\n    }\n}\n'},
 {id:'python',name:'Python',ext:'py',mode:'python',file:'main.py',starter:'def greet(name):\n    print(f"Hello, {name}!")\n\ngreet("Masar")\n'},
 {id:'sql',name:'SQL',ext:'sql',mode:'text/x-sql',file:'query.sql',starter:'SELECT name, grade\nFROM students\nWHERE grade >= 80;\n'},
 {id:'javascript',name:'JavaScript',ext:'js',mode:'javascript',file:'main.js',starter:'const numbers = [1, 2, 3];\nconsole.log(numbers.map(n => n * 2));\n'},
 {id:'typescript',name:'TypeScript',ext:'ts',mode:'application/typescript',file:'main.ts',starter:'const name: string = "Masar";\nconsole.log(name);\n'},
 {id:'html',name:'HTML',ext:'html',mode:'htmlmixed',file:'index.html',starter:'<!doctype html>\n<html lang="en">\n<head><title>Masar</title></head>\n<body><h1>Hello, Masar!</h1></body>\n</html>\n'},
 {id:'css',name:'CSS',ext:'css',mode:'css',file:'style.css',starter:'body {\n    font-family: system-ui;\n    margin: 2rem;\n}\n'},
 {id:'c',name:'C',ext:'c',mode:'text/x-csrc',file:'main.c',starter:'#include <stdio.h>\n\nint main(void) {\n    printf("Hello, Masar!\\n");\n    return 0;\n}\n'},
 {id:'cpp',name:'C++',ext:'cpp',mode:'text/x-c++src',file:'main.cpp',starter:'#include <iostream>\n\nint main() {\n    std::cout << "Hello, Masar!";\n    return 0;\n}\n'},
 {id:'csharp',name:'C#',ext:'cs',mode:'text/x-csharp',file:'Program.cs',starter:'using System;\n\nConsole.WriteLine("Hello, Masar!");\n'},
 {id:'php',name:'PHP',ext:'php',mode:'application/x-httpd-php',file:'main.php',starter:'<?php\necho "Hello, Masar!";\n'},
 {id:'go',name:'Go',ext:'go',mode:'text/x-go',file:'main.go',starter:'package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello, Masar!")\n}\n'},
 {id:'text',name:'Plain text',ext:'txt',mode:null,file:'README.txt',starter:''}
].map(Object.freeze));
