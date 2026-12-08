# Rollcall

Who still needs to submit? Paste a roster, drop the files you have received, and copy the missing list. Rollcall matches filenames to names or IDs in your browser.

[Open Rollcall](https://boyongtang.github.io/rollcall/)

[![Rollcall showing a roster, file import controls, and submission results](docs/assets/rollcall.png)](https://boyongtang.github.io/rollcall/)

## Project guides

[English](README.md) · [Bahasa Indonesia](docs/id.md) · [Čeština](docs/cs.md) · [Dansk](docs/da.md) · [Deutsch](docs/de.md) · [Español](docs/es.md) · [Français](docs/fr.md) · [Italiano](docs/it.md) · [Nederlands](docs/nl.md) · [Norsk bokmål](docs/nb.md) · [Polski](docs/pl.md) · [Português](docs/pt.md) · [Suomi](docs/fi.md) · [Svenska](docs/sv.md) · [Ελληνικά](docs/el.md) · [עברית](docs/he.md) · [اردو](docs/ur.md) · [العربية](docs/ar.md) · [हिन्दी](docs/hi.md) · [বাংলা](docs/bn.md) · [简体中文](docs/zh-Hans.md) · [繁體中文](docs/zh-Hant.md) · [日本語](docs/ja.md) · [한국어](docs/ko.md)

## Try it

Open **`index.html`** in a modern browser and click **Try an example**. The example includes a revised submission, two people named Morgan Lee, and a file named `project-final.zip` that needs a human decision.

To use your own files:

1. Paste one name per line, or paste two columns in either order. Rollcall accepts tabs, commas, and full-width commas. Headers such as `Student ID,Name` or `学号，姓名` make the order explicit. Numeric or alphanumeric IDs such as `00042` and `S101` can be recognized without a header. For alphabetic IDs, include a header. A standalone `Brooks, Avery` is a name; in a two-column CSV, quote it as `"Brooks, Avery",S101`.
2. Drop files, a folder, or an LMS ZIP onto **Submission files**. You can also use **Choose files** or **Choose folder**. For a top-level ZIP, **Read ZIP file lists** reads member names and paths locally. Turn it off to count the ZIP itself as one submission. ZIPs inside a folder or another archive count as individual submissions. ZIP64 and split archives need to be unpacked locally before importing their folder.
3. Open **Review** for uncertain matches. Candidate names appear at the top of the assignment menu. For an existing match, use **Edit** to change its owner, return it to review, or remove it.
4. Use **Copy missing** for a reminder list, **Copy table** to paste tab-separated results into a spreadsheet, or **Export CSV** to download an Excel-compatible UTF-8 file. The complete table includes missing people, each submitted file with its path, and unresolved files. Search and filters only affect the on-screen view. Set the ID column to text in your spreadsheet to keep leading zeros and long identifiers.

## Languages

Use the language menu at the top of the page to choose from 24 interface options. The menu lists each language under its own name.

Rollcall supports Arabic (Modern Standard), Bengali, Chinese (Simplified and Traditional), Czech, Danish, Dutch, English, Finnish, French, German, Greek, Hebrew, Hindi, Indonesian, Italian, Japanese, Korean, Norwegian Bokmål, Polish, Portuguese, Spanish, Swedish, and Urdu.

Arabic, Hebrew, and Urdu use a right-to-left layout. To share a regional link, use a language tag such as `?lang=de-CH` for German or `?lang=zh-TW` for Traditional Chinese.

A shared language link takes precedence over your saved choice. On a first visit, Rollcall follows your browser’s preferred languages and falls back to English. Switching languages keeps your roster, files, and manual assignments in place. To share a specific language, switch to it and copy the page URL. [Open Rollcall in Simplified Chinese](https://boyongtang.github.io/rollcall/?lang=zh-Hans)

## How matching works

| Example filename | Result |
| --- | --- |
| `Avery_Brooks.pdf` | Matches Avery Brooks. Spaces, underscores, and hyphens can separate name parts. |
| `S102-report.docx` | Matches the person with the ID `S102`. |
| `Morgan_Lee.pdf` | Goes to **Review** if two people share the name. Adding a unique roster ID to the filename can resolve the match. |
| `张三作业.pdf` or `김민지과제.pdf` | Suggests the embedded roster name in **Review**. A longer overlapping name takes precedence at the same position. |
| `Avery_Brooks.pdf` with roster entry `Brooks, Avery` | Matches the submitted name in given-name-first order. |
| `张三_S101_assignsubmission/report.pdf` | Uses the parent folder to identify the submitter when the filename provides no match. Conflicting folder matches go to **Review**. |

Names match as complete sequences of words, ignoring case. Ann cannot claim a file named `Joanne.pdf`. IDs use exact, case-insensitive matches with boundaries. IDs with fewer than three letters or digits must be the entire filename before the extension, so a copy number such as `(1)` cannot claim a submission.

**Received** includes anyone with at least one assigned file. **Multiple** highlights people with two or more, including revisions. A missing person and an unresolved file can both appear until you confirm who owns the file.

## Local use and hosting

The app uses static HTML, CSS, and JavaScript. It works directly from disk or on a static host such as GitHub Pages. It uses filenames, paths, and file metadata. ZIP imports read the archive directory without extracting the submitted documents. The roster, file list, and assignments live in memory. With work in progress, supported browsers ask before leaving or refreshing the page. Export the table to keep a record. Only the language preference is saved in browser storage.

For local development, serve the project directory:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000`. Run the test suite with Node.js 20 or later:

```sh
node --test
```

## License

[MIT](LICENSE)
