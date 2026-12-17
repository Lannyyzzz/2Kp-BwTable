'use strict';

document.currentScript.previousElementSibling.addEventListener('click',event=>{
  const button=event.currentTarget;
  const preferred=document.querySelector(button.dataset.home);
  const available=element=>element&&!element.disabled&&!element.hidden&&element.getClientRects().length;
  const destination=available(preferred)?preferred:[...document.querySelectorAll('nav button,nav a')].find(available);
  if(destination)destination.click();
  window.scrollTo({top:0});
});
