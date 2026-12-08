(() => {
  "use strict";

  function normalize(value) {
    return value.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
  }

  function englishWarning(key, line) {
    return key === "warnName" ? `Line ${line} was skipped because it has no name.`
      : `Line ${line} was skipped. Paste a name and up to one ID column.`;
  }

  // Keep delimiters until the record is complete. A tab takes precedence over
  // commas in an unquoted TSV name such as "Brooks, Avery" followed by a tab.
  function rosterRecords(text) {
    const rows = [];
    const input = text.replace(/\r\n?/gu, "\n");
    let parts = [];
    let separators = [];
    let field = "";
    let quoted = false;
    let closed = false;
    let invalid = false;
    let line = 1;
    let start = 1;
    for (let i = 0; i <= input.length; i++) {
      const ch = input[i];
      if (ch === '"' && quoted) {
        if (input[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (ch === '"' && !closed && !field.trim()) {
        quoted = true;
      } else if (!quoted && (ch === "\t" || ch === "," || ch === "，")) {
        parts.push(field);
        separators.push(ch);
        field = "";
        closed = false;
      } else if (ch === undefined || (!quoted && ch === "\n")) {
        parts.push(field);
        if (parts.some(value => value.trim()) || invalid || quoted) {
          const tab = separators.includes("\t");
          const cells = [parts[0]];
          for (const [j, sep] of separators.entries()) {
            if (!tab || sep === "\t") cells.push(parts[j + 1]);
            else cells[cells.length - 1] += sep + parts[j + 1];
          }
          const rawPair = cells.length === 2 && !tab
            ? (cells[0] + separators[0] + cells[1]).trim() : "";
          rows.push({ line: start, cells: cells.map(value => value.trim()), rawPair, invalid: invalid || quoted });
        }
        parts = [];
        separators = [];
        field = "";
        quoted = false;
        closed = false;
        invalid = false;
        start = line + 1;
      } else {
        if (closed && ch.trim()) invalid = true;
        field += ch;
      }
      if (ch === "\n") line++;
    }
    return rows;
  }

  function headerPair(name, identifier, isHeader) {
    const knownName = /^(?:(?:(?:full|student) )?name|姓名|学生姓名|學生姓名)$/u.test(normalize(name));
    const knownId = /^(?:(?:student |employee )?id|identifier|学号|學號|编号|編號)?$/u.test(normalize(identifier));
    return (knownName && knownId) || Boolean(isHeader?.(name, identifier));
  }

  function looksLikeId(value) {
    const text = normalize(value);
    return /^[a-z\p{Nd}._-]+$/u.test(text) && /\p{Nd}/u.test(text);
  }

  function inferredOrder(cells) {
    if (cells.length !== 2) return null;
    const left = looksLikeId(cells[0]);
    const right = looksLikeId(cells[1]);
    return left === right ? null : left ? "idFirst" : "nameFirst";
  }

  function parseRoster(text, {isHeader, formatWarning = englishWarning} = {}) {
    const people = [];
    const warnings = [];
    const occurrences = new Map();
    const rows = rosterRecords(text);
    for (const row of rows) {
      while (row.cells.length > 2 && !row.cells.at(-1)) row.cells.pop();
    }
    let headerOrder = null;
    if (rows.length && !rows[0].invalid && rows[0].cells.length <= 2) {
      const [first, second = ""] = rows[0].cells;
      if (headerPair(first, second, isHeader)) {
        if (second) headerOrder = "nameFirst";
        rows.shift();
      } else if (second && headerPair(second, first, isHeader)) {
        headerOrder = "idFirst";
        rows.shift();
      }
    }
    const observed = new Set(rows.filter(row => !row.invalid).map(row => inferredOrder(row.cells)).filter(Boolean));
    const typical = observed.size === 1 ? [...observed][0] : null;
    for (const {line, cells, rawPair, invalid} of rows) {
      if (invalid || cells.length > 2) {
        warnings.push(formatWarning("warnColumns", line));
        continue;
      }
      let [name, identifier = ""] = cells;
      const inferred = inferredOrder(cells);
      if (!headerOrder && !inferred && !typical && rawPair && name && identifier) {
        // Without evidence of an ID column, "Brooks, Avery" is a display name.
        name = rawPair;
        identifier = "";
      } else if ((headerOrder || inferred || (cells.length === 2 && typical)) === "idFirst") {
        [name, identifier] = [identifier, name];
      }
      if (!name) {
        warnings.push(formatWarning("warnName", line));
        continue;
      }
      const key = [normalize(name), normalize(identifier)];
      const group = JSON.stringify(key);
      const occurrence = (occurrences.get(group) || 0) + 1;
      occurrences.set(group, occurrence);
      people.push({ id: JSON.stringify([...key, occurrence]), name, identifier });
    }
    return { people, warnings };
  }

  function words(value) {
    // Keep unbroken Han text together so that a short name inside another name
    // cannot claim that person's file. Separate scripts at their boundaries.
    return value.match(/\p{Script=Han}+|(?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}])+/gu) || [];
  }

  function hasSequence(fileWords, nameWords) {
    if (!nameWords.length || nameWords.length > fileWords.length) return false;
    return fileWords.some((word, start) =>
      word === nameWords[0] && nameWords.every((part, offset) => part === fileWords[start + offset])
    );
  }

  function hasName(fileWords, name) {
    const normalized = normalize(name);
    if (hasSequence(fileWords, words(normalized))) return true;
    const parts = normalized.split(",");
    return parts.length === 2 && parts.every(part => part.trim())
      && hasSequence(fileWords, words(parts[1] + " " + parts[0]));
  }

  function possibleCjkNames(stem, people) {
    const cjk = /^[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u;
    const hits = [];
    for (const person of people) {
      const name = normalize(person.name).replace(/\s+/gu, "");
      if (!cjk.test(name) || [...name].length < 2) continue;
      for (let start = stem.indexOf(name); start !== -1; start = stem.indexOf(name, start + 1)) {
        hits.push({ start, end: start + name.length, id: person.id });
      }
    }
    // A contained hit loses only at that position. A second occurrence of
    // the shorter name elsewhere still contributes a candidate of its own.
    hits.sort((a, b) => a.start - b.start || b.end - a.end);
    const ids = new Set();
    let lastStart = -1;
    let lastEnd = -1;
    for (const hit of hits) {
      if (hit.end <= lastEnd && (hit.start !== lastStart || hit.end !== lastEnd)) continue;
      ids.add(hit.id);
      lastStart = hit.start;
      lastEnd = hit.end;
    }
    return people.filter(person => ids.has(person.id)).map(person => person.id);
  }

  function hasIdentifier(stem, identifier) {
    const id = normalize(identifier);
    if (!id) return false;
    if (stem === id) return true;
    // Small IDs such as "1" are useful alone, but can also be a copy number.
    if ((id.match(/[\p{L}\p{N}]/gu) || []).length < 3) return false;
    for (let start = stem.indexOf(id); start !== -1; start = stem.indexOf(id, start + 1)) {
      const before = stem.slice(0, start);
      const after = stem.slice(start + id.length);
      if (!/[\p{L}\p{M}\p{N}]$/u.test(before) && !/^[\p{L}\p{M}\p{N}]/u.test(after)) return true;
    }
    return false;
  }

  function matchFile(filename, people) {
    const basename = filename.split(/[\\/]/u).pop();
    const stem = normalize(basename.replace(/\.[^.]+$/u, ""));
    const fileWords = words(stem);
    const byName = people.filter(person => hasName(fileWords, person.name));
    const byId = people.filter(person => hasIdentifier(stem, person.identifier));

    if (byId.length === 1 && byName.every(person => normalize(person.name) === normalize(byId[0].name))) {
      return { status: "matched", candidates: [byId[0].id] };
    }

    const candidateIds = new Set([...byName, ...byId].map(person => person.id));
    const candidates = people.filter(person => candidateIds.has(person.id)).map(person => person.id);
    if (!candidates.length) {
      const possible = possibleCjkNames(stem, people);
      return { status: possible.length ? "ambiguous" : "unmatched", candidates: possible };
    }
    return { status: candidates.length === 1 ? "matched" : "ambiguous", candidates };
  }

  const matcher = { parseRoster, matchFile };
  if (typeof window !== "undefined") window.RollcallMatcher = matcher;
  if (typeof module !== "undefined" && module.exports) module.exports = matcher;
})();
