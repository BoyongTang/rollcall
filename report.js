(() => {
  'use strict';

  function groupFiles(people, files) {
    const assigned = new Map(people.map(person => [person.id, []]));
    const unresolved = [];
    for (const file of files) {
      const group = assigned.get(file.personId);
      if (group) group.push(file);
      else unresolved.push(file);
    }
    return {assigned, unresolved};
  }

  function statusFor(count) {
    if (count === 0) return 'missing';
    return count === 1 ? 'received' : 'multiple';
  }

  function displayPath(file) {
    return file.path || file.name;
  }

  function spreadsheetCell(value, delimiter) {
    let text = String(value ?? '');
    // Quoting protects separators. A text prefix keeps formula-like content inert
    // when a spreadsheet opens the CSV, including formulas after whitespace.
    if (/^[\t\r\n]|^[\s\p{Cc}\p{Cf}]*[=+@＝＋＠－-]/u.test(text)) text = "'" + text;
    if (delimiter === '\t' && !/[\t\r\n"]/.test(text)) return text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function makeTable(people, files, t, delimiter) {
    const {assigned, unresolved} = groupFiles(people, files);
    const lines = [];
    function addRow(...cells) {
      lines.push(cells.map(value => spreadsheetCell(value, delimiter)).join(delimiter));
    }
    addRow(t('name'), t('idHeader'), t('status'), t('files'));
    for (const person of people) {
      const group = assigned.get(person.id);
      const status = t(statusFor(group.length));
      if (group.length === 0) addRow(person.name, person.identifier, status, '');
      for (const file of group) addRow(person.name, person.identifier, status, displayPath(file));
    }
    for (const file of unresolved) addRow('', '', t('needsReview'), displayPath(file));
    return lines.join('\r\n');
  }

  const report = {
    groupFiles, statusFor, displayPath,
    makeCsv: (people, files, t) => '\uFEFF' + makeTable(people, files, t, ',') + '\r\n',
    makeTsv: (people, files, t) => makeTable(people, files, t, '\t')
  };
  if (typeof window !== 'undefined') window.RollcallReport = report;
  if (typeof module !== 'undefined' && module.exports) module.exports = report;
})();
