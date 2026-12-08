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

test("all published catalogs contain the English keys and interpolation fields", () => {
  const codes = [
    "ar", "bn", "cs", "da", "de", "el", "en", "es", "fi", "fr", "he", "hi",
    "id", "it", "ja", "ko", "nb", "nl", "pl", "pt", "sv", "ur", "zh-Hans", "zh-Hant"
  ];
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

test("shared regional links select the right catalog, script and reading direction", () => {
  context.URL = URL;
  context.Option = class {
    constructor(label, value) { this.label = label; this.value = value; }
  };
  context.localStorage = {getItem: () => null};
  for (const [requested, expected] of [
    ["zh-TW", "zh-Hant"], ["zh-HK", "zh-Hant"], ["zh-MO", "zh-Hant"],
    ["zh-Hant-CN", "zh-Hant"], ["zh-Hans-TW", "zh-Hans"], ["zh", "zh-Hans"],
    ["no-NO", "nb"], ["nb-NO", "nb"], ["de-CH", "de"], ["ja-JP", "ja"],
    ["ko-KR", "ko"], ["he-IL", "he"], ["ar", "ar"], ["ur", "ur"], ["unknown!", "en"]
  ]) {
    const options = [];
    const select = {add(option) { options.push(option.value); }, addEventListener() {}};
    context.document = {documentElement: {}, getElementById: () => select, querySelectorAll: () => []};
    context.location = {href: "https://example.test/?lang=" + requested};
    context.RollcallI18n.init(() => {});
    assert.deepEqual(options.sort(), [...catalogs.keys()].sort());
    assert.equal(select.value, expected, requested);
    assert.equal(context.document.documentElement.lang, expected, requested);
    assert.equal(context.document.documentElement.dir, ["ar", "he", "ur"].includes(expected) ? "rtl" : "ltr");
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

test("language selection prioritizes the share link, saved choice, then the first supported browser preference", () => {
  context.URL = URL;
  context.Option = class {};
  context.navigator = {languages: ["xx", "zh-HK", "ja-JP"]};
  for (const [query, saved, expected] of [
    ["?lang=fi", "de", "fi"], ["?lang=xx", "de", "de"],
    ["", null, "zh-Hant"], ["", "xx", "zh-Hant"]
  ]) {
    const select = {add() {}, addEventListener() {}};
    context.location = {href: "https://example.test/" + query};
    context.localStorage = {getItem: () => saved};
    context.document = {documentElement: {}, getElementById: () => select, querySelectorAll: () => []};
    context.RollcallI18n.init(() => {});
    assert.equal(select.value, expected);
  }
});

test("native-script filenames keep exact names and ambiguous matches across supported scripts", () => {
  const samples = [
    ["李明", "作业_李明.pdf"],
    ["陳潔", "報告_陳潔.pdf"],
    ["佐藤さくら", "佐藤さくら_提出.pdf"],
    ["김민지", "보고서_김민지.pdf"],
    ["נועה כהן", "דוח_נועה-כהן.pdf"],
    ["Ελένη Παππά", "εργασία_Ελένη-Παππά.pdf"],
    ["Łukasz Wójcik", "raport_Łukasz-Wójcik.pdf"],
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
