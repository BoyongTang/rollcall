const test = require("node:test");
const assert = require("node:assert/strict");
const { parseRoster, matchFile } = require("../matcher.js");

test("pasted rows accept an optional header, an optional ID, and blank lines", () => {
  const { people, warnings } = parseRoster("\r\nFull name\tStudent ID\r\n Ada Lovelace \t 0042 \r\n王芳\t\r\n");
  assert.deepEqual(people.map(({ name, identifier }) => [name, identifier]), [
    ["Ada Lovelace", "0042"], ["王芳", ""]
  ]);
  assert.deepEqual(warnings, []);
  assert.equal(parseRoster("Name\nAna").people.length, 1);
  assert.deepEqual(parseRoster(" \t "), { people: [], warnings: [] });
});

test("malformed lines produce numbered warnings and leave valid rows usable", () => {
  const roster = parseRoster("Name\tID\nAna\tA23\n\tA24\nBen\tB51\textra\nSam\tB19\t");
  assert.deepEqual(roster.people.map(person => person.name), ["Ana", "Sam"]);
  assert.deepEqual(roster.warnings.map(text => text.match(/^Line (\d+)/u)[1]), ["3", "4"]);
});

test("reordering or inserting people keeps the IDs of the same entries stable", () => {
  const { people: original } = parseRoster("Anna\tA12\nAnna\tB22\nAnna\tA12");
  const { people: reordered } = parseRoster("Ben\nANNA\tB22\nAnna\tA12\nAnna\tA12");
  assert.equal(new Set(original.map(person => person.id)).size, 3);
  assert.deepEqual(reordered.slice(1).map(person => person.id), [
    original[1].id, original[0].id, original[2].id
  ]);
});

test("full names match across punctuation, capitalization, and Unicode normalization", () => {
  const { people } = parseRoster("Chloé O’Neill\nAnn\n张三");
  for (const [filename, index] of [
    ["REPORT_Chloe\u0301-O'NEILL (1).PDF", 0], ["Ann_Notes.csv", 1],
    ["张三-报名表.pdf", 2], ["报名表_张三(1).pdf", 2]
  ]) {
    assert.deepEqual(matchFile(filename, people), { status: "matched", candidates: [people[index].id] });
  }
  for (const filename of ["Joanne.docx", "O'Neill.pdf", "report.Ann", "Ann/report.pdf"]) {
    assert.deepEqual(matchFile(filename, people), { status: "unmatched", candidates: [] });
  }
});

test("repeated names need review, and a unique ID can disambiguate them", () => {
  const { people } = parseRoster("Morgan Lee\tS001\nMorgan Lee\tS002");
  assert.deepEqual(matchFile("Morgan-Lee.docx", people), { status: "ambiguous", candidates: people.map(person => person.id) });
  assert.deepEqual(matchFile("Morgan-Lee_s002.docx", people), { status: "matched", candidates: [people[1].id] });
});

test("conflicting evidence and reused identifiers retain all candidates for review", () => {
  const { people } = parseRoster("Maya West\tID-100\nChris Fox\tID-101\nRuth Yang\tID-101");
  for (const [filename, expected] of [
    ["Maya_West_Chris_Fox.pdf", [0, 1]], ["ID-100_Chris_Fox.pdf", [0, 1]],
    ["ID-101.pdf", [1, 2]], ["ID-100_ID-101.pdf", [0, 1, 2]],
    ["Ruth_Yang_ID-101.pdf", [1, 2]]
  ]) {
    assert.deepEqual(matchFile(filename, people), { status: "ambiguous", candidates: expected.map(i => people[i].id) });
  }
});

test("identifiers require boundaries and weak identifiers cannot match incidental numbers", () => {
  const { people } = parseRoster("Bob\tA.010\nMeg\t01\nRory\t123");
  assert.deepEqual(matchFile("summary_A.010.zip", people), { status: "matched", candidates: [people[0].id] });
  assert.deepEqual(matchFile("01.zip", people), { status: "matched", candidates: [people[1].id] });
  assert.deepEqual(matchFile("12345_then_123.csv", people), { status: "matched", candidates: [people[2].id] });
  for (const filename of ["A.0109.pdf", "A-010.pdf", "notes(01).txt", "Q123.pdf", "12345.txt"]) {
    assert.deepEqual(matchFile(filename, people), { status: "unmatched", candidates: [] });
  }
});

