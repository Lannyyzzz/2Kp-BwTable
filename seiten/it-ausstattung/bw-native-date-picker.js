'use strict';

document.addEventListener('dblclick', event => {
  const field = event.target;
  if (!(field instanceof HTMLInputElement)
    || !field.matches('input:is([type="date"],[type="datetime-local"],[type="month"],[type="week"])')
    || field.matches(':disabled') || field.readOnly
    || typeof field.showPicker !== 'function') return;

  try {
    field.showPicker();
    event.preventDefault();
  } catch (error) {
    // Embedded pages and some browsers allow opening only via the native control.
    if (!['SecurityError','NotAllowedError','InvalidStateError','NotSupportedError'].includes(error.name)) throw error;
  }
});
