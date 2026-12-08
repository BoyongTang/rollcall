const test = require("node:test");
const assert = require("node:assert/strict");
const {fromFiles, fromDrop, matchPath} = require("../imports.js");
const {parseRoster, matchFile} = require("../matcher.js");

function file(name, bytes = "", relativePath = "") {
  return Object.assign(new Blob([bytes]), {name, lastModified: 12345, webkitRelativePath: relativePath});
}

// Stored (uncompressed) classic ZIP fixtures: local headers + payloads, then
// central records and the end record. Import tests can track which byte ranges were read.
function zip(members, comment = Buffer.alloc(0)) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const member of members) {
    const name = Buffer.from(member.path);
    const data = Buffer.from(member.data || "");
    const extra = member.extra || Buffer.alloc(0);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(member.flags ?? 0x800, 6);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    local.push(localHeader, name, data);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50);
    header.writeUInt16LE((3 << 8) | 20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(member.flags ?? 0x800, 8);
    header.writeUInt32LE(data.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt16LE(extra.length, 30);
    header.writeUInt32LE(member.attributes || 0, 38);
    header.writeUInt32LE(offset, 42);
    central.push(header, name, extra);
    offset += 30 + name.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(members.length, 8);
  end.writeUInt16LE(members.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(comment.length, 20);
  return {bytes: Buffer.concat([...local, directory, end, comment]), directoryStart: offset};
}

test("metadata-only ZIP import preserves relative paths and ignores unsafe paths, directories and platform files", async () => {
  const archive = zip([
    {path: "张三_S101_assignsubmission/report.pdf", data: Buffer.alloc(500000)},
    {path: "王芳_S102_assignsubmission/report.pdf"},
    {path: "李明_S103/student.zip"},
    {path: "__MACOSX/._report.pdf"}, {path: ".DS_Store"}, {path: "../fake.pdf"},
    {path: "/absolute.pdf"}, {path: "C:\\outside.pdf"}, {path: "folder/"},
    {path: "modeDirectory", attributes: 16}, {path: "link", attributes: 0xa0000000}
  ]);
  const original = file("张三.zip", archive.bytes);
  const reads = [];
  const observed = {name: original.name, size: original.size, lastModified: original.lastModified,
    slice(start, end) { reads.push([start, end]); return original.slice(start, end); }};
  const {entries, issues} = await fromFiles([observed]);
  assert.deepEqual(issues, []);
  assert.deepEqual(entries.map(e => e.path), [
    "张三.zip/张三_S101_assignsubmission/report.pdf",
    "张三.zip/王芳_S102_assignsubmission/report.pdf", "张三.zip/李明_S103/student.zip"
  ]);
  assert.equal(entries[0].name, "report.pdf");
  assert.equal(entries[1].matchPath, "王芳_S102_assignsubmission/report.pdf");
  assert.ok(reads.every(([start]) => start >= archive.directoryStart));
  const roster = parseRoster("张三\tS101\n王芳\tS102").people;
  assert.deepEqual(matchPath(entries[1].matchPath, roster, matchFile),
    {status: "matched", candidates: [roster[1].id]});
  const again = await fromFiles([original]);
  assert.deepEqual(entries.map(e => e.key), again.entries.map(e => e.key));
});

test("intentional ZIP submissions, picker folders and ZIP archives inside folders stay single files", async () => {
  const broken = file("student.zip", "archive body need not be read");
  const result = await fromFiles([broken], {expandZip: false});
  assert.equal(result.entries[0].name, "student.zip");
  assert.deepEqual(result.issues, []);
  const incoming = await fromFiles([
    file("student.zip", "", "course/S103/student.zip"),
    file("report.pdf", "", "course/S104/report.pdf"),
    file("report.pdf", "", "course/S105/report.pdf")
  ]);
  assert.deepEqual(incoming.issues, []);
  assert.deepEqual(incoming.entries.map(e => e.path), [
    "course/S103/student.zip", "course/S104/report.pdf", "course/S105/report.pdf"
  ]);
  assert.notEqual(incoming.entries[1].key, incoming.entries[2].key);
});

test("archive comments, unflagged UTF-8, CP437, Unicode Path extra, and an explicit legacy encoding", async () => {
  const unicodeName = Buffer.from("王芳-report.pdf");
  const extra = Buffer.alloc(9 + unicodeName.length);
  extra.writeUInt16LE(0x7075);
  extra.writeUInt16LE(5 + unicodeName.length, 2);
  extra.writeUInt8(1, 4);
  extra.writeUInt32LE(0x0f9653e2, 5); // CRC-32 of "renamed.txt".
  unicodeName.copy(extra, 9);
  const oddComment = Buffer.alloc(28);
  oddComment.writeUInt32LE(0x06054b50, 6);
  oddComment.writeUInt16LE(1, 10); // A false footer signature inside the comment.
  const archive = zip([
    {path: "李明.pdf", flags: 0},
    {path: Buffer.from([0x52, 0x65, 0x6e, 0x82, 0x2e, 0x70, 0x64, 0x66]), flags: 0},
    {path: "renamed.txt", flags: 0, extra}
  ], oddComment);
  const result = await fromFiles([file("bundle.zip", archive.bytes)]);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.entries.map(e => e.name), ["李明.pdf", "René.pdf", "王芳-report.pdf"]);
  const gbk = Buffer.concat([Buffer.from("d5c5c8fd", "hex"), Buffer.from(".pdf")]);
  const old = await fromFiles([file("old.zip", zip([{path: gbk, flags: 0}]).bytes)], {legacyEncoding: "gb18030"});
  assert.equal(old.entries[0].name, "张三.pdf");
});

test("invalid and unsupported archives report a localized issue and preserve valid siblings", async () => {
  const bad = zip([{path: "first.txt"}, {path: "second.txt"}]);
  const second = bad.directoryStart + 46 + Buffer.byteLength("first.txt");
  bad.bytes.writeUInt16LE(65535, second + 28); // Ends beyond the directory.
  const multi = zip([{path: "part.txt"}]).bytes;
  multi.writeUInt16LE(2, multi.length - 18);
  const huge = zip([]).bytes;
  huge.writeUInt32LE(0xffffffff, huge.length - 6);
  const empty = zip([]).bytes;
  const {entries, issues} = await fromFiles([
    file("bad.zip", bad.bytes), file("multipart.zip", multi), file("zip64.zip", huge),
    file("empty.zip", empty), file("not-a-zip.zip", "oops"), file("report.pdf")
  ]);
  assert.deepEqual(entries.map(e => e.path), ["report.pdf"]);
  assert.deepEqual(issues, [
    {path: "bad.zip", code: "archiveUnreadable"}, {path: "multipart.zip", code: "archiveUnsupported"},
    {path: "zip64.zip", code: "archiveUnsupported"}, {path: "not-a-zip.zip", code: "archiveUnreadable"}
  ]);
});

function fileEntry(name) {
  return {name, isFile: true, file(resolve) { queueMicrotask(() => resolve(file(name))); }};
}

function directoryEntry(name, batches) {
  return {name, isDirectory: true, createReader() {
    let next = 0;
    return {readEntries(resolve) { queueMicrotask(() => resolve(batches[next++] || [])); }};
  }};
}

test("drop snapshots file handles, traverses every directory batch, and continues after individual failures", async () => {
  let readable = true;
  const broken = {name: "locked.pdf", isFile: true, file(resolve, reject) { reject(new Error("permission")); }};
  const nested = directoryEntry("S101", [[fileEntry("first.pdf")], [fileEntry("second.pdf")]]);
  const root = directoryEntry("LMS", [[nested, broken], [fileEntry("next.pdf")]]);
  const transfer = {files: [], items: [
    {kind: "string"},
    {kind: "file", webkitGetAsEntry() { assert.ok(readable); return root; }},
    {kind: "file", webkitGetAsEntry() { throw new Error("unavailable"); },
      getAsFile() { assert.ok(readable); return file("fallback.pdf"); }},
    {kind: "file", webkitGetAsEntry() { return null; }, getAsFile() { return null; }}
  ]};
  const pending = fromDrop(transfer);
  readable = false;
  const result = await pending;
  assert.deepEqual(result.entries.map(e => e.path),
    ["LMS/S101/first.pdf", "LMS/S101/second.pdf", "LMS/next.pdf", "fallback.pdf"]);
  assert.deepEqual(result.issues, [
    {path: "LMS/locked.pdf", code: "directoryUnreadable"}, {path: "?", code: "directoryUnreadable"}
  ]);
  assert.equal((await fromDrop({files: [file("plain.pdf")]})).entries[0].path, "plain.pdf");
});

test("filename matches win; ancestor conflicts and ambiguous parent names remain for review", () => {
  const people = parseRoster("Ada Lane\tS101\nJo Lee\tS102\nJo Lee\tS103\nJ. Smith\tS104").people;
  const match = path => matchPath(path, people, matchFile);
  assert.deepEqual(match("class/S101_assignsubmission/report.pdf"), {status: "matched", candidates: [people[0].id]});
  assert.deepEqual(match("class/Jo Lee/S101.pdf"), {status: "matched", candidates: [people[0].id]});
  assert.deepEqual(match("S101/S102/report.pdf"), {status: "ambiguous", candidates: [people[0].id, people[1].id]});
  assert.deepEqual(match("class/J.Smith/report.pdf"), {status: "matched", candidates: [people[3].id]});
  assert.deepEqual(match("class/Jo Lee/report.pdf"), {status: "ambiguous", candidates: [people[1].id, people[2].id]});
  assert.deepEqual(match("class/report.pdf"), {status: "unmatched", candidates: []});
});

test("modern drop handles traverse folders even when legacy directory entries cannot be read", async () => {
  const directory = {kind: "directory", name: "S101", async *values() {
    yield {kind: "file", name: "report.pdf", getFile: async () => file("report.pdf")};
  }};
  const drop = {items: [
    {kind: "file", getAsFileSystemHandle: async () => directory,
      webkitGetAsEntry: () => ({isDirectory: true, name: "S101", createReader() { throw new Error("blocked"); }})},
    {kind: "file", getAsFileSystemHandle: async () => { throw new Error("unavailable"); },
      getAsFile: () => file("other.pdf")}
  ]};
  const {entries, issues} = await fromDrop(drop);
  assert.deepEqual(entries.map(e => e.path), ["S101/report.pdf", "other.pdf"]);
  assert.deepEqual(issues, []);
});