test("Chinese, Japanese, and Korean names attached to assignment words go to review", () => {
  const { people } = parseRoster("张三\n李明\n王芳\n김민지\n田中太郎\n高\n佐藤 さくら");
  for (const [file, index] of [
    ["张三作业.pdf", 0], ["欧阳张三.pdf", 0], ["李明实验报告.docx", 1],
    ["期末报告王芳.docx", 2], ["김민지과제.pdf", 3], ["課題田中太郎.pdf", 4], ["佐藤さくらより.docx", 6]
  ]) {
    assert.deepEqual(matchFile(file, people), { status: "ambiguous", candidates: [people[index].id] });
  }
  assert.deepEqual(matchFile("高等数学.pdf", people), { status: "unmatched", candidates: [] });
  assert.deepEqual(matchFile("欧阳张三作业_王芳.pdf", people), {status: "matched", candidates: [people[2].id]});
});

test("CJK fallback suppresses contained names by span but preserves ties and separate hits", () => {
  const { people } = parseRoster("张三\t1001\n欧阳张三\t1002\n欧阳张三\t1003\n李明\t1004");
  const ids = people.map(person => person.id);
  assert.deepEqual(matchFile("欧阳张三作业.pdf", people), {status: "ambiguous", candidates: [ids[1], ids[2]]});
  assert.deepEqual(matchFile("欧阳张三合写张三与李明.pdf", people), {status: "ambiguous", candidates: ids});
  assert.deepEqual(matchFile("欧阳张三作业_1002.pdf", people), {status: "matched", candidates: [ids[1]]});
});

test("headers and ID-shaped cells support either order across tab, CSV and fullwidth comma", () => {
  for (const text of [
    "学号\t姓名\n20230101\t李明", "學號，姓名\n20230101，李明", "Student ID,Name\n20230101,李明",
    "姓名,学号\n李明,20230101", "20230101\t李明", "20230101,李明", "李明，20230101"
  ]) {
    const {people, warnings} = parseRoster(text);
    assert.deepEqual(warnings, []);
    assert.deepEqual(people.map(p => [p.name, p.identifier]), [["李明", "20230101"]]);
    assert.deepEqual(matchFile("作业_李明.pdf", people), {status: "matched", candidates: [people[0].id]});
  }
  const inferred = parseRoster("20230101,李明\nABC,王芳\n٠٠١٢,محمد");
  assert.deepEqual(inferred.people.map(p => [p.name, p.identifier]), [
    ["李明", "20230101"], ["王芳", "ABC"], ["محمد", "٠٠١٢"]
  ]);
  const isHeader = (name, id) => name === "Nimi" && id === "Tunniste";
  const roster = parseRoster("Tunniste,Nimi\nABC,Aino\nDEF,", {isHeader});
  assert.deepEqual(roster.people.map(p => [p.name, p.identifier]), [["Aino", "ABC"]]);
  assert.match(roster.warnings[0], /^Line 3/);
});

test("comma names preserve display and stable identity, and match in either order", () => {
  const { people, warnings } = parseRoster('Brooks, Avery\n"Smith, Ann"\nGarcia，María');
  assert.deepEqual(warnings, []);
  assert.deepEqual(people.map(p => [p.name, p.identifier]), [
    ["Brooks, Avery", ""], ["Smith, Ann", ""], ["Garcia，María", ""]
  ]);
  for (const [file, index] of [["Avery_Brooks.pdf", 0], ["Brooks-Avery.pdf", 0], ["Ann-Smith.csv", 1], ["María_Garcia.pdf", 2]]) {
    assert.deepEqual(matchFile(file, people), {status: "matched", candidates: [people[index].id]});
  }
  assert.deepEqual(matchFile("Avery.pdf", people), {status: "unmatched", candidates: []});
  for (const [row, namedId] of [
    ['Name,ID\n"Brooks, Avery",001', "001"], ['001,"Brooks, Avery"', "001"],
    ["Brooks, Avery\tS01", "S01"], ['ID,Name\nABC，"Brooks, Avery"', "ABC"]
  ]) {
    const roster = parseRoster(row);
    assert.deepEqual(roster.people.map(p => [p.name, p.identifier]), [["Brooks, Avery", namedId]]);
    assert.deepEqual(roster.warnings, []);
  }
});

test("CSV escapes quotes and embedded line breaks and preserves physical warning line numbers", () => {
  const roster = parseRoster('Name,ID\r\n"Avery ""Ace"" Brooks",001\r\n"Anna\nMaria",002\n,003\n"unclosed,004');
  assert.deepEqual(roster.people.map(p => [p.name, p.identifier]), [['Avery "Ace" Brooks', "001"], ["Anna\nMaria", "002"]]);
  assert.deepEqual(roster.warnings.map(w => w.match(/^Line (\d+)/u)[1]), ["5", "6"]);
  assert.equal(parseRoster('Name,ID\n"Ada"x,004').people.length, 0);
});
