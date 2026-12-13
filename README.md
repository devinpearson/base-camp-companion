# Base Camp Companion (unofficial)

A Chrome extension that adds a clearer home view to Toastmasters Base Camp (your focus path, the next step, every other path with real progress) and a clearer view inside a path (levels and projects in a rail, each project's pages grouped into its parts, and a project kit).

Unofficial and member-made. Not produced or endorsed by Toastmasters International.

## Screenshots

The Chrome Web Store listing images live in `store/`.

| Home: your next step first | Home: checklist, requests and shortcuts |
| --- | --- |
| ![Home view leading with the next step on the focus path](store/01-home-next-step.png) | ![Level checklist with the requests and shortcuts cards](store/02-home-checklist.png) |

| Inside a project | Path overview |
| --- | --- |
| ![Project view with the project's pages grouped into parts](store/03-project-view.png) | ![Path overview with progress and every level](store/04-path-overview.png) |

| File | Use | Size |
| --- | --- | --- |
| `store/01-home-next-step.png` | Store screenshot 1 | 1280x800 |
| `store/02-home-checklist.png` | Store screenshot 2 | 1280x800 |
| `store/03-project-view.png` | Store screenshot 3 | 1280x800 |
| `store/04-path-overview.png` | Store screenshot 4 | 1280x800 |
| `store/promo-tile-440x280.png` | Small promo tile | 440x280 |
| `store/store-icon-128.png` | Store icon | 128x128 |

`store/` is for the listing only. Leave it out of the zip uploaded to the store.

## Status

Published on the [Chrome Web Store](https://chromewebstore.google.com/detail/base-camp-companion-unoff/bcnbcgmhjalalifiafnakgfnhbhmakph).

- Website for members, with install and how-to help: https://basecamp.devinpearson.me
- Privacy policy: https://reports.devinpearson.me/base-camp-companion/privacy

## Principles

- **No separate login.** It runs inside your own signed-in Base Camp tab.
- **Nothing leaves the browser.** No server, no analytics. Settings live in `chrome.storage.sync`.
- **Read-only.** `src/api.js` and `src/background.js` only make GET requests. Completions, approvals and feedback stay in Base Camp's own screens.
- **Fail open.** If an endpoint or the page structure changes, the panel is not drawn and stock Base Camp is untouched.

## Install for development

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose "Load unpacked" and select this folder.
3. Open Base Camp from toastmasters.org. The panel appears above "Paths & Learning".

Options: the extension's Details page, then "Extension options".

## Layout

| File | Role |
| --- | --- |
| `manifest.json` | Manifest V3; two host permissions, `storage` only |
| `src/api.js` | GET wrappers for Base Camp's JSON endpoints |
| `src/background.js` | Service worker: fetches one lesson page as text, for the level checklist |
| `src/model.js` | Pure logic: next step, focus path, home model |
| `src/view.js` | Builds the panel's DOM (textContent only) |
| `src/home.css` | Panel styles, loaded inside a shadow root |
| `src/styles.js` | Attaches the CSS as adopted stylesheets (not blockable by the page's CSP), with a `<link>`/`<style>` fallback |
| `src/content.js` | Home: mounts the panel, watches the single-page app's route changes |
| `src/path-view.js`, `src/path.css` | In-path view: level rail, project header, parts, project kit |
| `src/learning.js` | In-path: mounts the rail and header on `/learning/` pages |
| `options/` | Settings page |
| `popup/` | Toolbar popup: one on/off switch for the whole extension |
| `store/` | Chrome Web Store listing images (not part of the extension) |
| `test/model.test.js` | Unit tests: `node --test` |

## Endpoints used

All on `https://basecamp.toastmasters.org`, with the member's session cookie:

- `/active_enrolled_courses`
- `/api/ti/courses/{course}/progress/`
- `/api/course_home/outline/{course}`
- `/api/course_home/course_metadata/{course}`
- `/api/courseware/sequence/{block}`
- `/api/evaluation_forms/requests/`
- `/api/ti/profile/meeting/logs/`
- `/completed_enrolled_courses`, `/suggested_courses`
- `/xblock/{block}` (HTML of the level checklist page, parsed without running it)

These are undocumented and can change without notice.

## Third-party files

`fonts/` holds Montserrat and Source Sans 3 (latin subsets, from the Fontsource packages), both under the SIL Open Font License; the licence texts sit beside them. Gotham and Myriad Pro, the brand's licensed faces, are not bundled.
