(() => {
  "use strict";

  function normalize(value) {
    return value.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
  }

  function englishWarning(key, line) {
    return key === "warnName" ? `Line ${line} was skipped because it has no name.`
      : `Line ${line} was skipped. Paste a name and up to one ID column.`;
  }

  function parseRoster(text, {isHeader, formatWarning = englishWarning} = {}) {
    const people = [];
    const warnings = [];
    const occurrences = new Map();
    let firstRow = true;

    for (const [index, line] of text.split(/\r\n?|\n/u).entries()) {
      if (!line.trim()) continue;
      const cells = line.split("\t").map(cell => cell.trim());
      while (cells.length > 2 && !cells.at(-1)) cells.pop();
      const [name, identifier = ""] = cells;
      const englishHeader = /^(?:(?:full|student) )?name$/u.test(normalize(name))
        && /^(?:(?:student |employee )?id|identifier)?$/u.test(normalize(identifier));
      const skipHeader = firstRow && cells.length <= 2 && (englishHeader || isHeader?.(name, identifier));
      firstRow = false;
      if (skipHeader) continue;
      if (!name || cells.length > 2) {
        warnings.push(formatWarning(!name ? "warnName" : "warnColumns", index + 1));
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

  function hasName(fileWords, name) {
    const nameWords = words(normalize(name));
    if (!nameWords.length || nameWords.length > fileWords.length) return false;
    return fileWords.some((word, start) =>
      word === nameWords[0] && nameWords.every((part, offset) => part === fileWords[start + offset])
    );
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
    if (!candidates.length) return { status: "unmatched", candidates };
    return { status: candidates.length === 1 ? "matched" : "ambiguous", candidates };
  }

  const matcher = { parseRoster, matchFile };
  if (typeof window !== "undefined") window.RollcallMatcher = matcher;
  if (typeof module !== "undefined" && module.exports) module.exports = matcher;
})();
