# Architecture and files

## Main files

| File | Purpose |
|------|---------|
| `index.html` | UI structure: Visual/Code/Builder tabs, panels, buttons, `#canvas` and `#bldCanvas` containers, and code editor. |
| `style.css` | Interface styles, split layouts, dark theme, Builder styles, and active eraser styling. |
| `app.js` | Main logic: SVG loading, editing wrappers, transforms, history, Code synchronization/highlighting, Builder tools, and export. |
| `README.md` (root) | General project documentation. |
| `doc/*.md` | Detailed documentation. |

## Code concepts

- **`svg`**: reference to the currently loaded `<svg>` element (moved between `#canvas` and `#bldCanvas` depending on the active mode).
- **Wrappers**: `<g data-editor-wrapper="...">` elements created around drawable nodes to apply controlled translation and rotation (`data-tx`, `data-ty`, `data-angle`).
- **`drawable`**: selector for editable element types (path, rect, circle, ellipse, line, polyline, polygon, text, use, image, and selected groups).
- **`viewBox`**: ensured or adjusted by `viewBoxEnsure`; a visual overlay is drawn dynamically and removed before serialization/export.
- **History**: `history` / `historyIndex`, with snapshots created by `historySnapshot()` and restored by `restoreHistory()`.
- **Code**: `syncCodeFromVisual()` uses `serializeSvg()`; editing the textarea can trigger `loadSvg()` after a debounce when Code is split with Visual or Builder.
- **Session**: the Settings option controls automatic persistence of the current SVG and editor state through the desktop API or browser IndexedDB.

## Clip paths

The **Clippath** panel creates a `<clipPath>` inside `<defs>` (with an ID such as `clip1`) containing a `rect`, `circle`, or `ellipse`, then assigns `clip-path` to the selected wrappers via `topSelectedWrappers`.

## Export

`serializeSvg()` clones the SVG, removes overlays and editor-only attributes, unwraps wrappers when safe, removes selection styles/markers, and returns an XML string with a declaration.

## Known limitations

- Clip paths created by the editor use automatically generated shapes positioned at the center of the `viewBox`; fine adjustments may require editing in Code.
- Complex SVGs or unusual structures may require manual adjustments in Code.
