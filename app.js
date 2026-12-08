(() => {
  "use strict";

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

  function counted(n, singular, plural = singular + "s") {
    return n + " " + (n === 1 ? singular : plural);
  }

  function showNotice(message = "") {
    notice.textContent = message;
  }

  function matchRecord(file) {
    const match = RollcallMatcher.matchFile(file.name, people);
    const owner = file.override !== undefined ? file.override
      : match.status === "matched" ? match.candidates[0] : null;
    file.personId = owner;
    file.status = owner ? "matched" : file.override === null ? "unmatched" : match.status;
    file.candidates = match.candidates;
  }

  function updateRoster() {
    const parsed = RollcallMatcher.parseRoster(roster.value);
    people = parsed.people;
    const valid = new Set(people.map(person => person.id));
    for (const file of files) {
      if (file.override && !valid.has(file.override)) delete file.override;
      matchRecord(file);
    }
    byId("roster-warnings").replaceChildren(...parsed.warnings.map(warning => {
      const p = document.createElement("p");
      p.textContent = warning;
      return p;
    }));
  }

  function paint() {
    const occupied = Boolean(roster.value || files.length);
    byId("people-count").textContent = counted(people.length, "person", "people");
    byId("file-count").textContent = counted(files.length, "file");
    example.hidden = occupied && !exampleActive;
    example.lastChild.textContent = exampleActive ? "Clear example" : "Try an example";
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
    showNotice(similar.length
      ? counted(added, "file") + " added. " + counted(similar.length, "file") + " already listed with the same metadata."
      : counted(added, "file") + " added.");
    if (similar.length) {
      const keep = document.createElement("button");
      keep.type = "button";
      keep.textContent = "Add anyway";
      keep.addEventListener("click", () => {
        similar.forEach(matchRecord);
        files.push(...similar);
        showNotice(counted(similar.length, "additional file") + " added.");
        paint();
      }, { once: true });
      notice.append(keep);
    }
    paint();
  }

  async function copyMissing() {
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
      missing.push(labelCounts.get(label) > 1 ? label + " (roster #" + (index + 1) + ")" : label);
    });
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
      showNotice("Copied " + counted(missing.length, "missing person", "missing people") + "."
        + (pending ? " Still to review: " + counted(pending, "file") + "." : ""));
    } catch {
      showNotice("Select and copy the missing list below.");
      const fallback = document.createElement("textarea");
      fallback.readOnly = true;
      fallback.value = text;
      fallback.setAttribute("aria-label", "Missing list to copy");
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
    showNotice("Example loaded. Open Review to assign the two unresolved files.");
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
        showNotice("Choose the files inside the folder, then drop them here.");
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
  paint();
})();
