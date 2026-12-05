'use strict';
const welcome = document.querySelector('[data-welcome-terminal]');
if (welcome) {
  const button = welcome.querySelector('[data-welcome-run]');
  const result = welcome.querySelector('[data-welcome-output]');
  const source = Array.from(welcome.querySelectorAll('.code-line'), line => line.textContent).join('\n');

  function runWelcome() {
    if (button.disabled) return;
    button.disabled = true;
    button.setAttribute('aria-busy','true');
    const unavailable = ui('تعذّر تشغيل المعاينة. حاول مرة ثانية.', 'Unable to run the preview. Try again.');
    result.dir = 'auto';
    result.textContent = ui('جارٍ تشغيل المعاينة…','Running the preview…');
    let worker, timer;
    function finish(text, exitCode) {
      clearTimeout(timer);
      worker?.terminate();
      button.disabled = false;
      button.removeAttribute('aria-busy');
      result.dir = exitCode === 0 ? 'ltr' : 'auto';
      result.classList.toggle('failed',exitCode !== 0);
      result.textContent = text.trimEnd() + '\n\nProcess finished with exit code ' + exitCode;
    }
    try { worker = new Worker('/java-worker.js'); }
    catch { finish(unavailable,1); return; }
    worker.onmessage = ({data}) => {
      if (data.kind === 'run') finish(data.output,0);
      else finish(data.message || unavailable,1);
    };
    worker.onerror = event => {
      event.preventDefault();
      finish(unavailable,1);
    };
    timer = setTimeout(() => finish(unavailable,1),2600);
    worker.postMessage({mode:'run',source,input:''});
  }
  button.addEventListener('click',runWelcome);
}
