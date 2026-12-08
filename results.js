(() => {
  'use strict';

  const {t, list, number} = RollcallI18n;
  const {groupFiles, statusFor, displayPath, makeCsv} = RollcallReport;
  const filters = ['all', 'missing', 'received', 'multiple', 'review'];

  function element(tag, className, label) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (label !== undefined) node.textContent = label;
    return node;
  }

  function button(label, className, action, key) {
    const node = element('button', className, label);
    node.type = 'button';
    node.dataset.rKey = key;
    node.addEventListener('click', action);
    return node;
  }

  function icon(name) {
    const paths = {
      copy: 'M6.5 4H3v11h9v-3.5 M7 1.5h8v10H7z',
      download: 'M9 2v9 M5.5 7.5L9 11l3.5-3.5 M3 12v3h12v-3',
      search: 'M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z M10.5 10.5l4 4',
      list: 'M4.5 1.5h7l3 3v11h-10z M11.5 1.5V5h3 M7 8h5 M7 11h4'
    };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 18 18');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'rc-icon');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', paths[name]);
    svg.append(path);
    return svg;
  }

  function personLabel(person) {
    return person.identifier ? person.name + ' (' + person.identifier + ')' : person.name;
  }

  function downloadCsv(people, files) {
    const blob = new Blob([makeCsv(people, files, t)], {type: 'text/csv;charset=utf-8'});
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = 'rollcall.csv';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 30_000);
  }

  function assignmentControls(file, state, labels) {
    const controls = element('div', 'rc-file-actions');
    if (state.people.length) {
      const select = element('select', 'rc-select');
      select.dataset.rKey = 'assign:' + file.id;
      select.setAttribute('aria-label', t('assignFile', {file: displayPath(file)}));
      const placeholder = new Option(t('assign'), '');
      placeholder.disabled = true;
      select.add(placeholder);
      function addPerson(parent, id) {
        const option = new Option(labels.get(id), id);
        option.dir = 'auto';
        parent.append(option);
      }
      const candidates = new Set((file.candidates || []).filter(id => labels.has(id)));
      if (!file.personId && candidates.size) {
        const suggested = element('optgroup');
        suggested.label = t('possibleGroup');
        for (const id of candidates) addPerson(suggested, id);
        select.append(suggested);
        if (candidates.size < labels.size) {
          const others = element('optgroup');
          others.label = t('otherGroup');
          for (const id of labels.keys()) if (!candidates.has(id)) addPerson(others, id);
          select.append(others);
        }
      } else {
        for (const id of labels.keys()) addPerson(select, id);
      }
      if (labels.has(file.personId)) select.add(new Option(t('moveReview'), ''));
      select.value = file.personId || '';
      select.addEventListener('change', () => state.onAssign(file.id, select.value || null));
      controls.append(select);
    }
    const remove = button(t('remove'), 'rc-remove', () => state.onRemove(file.id), 'remove:' + file.id);
    remove.setAttribute('aria-label', t('removeFile', {file: displayPath(file)}));
    controls.append(remove);
    return controls;
  }

  function fileLine(file, state, labels, unresolved, opened) {
    const line = element('div', 'rc-file');
    const top = element('div', 'rc-file-line');
    top.append(element('span', 'rc-filename', displayPath(file)));
    line.append(top);
    if (unresolved) {
      line.append(assignmentControls(file, state, labels));
      return line;
    }
    const details = element('details', 'rc-details');
    const summary = element('summary', 'rc-edit', t('edit'));
    summary.setAttribute('aria-label', t('editFile', {file: displayPath(file)}));
    summary.dataset.rKey = 'edit:' + file.id;
    details.dataset.rOpen = String(file.id);
    details.append(summary);
    // Build the roster picker only for files the user wants to edit.
    const load = () => {
      if (details.open && details.childElementCount === 1) details.append(assignmentControls(file, state, labels));
    };
    details.addEventListener('toggle', load);
    if (opened.has(String(file.id))) {
      details.open = true;
      load();
    }
    top.append(details);
    return line;
  }

  function render(state) {
    const host = document.getElementById('results');
    const {people, files} = state;
    const filter = state.filter || 'all';
    const search = state.search || '';
    const query = search.trim().normalize('NFKC').toLowerCase();
    const includesQuery = value => String(value || '').normalize('NFKC').toLowerCase().includes(query);
    const active = host.contains(document.activeElement) ? document.activeElement : null;
    const key = active?.dataset.rKey;
    const caret = key === 'search' ? [active.selectionStart, active.selectionEnd] : null;
    const opened = new Set(Array.from(host.querySelectorAll('details[open]'), item => item.dataset.rOpen));

    const {assigned, unresolved} = groupFiles(people, files);
    const counts = {all: people.length + unresolved.length, missing: 0, received: 0, multiple: 0, review: unresolved.length};
    for (const group of assigned.values()) {
      if (group.length) counts.received++;
      else counts.missing++;
      if (group.length > 1) counts.multiple++;
    }
    // Roster-position labels distinguish identical names even when IDs were omitted.
    const labelCounts = new Map();
    for (const person of people) {
      const label = personLabel(person);
      labelCounts.set(label, (labelCounts.get(label) || 0) + 1);
    }
    const labels = new Map(people.map((person, index) => {
      let label = personLabel(person);
      if (labelCounts.get(label) > 1) label += ' · ' + t('rosterRow', {n: index + 1});
      return [person.id, label];
    }));

    const frame = element('div', 'rc-results');
    const head = element('div', 'rc-head');
    const title = element('h2', 'rc-title', t('results'));
    title.id = 'rollcall-results-title';
    host.setAttribute('aria-labelledby', title.id);
    const copy = button(t('copy'), 'rc-copy', () => state.onCopy(), 'copy');
    copy.prepend(icon('copy'));
    copy.disabled = !counts.missing;
    copy.title = t('copyTitle');
    const download = button(t('exportCsv'), 'rc-copy', () => downloadCsv(people, files), 'export');
    download.prepend(icon('download'));
    download.disabled = !counts.all;
    const copyTable = button(t('copyTable'), 'rc-copy', () => state.onCopyTable(), 'copyTable');
    copyTable.disabled = !counts.all;
    const actions = element('div', 'rc-head-actions');
    actions.append(copy, copyTable, download);
    head.append(title, actions);
    frame.append(head);

    if (!counts.all) {
      const empty = element('div', 'rc-empty');
      empty.append(icon('list'), element('span', '', t('empty')));
      frame.append(empty);
    } else {
      const bar = element('div', 'rc-toolbar');
      const nav = element('div', 'rc-filters');
      nav.setAttribute('role', 'group');
      nav.setAttribute('aria-label', t('filter'));
      for (const id of filters) {
        const tab = button(t(id), 'rc-tab', () => state.onFilter(id), 'filter:' + id);
        tab.setAttribute('aria-pressed', String(filter === id));
        if (id !== 'all') tab.append(element('span', 'rc-count', number(counts[id])));
        if (id === 'received') tab.title = t('receivedHint');
        nav.append(tab);
      }
      const searchBox = element('label', 'rc-search');
      const input = element('input');
      input.type = 'search';
      input.dir = 'auto';
      input.placeholder = t('search');
      input.setAttribute('aria-label', t('searchHint'));
      input.dataset.rKey = 'search';
      input.value = search;
      input.addEventListener('input', event => {
        if (!event.isComposing) state.onSearch(input.value);
      });
      input.addEventListener('compositionend', () => state.onSearch(input.value));
      searchBox.append(icon('search'), input);
      bar.append(nav, searchBox);
      frame.append(bar);
      if (filter === 'missing' && people.length && unresolved.length) {
        const message = t(counts.missing ? 'pendingMissing' : 'pending', {n: unresolved.length});
        frame.append(element('p', 'rc-review-note', message));
      }

      const table = element('table', 'rc-table');
      table.setAttribute('aria-label', t('table'));
      const thead = table.createTHead();
      const headers = thead.insertRow();
      for (const label of ['name', 'status', 'files']) {
        const th = element('th', '', t(label));
        th.scope = 'col';
        headers.append(th);
      }
      const body = table.createTBody();
      const addRow = (name, extra, type, status, matchedFiles, forReview) => {
        const row = body.insertRow();
        const nameCell = row.insertCell();
        nameCell.append(element('span', 'rc-name', name));
        if (extra) nameCell.append(element('span', 'rc-identifier', extra));
        row.insertCell().append(element('span', 'rc-status rc-' + type, status));
        const fileCell = row.insertCell();
        if (!matchedFiles.length) {
          const none = element('span', 'rc-dash', '—');
          none.setAttribute('aria-label', t('noFiles'));
          fileCell.append(none);
        }
        for (const file of matchedFiles) fileCell.append(fileLine(file, state, labels, forReview, opened));
      };
      for (const [index, person] of people.entries()) {
        const group = assigned.get(person.id);
        const type = statusFor(group.length);
        if (filter !== 'all' && filter !== type && !(filter === 'received' && group.length)) continue;
        if (!includesQuery(labels.get(person.id)) && !group.some(file => includesQuery(displayPath(file)))) continue;
        let extra = person.identifier;
        if (labelCounts.get(personLabel(person)) > 1) {
          extra = [extra, t('rosterRow', {n: index + 1})].filter(Boolean).join(' · ');
        }
        const status = t(type);
        addRow(person.name, extra, type, status, group, false);
      }
      if (filter === 'all' || filter === 'review') {
        for (const file of unresolved) {
          const candidates = (file.candidates || []).map(id => labels.get(id)).filter(Boolean);
          if (!includesQuery(displayPath(file)) && !candidates.some(includesQuery)) continue;
          const hint = candidates.length ? t('possible', {names: list(candidates)}) : '';
          addRow(t('unassigned'), hint, 'review', t('needsReview'), [file], true);
        }
      }
      frame.append(table);
      if (!body.rows.length) {
        const noRoster = filter === 'missing' && !people.length;
        const label = noRoster ? t('noRoster') : query ? t('noSearch') : {
          missing: t('everyone'), received: t('noneReceived'),
          multiple: t('noneMultiple'), review: t('noneReview')
        }[filter] || t('noResults');
        frame.append(element('p', 'rc-no-results', label));
      }
    }

    host.replaceChildren(frame);
    if (key) {
      const target = Array.from(host.querySelectorAll('[data-r-key]')).find(node => node.dataset.rKey === key);
      // When a review or remove action takes its row out of the current view,
      // keep the next keyboard action within this panel.
      const fallback = host.querySelector('[aria-pressed="true"]') || title;
      if (!target && fallback === title) title.tabIndex = -1;
      (target || fallback).focus({preventScroll: true});
      if (target && caret) target.setSelectionRange(...caret);
    }
  }

  window.RollcallResults = {render};
})();
