const test = require('node:test');
const assert = require('node:assert/strict');
const { makeCsv, makeTsv } = require('../report.js');

const english = key => ({
  name: 'Name', idHeader: 'ID', status: 'Status', files: 'Files',
  missing: 'Missing', received: 'Received', multiple: 'Multiple', needsReview: 'Needs review'
})[key];

test('clipboard table uses TSV with independent rows for missing and unassigned entries', () => {
  const text = makeTsv([{id: '1', name: '李明', identifier: '001'}],
    [{name: 'report.pdf', path: 'A/report.pdf', personId: null}], english);
  assert.equal(text, 'Name\tID\tStatus\tFiles\r\n李明\t001\tMissing\t\r\n\t\tNeeds review\tA/report.pdf');
});

test('CSV includes every roster entry and file, in roster order, with paths and separate review rows', () => {
  const people = [
    {id: 'a', name: '王芳', identifier: '000019'},
    {id: 'b', name: 'Jordan', identifier: 'S101'},
    {id: 'c', name: 'Jordan', identifier: 'S102'}
  ];
  const files = [
    {personId: 'c', name: 'report.pdf', path: 'S102/report.pdf'},
    {personId: null, name: 'anonymous.txt'},
    {personId: 'b', name: 'report.pdf', path: 'S101/report.pdf'},
    {personId: 'gone', name: 'unknown.txt'},
    {personId: 'c', name: 'correction.txt'}
  ];
  const expected = [
    '"Name","ID","Status","Files"',
    '"王芳","000019","Missing",""',
    '"Jordan","S101","Received","S101/report.pdf"',
    '"Jordan","S102","Multiple","S102/report.pdf"',
    '"Jordan","S102","Multiple","correction.txt"',
    '"","","Needs review","anonymous.txt"',
    '"","","Needs review","unknown.txt"'
  ];
  assert.equal(makeCsv(people, files, english), '\uFEFF' + expected.join('\r\n') + '\r\n');
});

test('fields safely encode commas, quotes, newlines, and formula-like spreadsheet cells', () => {
  const people = [{id: 'a', name: 'Brooks, "Avery"', identifier: '  +123'}];
  const files = [
    {personId: 'a', name: 'Draft, "one"\nrevised.pdf'},
    {personId: null, name: '=1+1'},
    {personId: null, name: '\t@example'},
    {personId: null, name: '\u200b＝1'},
    {personId: null, name: '-1.csv'}
  ];
  const csv = makeCsv(people, files, english);
  assert.ok(csv.includes('"Brooks, ""Avery""","\'  +123","Received","Draft, ""one""\nrevised.pdf"'));
  for (const file of files.slice(1)) assert.ok(csv.includes('"\'' + file.name + '"'));
});

test('column labels and statuses use the selected interface language', () => {
  const labels = {name: '姓名', idHeader: '编号', status: '状态', files: '文件', missing: '未交'};
  const csv = makeCsv([{id: 'r1', name: '李明'}], [], key => labels[key]);
  assert.equal(csv, '\uFEFF"姓名","编号","状态","文件"\r\n"李明","","未交",""\r\n');
});
