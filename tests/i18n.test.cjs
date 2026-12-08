const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { parseRoster, matchFile } = require("../matcher.js");

const root = path.resolve(__dirname, "..");
const read = filename => readFileSync(path.join(root, filename), "utf8");
const page = read("index.html");
const context = vm.createContext({});
context.window = context;
const catalogs = new Map();

// Follow the page's script order so that missing or misplaced catalogs fail here.
for (const [, src] of page.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) {
  if (src !== "i18n.js" && !src.startsWith("locales/")) continue;
  vm.runInContext(read(src), context, { filename: src });
  if (src === "i18n.js") {
    const original = context.RollcallI18n.register;
    context.RollcallI18n.register = (code, catalog) => {
      assert.ok(!catalogs.has(code), `Duplicate locale: ${code}`);
      catalogs.set(code, catalog);
      original(code, catalog);
    };
  }
}

test("all ten published catalogs contain the English keys and interpolation fields", () => {
  const codes = ["en", "zh-Hans", "hi", "es", "ar", "fr", "bn", "pt", "id", "ur"];
  assert.deepEqual([...catalogs.keys()].sort(), codes.sort());
  const english = catalogs.get("en");
  const keys = Object.keys(english).sort();
  const fields = text => (text.match(/\{\w+\}/g) || []).sort();
  for (const [code, catalog] of catalogs) {
    assert.deepEqual(Object.keys(catalog).sort(), keys, code);
    for (const key of keys) {
      const label = code + "." + key;
      assert.equal(typeof catalog[key], "string", label);
      assert.ok(catalog[key].trim(), label);
      assert.deepEqual(fields(catalog[key]), fields(english[key]), label);
    }
  }
});

test("spreadsheet headers accept each language's labels independently of the interface language", () => {
  const { isTranslatedHeader } = context.RollcallI18n;
  for (const [code, { name, idHeader }] of catalogs) {
    assert.ok(isTranslatedHeader(name, idHeader), code);
    assert.ok(isTranslatedHeader(name, "ID"), code);
    assert.ok(isTranslatedHeader(name, ""), code);
    assert.ok(!isTranslatedHeader(name, "S123"), code);
    const input = `${name}\t${idHeader}\nAna Silva\tS123`;
    const { people, warnings } = parseRoster(input, {isHeader: isTranslatedHeader});
    assert.deepEqual(people.map(p => [p.name, p.identifier]), [["Ana Silva", "S123"]], code);
    assert.deepEqual(warnings, [], code);
  }
  assert.ok(isTranslatedHeader(" NAME ", "id"));
  assert.ok(!isTranslatedHeader("Ana Silva", "ID"));
});

test("native-script filenames keep exact names and ambiguous matches across supported scripts", () => {
  const samples = [
    ["李明", "作业_李明.pdf"],
    ["आशा सिंह", "आशा-सिंह_रिपोर्ट.pdf"],
    ["মেঘনা দাস", "প্রতিবেদন_মেঘনা-দাস.pdf"],
    ["سلمى عمر", "تقرير_سلمى-عمر.pdf"],
    ["مریم شاہ", "رپورٹ_مریم-شاہ.pdf"],
    ["Luís Silva", "RELATÓRIO_LUÍS-SILVA.pdf"]
  ];
  const { people } = parseRoster(samples.map(([name]) => name).join("\n"));
  for (const [index, [name, filename]] of samples.entries()) {
    assert.equal(people[index].name, name);
    assert.deepEqual(matchFile(filename, people), {status: "matched", candidates: [people[index].id]});
    const repeated = parseRoster(`${name}\tS001\n${name}\tS002`).people;
    assert.deepEqual(matchFile(filename, repeated), {status: "ambiguous", candidates: repeated.map(p => p.id)});
  }
});
