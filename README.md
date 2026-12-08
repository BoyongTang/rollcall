# Rollcall

Who still needs to submit? Paste a roster, drop the files you have received, and copy the missing list. Rollcall matches filenames to names or IDs in your browser.

[Open Rollcall](https://boyongtang.github.io/rollcall/)

## Try it

Open **`index.html`** in a modern browser and click **Try an example**. The example includes a revised submission, two people named Morgan Lee, and a file named `project-final.zip` that needs a human decision.

To use your own files:

1. Paste one name per line into **Roster**. If you have IDs, copy the name and ID columns together from a spreadsheet, in that order. A tab separates the columns.
2. Drop files into **Submission files**, or click **Choose files**. You can add more files later.
3. Open **Review** for filenames that need a decision. Select a person to assign a file. For an existing match, open **Edit** to change its owner, return it to review, or remove it from the list.
4. Click **Copy missing** for the full list of people with no assigned file. If your roster has IDs, they appear next to the names. Review outstanding files before sending a reminder.

## Languages

Use the language menu at the top of the page to switch between English, Simplified Chinese, Hindi, Spanish, Modern Standard Arabic, French, Bengali, Portuguese, Indonesian, and Urdu. Arabic and Urdu use a right-to-left layout. These languages follow the 2026 ranking by total speakers, including second-language speakers. [Ethnologue 200](https://www.ethnologue.com/insights/ethnologue200/)

Rollcall starts in English and remembers your selection on this browser when storage is available. Switching languages keeps your roster, files, and manual assignments in place. To share a specific language, switch to it and copy the page URL. [Open Rollcall in Simplified Chinese](https://boyongtang.github.io/rollcall/?lang=zh-Hans)

## How matching works

| Example filename | Result |
| --- | --- |
| `Avery_Brooks.pdf` | Matches Avery Brooks. Spaces, underscores, and hyphens can separate name parts. |
| `S102-report.docx` | Matches the person with the ID `S102`. |
| `Morgan_Lee.pdf` | Goes to **Review** if two people share the name. Adding a unique roster ID to the filename can resolve the match. |
| `project-final.zip` | Goes to **Review** until someone assigns it. |

Names match as complete sequences of words, ignoring case. Ann cannot claim a file named `Joanne.pdf`. IDs use exact, case-insensitive matches with boundaries. IDs with fewer than three letters or digits must be the entire filename before the extension, so a copy number such as `(1)` cannot claim a submission.

**Received** includes anyone with at least one assigned file. **Multiple** highlights people with two or more, including revisions. A missing person and an unresolved file can both appear until you confirm who owns the file.

## Local use and hosting

The app uses static HTML, CSS, and JavaScript. It works directly from disk and can also be served from a static host such as GitHub Pages. It reads filenames and file metadata. The roster, file list, and manual matches stay in memory until the page reloads or closes. Only the language preference is saved in browser storage.

For local development, serve the project directory:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000`. Run the matching and language tests with Node.js 20 or later:

```sh
node --test
```

## License

[MIT](LICENSE)
