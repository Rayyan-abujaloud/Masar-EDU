'use strict';

(() => {
  const bank = document.querySelector('[data-bank]');
  if (!bank) return;
  const questions = JSON.parse(document.querySelector('#question-bank-data').textContent);
  const get = name => bank.querySelector('[data-bank-' + name + ']');
  const controls = Object.fromEntries([
    'chapter','kind','picker','meta','position','prompt','code','input','answer-wrap','answer',
    'choices','check','feedback','result','explanation','trace','previous','next'
  ].map(name => [name,get(name)]));
  const chapterNames = Object.fromEntries([...controls.chapter.options].map(option => [option.value,option.text]));
  const memoryKey = 'masar-java-bank-selection-v1';
  let matches = [];
  let index = 0;
  let recorded = false;

  const normalize = string => string.replace(/\r\n?/g,'\n').trim().split('\n')
    .map(line => line.trim().replace(/[ \t]+/g,' ')).join('\n');

  function rememberSelection() {
    try {
      localStorage.setItem(memoryKey,JSON.stringify({
        chapter:controls.chapter.value, kind:controls.kind.value, id:matches[index]?.id
      }));
    } catch { /* The bank stays usable without browser storage. */ }
  }

  function formatCode(code) {
    const pattern = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n]*|\b(?:class|public|static|int|double|boolean|void|char|new|if|else|for|do|while|return|switch|case|break|default|continue|true|false|import)\b|\b\d+(?:\.\d+)?\b)/g;
    const output = controls.code.querySelector('code');
    const fragment = document.createDocumentFragment();
    let start = 0;
    for (const match of code.matchAll(pattern)) {
      fragment.append(code.slice(start,match.index));
      const token = document.createElement('span');
      token.className = match[0].startsWith('//') ? 'comment' : /^["']/.test(match[0]) ? 'st' : /^\d/.test(match[0]) ? 'num' : 'kw';
      token.textContent = match[0];
      fragment.append(token);
      start = match.index + match[0].length;
    }
    fragment.append(code.slice(start));
    output.replaceChildren(fragment);
  }

  function showQuestion(nextIndex) {
    index = nextIndex;
    recorded = false;
    const question = matches[index];
    controls.picker.value = question.id;
    controls.meta.textContent = ui(chapterNames[question.chapter]) + ' · ' + ui(question.kind === 'trace' ? 'تتبّع الشيفرة' : 'فهم المفاهيم');
    controls.position.textContent = ui('السؤال '+(index+1)+' من '+matches.length,'Question '+(index+1)+' of '+matches.length);
    controls.prompt.textContent = question.prompt;
    const tracing = question.kind === 'trace';
    controls.code.hidden = !tracing;
    controls.input.hidden = !question.input;
    controls['answer-wrap'].hidden = !tracing;
    controls.choices.hidden = tracing;
    controls.answer.value = '';
    controls.feedback.hidden = true;
    controls.choices.replaceChildren();
    if (tracing) {
      formatCode(question.code);
      controls.input.querySelector('pre').textContent = question.input || '';
    } else {
      for (const choice of question.choices) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'bank-choice';
        input.value = choice;
        label.append(input,document.createTextNode(choice));
        controls.choices.append(label);
      }
    }
    controls.previous.disabled = index <= 0;
    controls.next.disabled = index >= matches.length - 1;
    rememberSelection();
  }

  function filter(preferredId) {
    const chapter = controls.chapter.value;
    const kind = controls.kind.value;
    matches = questions.filter(question =>
      (chapter === 'all' || question.chapter === Number(chapter)) &&
      (kind === 'all' || question.kind === kind));
    controls.picker.replaceChildren(...matches.map((question,n) => new Option(
      ui('السؤال '+(n+1)+' · الفصل '+question.chapter,'Question '+(n+1)+' · Chapter '+question.chapter),question.id)));
    const first = matches.findIndex(question => question.id === preferredId);
    showQuestion(Math.max(0,first));
  }

  function checkAnswer() {
    const question = matches[index];
    const isTrace = question.kind === 'trace';
    const answer = isTrace
      ? normalize(controls.answer.value)
      : controls.choices.querySelector('input:checked')?.value;
    const correct = answer === (isTrace ? normalize(question.answer) : question.answer);
    if(answer && !recorded){window.MasarReview?.record('bank:'+question.id,correct,'bank',answer);recorded=true;}
    controls.feedback.hidden = false;
    controls.feedback.classList.toggle('wrong',!correct);
    controls.result.textContent = ui(!answer ? 'أدخل إجابة أولًا.' : correct ? 'إجابة صحيحة.' : 'الإجابة تحتاج إلى مراجعة.');
    controls.explanation.textContent = answer ? question.explanation : '';
    controls.trace.hidden = !answer || !isTrace;
    const body = controls.trace.tBodies[0];
    body.replaceChildren();
    if (answer && isTrace) {
      for (const step of question.steps) {
        const row = body.insertRow();
        step.forEach((text,i) => {
          const cell = row.insertCell();
          if (i) {
            const pre = document.createElement('pre');
            pre.dir = 'ltr';
            pre.textContent = text || '—';
            cell.append(pre);
          } else cell.textContent = text;
        });
      }
    }
  }

  controls.chapter.addEventListener('change',() => filter());
  controls.kind.addEventListener('change',() => filter());
  controls.picker.addEventListener('change',() => showQuestion(matches.findIndex(question => question.id === controls.picker.value)));
  controls.previous.addEventListener('click',() => showQuestion(index - 1));
  controls.next.addEventListener('click',() => showQuestion(index + 1));
  controls.check.addEventListener('click',checkAnswer);
  controls.choices.addEventListener('change',()=>{recorded=false;});
  controls.answer.addEventListener('input',()=>{recorded=false;});
  controls.answer.addEventListener('keydown',event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') checkAnswer();
  });

  let previous;
  try { previous = JSON.parse(localStorage.getItem(memoryKey) || 'null'); } catch { /* Use defaults. */ }
  if ([...controls.chapter.options].some(option => option.value === previous?.chapter)) controls.chapter.value = previous.chapter;
  if ([...controls.kind.options].some(option => option.value === previous?.kind)) controls.kind.value = previous.kind;
  filter(previous?.id);
})();

