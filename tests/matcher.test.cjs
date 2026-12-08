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
  for (const filename of ["Joanne.docx", "O'Neill.pdf", "欧阳张三.pdf", "report.Ann", "Ann/report.pdf"]) {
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
