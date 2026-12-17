# Usage

## Load and import

- **Load** replaces the current document with the selected SVG or image.
- **Import** accepts multiple files and adds each file's content inside a `<g id="filename">` group without replacing the current root element or `viewBox`. Raster images are vectorized and grouped in the same way.
- In the desktop app, native file dialogs remember the last folders used for loading, importing, and saving, even after the app is restarted.
- The **Animations** button in the Visual panel toggles SVG animation playback: illuminated means animations are enabled; dimmed means they are paused. The setting also applies to SVGs loaded or updated later.
- If Code is empty on startup, a basic SVG template is created automatically.

## Modes (tabs)

- **Visual**: edit directly on the drawing canvas (select, move, rotate, zoom/pan, and adjust the `viewBox` frame).
- **Code**: text editor with basic syntax highlighting for SVG and embedded CSS. When both panels are active, edits synchronize with Visual/Builder after a short debounce.
- **Builder**: tools and shapes in a sidebar with a preview. Use it to insert elements and resources into `defs` without editing XML manually.

**Code + Visual** and **Code + Builder** can be used in split view.

## Save / export

- Click **Save** to export the SVG (uses a native save dialog when available; otherwise, the browser downloads the file).
- Shortcut: `Ctrl+S` (or `Cmd+S`).

## Tips

- Drawable elements (path, rect, circle, etc.) are wrapped internally to allow consistent transforms (move/rotate). Unnecessary wrappers are removed during export.
- The blue frame indicates the current `viewBox` and can be adjusted with its edge handles.
