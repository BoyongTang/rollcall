(() => {
  "use strict";

  const languages = new Map([
    ["en", "English"], ["id", "Bahasa Indonesia"], ["cs", "Čeština"], ["da", "Dansk"],
    ["de", "Deutsch"], ["es", "Español"], ["fr", "Français"], ["it", "Italiano"],
    ["nl", "Nederlands"], ["nb", "Norsk bokmål"], ["pl", "Polski"], ["pt", "Português"],
    ["fi", "Suomi"], ["sv", "Svenska"], ["el", "Ελληνικά"], ["he", "עברית"],
    ["ur", "اردو"], ["ar", "العربية"], ["hi", "हिन्दी"], ["bn", "বাংলা"],
    ["zh-Hans", "简体中文"], ["zh-Hant", "繁體中文"], ["ja", "日本語"], ["ko", "한국어"]
  ]);
  const messages = new Map();
  const preference = "rollcall.language";
  let current = "en";
  let numbers = new Intl.NumberFormat(current);
  let lists = new Intl.ListFormat(current, {type: "disjunction"});

  function register(code, catalog) {
    messages.set(code, catalog);
  }

  function resolve(code) {
    if (!code) return null;
    try {
      const locale = new Intl.Locale(code);
      let language = locale.language;
      if (locale.language === "zh") {
        language = locale.maximize().script === "Hant" ? "zh-Hant" : "zh-Hans";
      }
      if (language === "no") language = "nb";
      return messages.has(language) ? language : null;
    } catch {
      return null;
    }
  }

  function t(key, values = {}) {
    const template = messages.get(current)[key] ?? messages.get("en")[key];
    if (typeof template !== "string") throw new Error("Unknown message: " + key);
    return template.replace(/\{(\w+)\}/g, (_, name) => {
      const value = values[name];
      if (typeof value === "number") return numbers.format(value);
      return document.documentElement.dir === "rtl" ? "\u2068" + value + "\u2069" : value;
    });
  }

  function apply(code) {
    current = code;
    numbers = new Intl.NumberFormat(code);
    lists = new Intl.ListFormat(code, {type: "disjunction"});
    document.documentElement.lang = code;
    document.documentElement.dir = ["ar", "he", "ur"].includes(code) ? "rtl" : "ltr";
    document.title = t("title");
    document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-aria]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
  }

  function init(onChange) {
    const url = new URL(location.href);
    let saved;
    try { saved = localStorage.getItem(preference); } catch { /* Storage is optional. */ }
    const select = document.getElementById("language");
    for (const [code, nativeName] of languages) {
      if (!messages.has(code)) continue;
      const option = new Option(nativeName, code);
      option.lang = code;
      option.dir = "auto";
      select.add(option);
    }
    const preferences = globalThis.navigator?.languages || [globalThis.navigator?.language];
    const initial = resolve(url.searchParams.get("lang")) || resolve(saved)
      || preferences.map(resolve).find(Boolean) || "en";
    apply(initial);
    select.value = initial;
    select.addEventListener("change", () => {
      apply(select.value);
      try { localStorage.setItem(preference, current); } catch { /* Works without storage. */ }
      // Keep shared language links in sync without reloading the workspace.
      if (url.protocol === "https:" || url.protocol === "http:") {
        url.searchParams.set("lang", current);
        try { history.replaceState(history.state, "", url); } catch { /* Embedded pages may restrict URL changes. */ }
      }
      onChange();
    });
  }

  function isTranslatedHeader(name, identifier) {
    const norm = value => value.normalize("NFKC").trim().toLowerCase();
    for (const catalog of messages.values()) {
      if (norm(catalog.name) === norm(name) && (!identifier ||
        ["id", norm(catalog.idHeader)].includes(norm(identifier)))) return true;
    }
    return false;
  }

  window.RollcallI18n = {register, init, t, isTranslatedHeader,
    number: value => numbers.format(value), list: values => lists.format(values)};
})();
