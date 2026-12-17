'use strict';

globalThis.bwPlanungPersonen = (() => {
  function element(tag, label, className) {
    const node = document.createElement(tag);
    if (label) node.textContent = label;
    if (className) node.className = className;
    return node;
  }

  function button(label, action, accessibleName) {
    const control = element('button', label);
    control.type = 'button';
    if (accessibleName) control.setAttribute('aria-label', accessibleName);
    control.addEventListener('click', action);
    return control;
  }

  function picker({label, selected, candidates, nameOf, maximum = Infinity, compare, fresh, importButton, onChange}) {
    const group = element('section', '', 'group person-group');
    const heading = element('h4', label);
    const body = element('div');
    group.append(heading, body);

    function render(open = false) {
      body.replaceChildren();
      const names = element('div', '', 'chips');
      if(compare)selected.sort(compare);
      for (const id of selected) {
        const name = nameOf(id);
        const item = element('span', name);
        if(fresh?.has(id)){item.classList.add('fresh');item.append(element('small','Neu','badge-new'))}
        const removeLabel = maximum === 1 ? 'Freigeben' : 'Entfernen';
        item.append(button(removeLabel, () => {
          fresh?.delete(id);selected.splice(selected.indexOf(id), 1);
          render(true);
          onChange();
        }, name + ' entfernen'));
        names.append(item);
      }
      body.append(names);
      if(importButton){
        const tools=element('div','','part-tools');
        tools.append(button('+ Person hinzufügen',()=>render(true)),importButton);
        body.append(tools);
      }
      if (selected.length >= maximum) return;

      const search = element('input');
      search.type = 'search';
      search.placeholder = 'Person suchen';
      search.autocomplete = 'off';
      search.setAttribute('aria-label', label + ' – Person suchen');
      const results = element('div', '', 'matches');
      const add = person => {
        if (selected.includes(person._id) || selected.length >= maximum) return;
        selected.push(person._id);
        render(maximum > 1);
        onChange();
        if (maximum === 1) body.querySelector('button')?.focus();
      };
      const matches = () => {
        const terms = search.value.toLocaleLowerCase('de').trim().split(/\s+/).filter(Boolean);
        if (!terms.length) return [];
        return candidates.filter(person => !selected.includes(person._id)
          && terms.every(term => nameOf(person._id).toLocaleLowerCase('de').includes(term))).slice(0, 8);
      };
      search.addEventListener('input', () => {
        const found = matches();
        results.replaceChildren(...found.map(person => button(nameOf(person._id), () => add(person))));
        if (!found.length && search.value.trim()) results.append(element('p', 'Keine passende Person.'));
      });
      search.addEventListener('keydown', event => {
        if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.key !== 'Tab' && event.key !== 'Enter') return;
        const first = matches()[0];
        if (first) {
          event.preventDefault();
          add(first);
        }
      });
      if (maximum === 1 || open) {
        body.append(search,element('small','Mit Tab den ersten Treffer übernehmen.','hint'),results);
        if (open) search.focus();
      } else if(!importButton) {
        const openSearch = button('+ Person hinzufügen', () => render(true));
        body.append(openSearch);
      }
    }

    render();
    return group;
  }

  return {picker};
})();
