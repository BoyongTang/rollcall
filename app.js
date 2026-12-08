(() => {
  "use strict";

  const {t} = RollcallI18n;
  const byId = id => document.getElementById(id);
  const roster = byId("roster");
  const picker = byId("file-picker");
  const dropZone = byId("drop-zone");
  const notice = byId("notice");
  const example = byId("example");
  const resetDialog = byId("reset-dialog");
  let people = [];
  let files = [];
  let nextFileId = 0;
  let filter = "all";
  let search = "";
  let exampleActive = false;
  let rosterWarnings = [];
  let noticeMessages = [];

  function translateNotice() {
    noticeMessages.forEach(({node, key, values}) => { node.textContent = t(key, values); });
  }

  function showNotice(...messages) {
    notice.replaceChildren();
    noticeMessages = messages.map(([key, values], index) => {
      const node = document.createElement("span");
      if (index) notice.append(" ");
      notice.append(node);
      return {node, key, values};
    });
    translateNotice();
  }

  function matchRecord(file) {
    const match = RollcallMatcher.matchFile(file.name, people);
    const owner = file.override !== undefined ? file.override
      : match.status === "matched" ? match.candidates[0] : null;
    file.personId = owner;
    file.status = owner ? "matched" : file.override === null ? "unmatched" : match.status;
    file.candidates = match.candidates;
  }

  function renderWarnings() {
    byId("roster-warnings").replaceChildren(...rosterWarnings.map(({key, n}) => {
      const p = document.createElement("p");
      p.textContent = t(key, {n});
      return p;
    }));
  }

  function updateRoster() {
    const parsed = RollcallMatcher.parseRoster(roster.value, {
      isHeader: RollcallI18n.isTranslatedHeader,
      formatWarning: (key, n) => ({key, n})
    });
    people = parsed.people;
    rosterWarnings = parsed.warnings;
    const valid = new Set(people.map(person => person.id));
    for (const file of files) {
      if (file.override && !valid.has(file.override)) delete file.override;
      matchRecord(file);
    }
    renderWarnings();
  }

  function paint() {
    const occupied = Boolean(roster.value || files.length);
    byId("people-count").textContent = t("peopleCount", {n: people.length});
    byId("file-count").textContent = t("fileCount", {n: files.length});
    example.hidden = occupied && !exampleActive;
    example.lastChild.textContent = t(exampleActive ? "clearExample" : "example");
    byId("reset").hidden = !occupied;
    RollcallResults.render({
      people, files, filter, search,
      onFilter(value) { filter = value; paint(); },
      onSearch(value) { search = value; paint(); },
      onAssign(fileId, personId) {
        const file = files.find(item => item.id === fileId);
        if (!file || (personId && !people.some(person => person.id === personId))) return;
        file.override = personId || null;
        matchRecord(file);
        showNotice();
        paint();
      },
      onRemove(fileId) {
        files = files.filter(file => file.id !== fileId);
        showNotice();
        paint();
      },
      onCopy: copyMissing
    });
  }

  function makeRecord(name, key) {
    const file = { id: "file-" + (++nextFileId), name, key };
    matchRecord(file);
    return file;
  }

  function addFiles(incoming) {
    if (!incoming.length) return;
    const known = new Set(files.map(file => file.key));
    const similar = [];
    let added = 0;
    for (const item of incoming) {
      const key = JSON.stringify([item.name, item.size, item.lastModified, item.webkitRelativePath || ""]);
      const record = makeRecord(item.name, key);
      if (known.has(key)) similar.push(record);
      else { files.push(record); added++; }
    }
    exampleActive = false;
    const messages = [["added", {n: added}]];
    if (similar.length) messages.push(["duplicate", {n: similar.length}]);
    showNotice(...messages);
    if (similar.length) {
      const keep = document.createElement("button");
      keep.type = "button";
      keep.dataset.i18n = "addAnyway";
      keep.textContent = t("addAnyway");
      keep.addEventListener("click", () => {
        similar.forEach(matchRecord);
        files.push(...similar);
        showNotice(["added", {n: similar.length}]);
        paint();
      }, { once: true });
      notice.append(keep);
    }
    paint();
  }

  function missingEntries() {
    const received = new Set(files.map(file => file.personId));
    const labels = people.map(person => person.name + (person.identifier ? "\t" + person.identifier : ""));
    const labelCounts = new Map();
    for (const label of labels) {
      labelCounts.set(label, (labelCounts.get(label) || 0) + 1);
    }
    const missing = [];
    people.forEach((person, index) => {
      if (received.has(person.id)) return;
      const label = labels[index];
      missing.push(labelCounts.get(label) > 1 ? label + " (" + t("rosterRow", {n: index + 1}) + ")" : label);
    });
    return missing;
  }

  async function copyMissing() {
    const missing = missingEntries();
    if (!missing.length) return;
    const text = missing.join("\n");
    try {
      let copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        const box = document.createElement("textarea");
        box.value = text;
        box.style.position = "fixed";
        box.style.left = "-9999px";
        document.body.append(box);
        const previous = document.activeElement;
        box.select();
        try { copied = document.execCommand("copy"); }
        finally { box.remove(); previous?.focus(); }
      }
      if (!copied) throw new Error("Copy unavailable");
      const pending = files.filter(file => !file.personId).length;
      const messages = [["copied", {n: missing.length}]];
      if (pending) messages.push(["pending", {n: pending}]);
      showNotice(...messages);
    } catch {
      showNotice(["manualCopy"]);
      const fallback = document.createElement("textarea");
      fallback.readOnly = true;
      fallback.value = text;
      fallback.dataset.i18nAria = "missingList";
      fallback.setAttribute("aria-label", t("missingList"));
      notice.append(fallback);
      fallback.select();
    }
  }

  function clearWorkspace() {
    roster.value = "";
    files = [];
    filter = "all";
    search = "";
    exampleActive = false;
    updateRoster();
    showNotice();
    paint();
    roster.focus();
  }

  roster.addEventListener("input", () => {
    exampleActive = false;
    updateRoster();
    showNotice();
    paint();
  });

  example.addEventListener("click", () => {
    if (exampleActive) { resetDialog.showModal(); return; }
    roster.value = [
      "Avery Brooks\tS101", "Jordan Lee\tS102", "Sam Patel\tS103",
      "Morgan Lee\tS104", "Morgan Lee\tS105", "Riley Chen\tS106"
    ].join("\n");
    updateRoster();
    files = [
      "Avery_Brooks.pdf", "S102-report.docx", "Jordan-Lee-revised.pdf",
      "Morgan_Lee.pdf", "project-final.zip"
    ].map(name => makeRecord(name, "example:" + name));
    exampleActive = true;
    showNotice(["loaded"]);
    paint();
  });

  byId("reset").addEventListener("click", () => resetDialog.showModal());
  resetDialog.addEventListener("close", () => {
    const confirmed = resetDialog.returnValue === "reset";
    resetDialog.returnValue = "";
    if (confirmed) clearWorkspace();
  });
  byId("pick-files").addEventListener("click", () => picker.click());
  picker.addEventListener("change", () => {
    addFiles(Array.from(picker.files));
    picker.value = "";
  });

  const hasFiles = event => Array.from(event.dataTransfer?.types || []).includes("Files");
  let dragDepth = 0;
  dropZone.addEventListener("dragenter", event => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth++;
    dropZone.classList.add("is-dragging");
  });
  dropZone.addEventListener("dragleave", () => {
    if (--dragDepth <= 0) {
      dragDepth = 0;
      dropZone.classList.remove("is-dragging");
    }
  });
  document.addEventListener("dragover", event => {
    if (hasFiles(event)) event.preventDefault();
  });
  document.addEventListener("drop", event => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    dropZone.classList.remove("is-dragging");
    if (dropZone.contains(event.target)) {
      const items = Array.from(event.dataTransfer.items || []);
      if (items.some(item => item.webkitGetAsEntry?.()?.isDirectory)) {
        showNotice(["folder"]);
        return;
      }
      addFiles(Array.from(event.dataTransfer.files));
    }
  });

  const help = byId("help");
  document.addEventListener("click", event => {
    if (help.open && !help.contains(event.target)) help.open = false;
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && help.open) {
      help.open = false;
      help.querySelector("summary").focus();
    }
  });
  RollcallI18n.init(() => {
    renderWarnings();
    translateNotice();
    const fallback = notice.querySelector("textarea");
    if (fallback) fallback.value = missingEntries().join("\n");
    paint();
  });
  paint();
})();
