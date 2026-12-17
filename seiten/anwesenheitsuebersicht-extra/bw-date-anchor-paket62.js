'use strict';

(() => {
  const enhanced=new WeakSet();

  function attach(field,source) {
    if(!field || !source || enhanced.has(field))return;
    enhanced.add(field);
    const copy=document.createElement('button');
    copy.type='button';
    copy.className='bw-date-copy';
    const sourceLabel=source.labels?.[0]?.textContent.trim() || 'Beginn';
    copy.textContent='Datum aus „'+sourceLabel+'“ übernehmen';
    field.after(copy);

    function valueFromSource() {
      if(!source.value || !source.validity.valid)return '';
      if(field.type==='date')return source.value.slice(0,10);
      return source.value.slice(0,10)+'T'+(field.value.slice(11) || source.value.slice(11) || '00:00');
    }

    function update() {
      const proposed=valueFromSource();
      copy.hidden=!proposed || proposed===field.value || field.readOnly;
    }

    function setValue(value) {
      if(!value || field.matches(':disabled') || field.readOnly || field.value===value)return;
      const check=field.cloneNode();
      check.value=value;
      if(!check.validity.valid)return;
      field.value=value;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      field.dispatchEvent(new Event('change',{bubbles:true}));
    }

    copy.addEventListener('click',()=>{
      setValue(valueFromSource());
      field.focus();
    });
    source.addEventListener('input',update);
    source.addEventListener('change',()=>{
      if(field.hasAttribute('data-bw-date-default') && !field.value)setValue(valueFromSource());
      update();
    });
    for(const event of ['input','change','focus'])field.addEventListener(event,update);
    field.form?.addEventListener('reset',()=>queueMicrotask(update));
    update();
  }

  window.bwAnchorDate=attach;
  const init=()=>{
    for(const field of document.querySelectorAll('input[data-bw-date-anchor]')) {
      const area=field.closest('[data-bw-date-scope]') ?? field.form ?? document;
      attach(field,area.querySelector(field.dataset.bwDateAnchor));
    }
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
