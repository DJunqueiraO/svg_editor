# Usage

## Load and import

- In **Settings**, choose an **Image conversion strategy**: **Vectorized** or **Pixelized**. The choice is remembered and applies to raster images loaded or imported. Pixelized images become SVG rectangles aligned to the original pixel grid, preserving each pixel's color and transparency while merging adjacent same-color pixels to reduce SVG size. The rectangles start grouped as one part; expand the structure tree or ungroup them to edit individual rectangles. **Load** replaces the current document.
- **Continue where you left off** is enabled by default. It automatically saves the current SVG, unsaved Code edits, filename, selected part, and view state locally and restores the session on the next launch. Turning it off deletes the saved session.
- **Import** accepts multiple files and adds each file's content inside a `<g id="filename">` group without replacing the current root element or `viewBox`. Raster images use the selected conversion strategy and are grouped in the same way.
- In the desktop app, native file dialogs remember the last folders used for loading, importing, and saving, even after the app is restarted.
- The **Animations** button in the Visual panel toggles SVG animation playback: illuminated means animations are enabled; dimmed means they are paused. The setting also applies to SVGs loaded or updated later.
- If Code is empty on startup, a basic SVG template is created automatically.

## Modes (tabs)

- **Visual**: edit directly on the drawing canvas (select, move, rotate, zoom/pan, and adjust the `viewBox` frame).
- **Code**: text editor with basic syntax highlighting for SVG and embedded CSS. For large SVGs (over 250,000 characters or 5,000 lines), highlighting and automatic preview are paused to keep editing responsive; use **Apply Code** to update Visual/Builder.
- **Builder**: tools and shapes in a sidebar with a preview. Use it to insert elements and resources into `defs` without editing XML manually.
- **Tools**: convert multiple raster images or recursively process a selected folder without opening them in the editor. Folder conversions preserve the selected folder and subfolder hierarchy under `out/` and process images one at a time. Optional **Simplify** applies the Builder simplification to compatible pixel-rectangle SVGs; blank images remain valid blank SVGs, and large jobs yield periodically so they can be canceled. **Format** formats the SVG source.

**Code + Visual** and **Code + Builder** can be used in split view.

In **Builder → Simplify**, trace crisp-edged SVG rectangle groups into compact paths by merging shared edges. The appearance, animated frame groups, CSS classes, and supported SMIL animation elements are preserved. **Ignore layers** opts into flattening pixel-art groups, compositing their opaque pixel layers, and merging the visible pixels; axis-aligned transforms are supported, while effects and other constructs that cannot be flattened without changing the appearance are rejected. When unchecked, Simplify behaves as before. The status shows the character reduction; use `Ctrl+Z` to undo. Tools can simplify pixelized images with up to 1,048,576 rectangles, enough for a 1024 × 1024 image even when every pixel is a separate block.

In Visual and Builder, drag on empty canvas to select parts with a marquee (left-to-right contains; right-to-left intersects). Hold **Shift** to add and **Ctrl/Cmd** to toggle selection. In the structure tree, **Shift-click** selects the range between the last clicked part and the new one. **Group** combines selected siblings into `<g>`; **Ungroup** preserves their on-canvas positions, including group transforms. Shortcuts: **Ctrl/Cmd+G** and **Ctrl/Cmd+Shift+G**.

## Save / export

- Click **Save** to export the SVG. The suggested filename defaults to the file loaded with **Load**; raster images use the same name with an `.svg` extension. Before any file is loaded, it defaults to `edited_artwork.svg`. A native save dialog is used when available; otherwise, the browser downloads the file.
- Shortcut: `Ctrl+S` (or `Cmd+S`).

## Tips

- Drawable elements (path, rect, circle, etc.) are wrapped internally to allow consistent transforms (move/rotate). Unnecessary wrappers are removed during export.
- The blue frame indicates the current `viewBox` and can be adjusted with its edge handles.
