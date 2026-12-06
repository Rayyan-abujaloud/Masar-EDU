'use strict';
(()=>{const nav=document.querySelector('.ec-tabs');if(!nav)return;window.MasarExamTabs={select(key){for(const a of nav.querySelectorAll('[data-ec-tab]')){if(a.dataset.ecTab===key)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}}};if(new URLSearchParams(location.search).get('tab')==='results')window.MasarExamTabs.select('results');})();
