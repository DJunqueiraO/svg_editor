# Features

## Visual mode

- Select elements by clicking them (`Ctrl`/`Cmd` supports multi-selection where implemented); selected elements are marked with a visible white outline.
- Select multiple parts by dragging a marquee across the canvas; drag left-to-right to fully contain parts or right-to-left to intersect them. `Shift` adds to the selection, while `Ctrl`/`Cmd` toggles parts. In the structure tree, `Shift` selects the range between the anchor and clicked part.
- Group sibling selections into an SVG `<g>` with **Group** or `Ctrl`/`Cmd` + `G`; use **Ungroup** or `Ctrl`/`Cmd` + `Shift` + `G` to remove a group while preserving transformed positions.
- Move and rotate selected elements using the Move/Rotate modes or keyboard shortcuts.
- Navigate and select parts in the layer/structure tree (`#parts`).
- Adjust rotation with the slider when applicable.
- Reorder elements in Z-order: raise/lower or bring to front/send to back using buttons and shortcuts.
- Resize or move the visible area using the `viewBox` frame handles and the `vbX`, `vbY`, `vbW`, and `vbH` numeric fields.
- Zoom with `Ctrl` + mouse wheel.
- Pan horizontally with `Shift` + mouse wheel.
- Toggle SVG SMIL and CSS animations with the **Animations** button. Its illuminated state indicates that animations are enabled; the dimmed state indicates that they are paused.

## Code mode

- A `<textarea>` code editor with a syntax-highlighted overlay for tags, attributes, strings, and CSS inside `<style>`.
- Live synchronization: after a short debounce, edits reload the SVG when Code is open alongside Visual or Builder. For documents over 250,000 characters or 5,000 lines, syntax highlighting and automatic preview are paused so editing remains responsive; use **Apply Code** to update the preview.
- `Ctrl+X` cuts the current line when there is no selection; otherwise, it performs the standard cut operation.
- `Tab` inserts spaces.
- `Ctrl+S` exports the SVG.
- `Ctrl+Shift+F` formats the SVG while preserving its behavior; it does not remove groups whose redundancy cannot be verified.

## Session

- **Continue where you left off** is enabled by default in Settings. It saves the current SVG, unsaved Code contents, filename, selection, view state, and editor mode locally and restores them on startup.
- Disabling session continuation removes the saved session.

## Builder mode

- **SVG Shapes**: buttons insert `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `path`, `text`, `image`, or `g` as new top-level SVG elements at the center of the `viewBox`, independently of the current selection.
- Tools can add reusable resources inside `defs`.
- A dedicated Path Cutter panel provides path editing tools.
- Builder includes the Visual mode's **Selected Part** controls for rotation and reset, plus synchronized **Move**, **Rotate**, and **Resize** tools. Drag a part in the preview to move or rotate it; in Resize mode, drag from the part to scale it horizontally and vertically. `M`, `R`, and `E` select Move, Rotate, and Resize.
- **Pixelize** rasterizes the visible composition at the configured grid cell size and replaces it with merged, grid-aligned rectangles. Its 0–100% color tolerance merges perceptually similar colors using CIELAB distance while keeping transparency levels separate. It preserves the `viewBox`, but flattens the original layers, shapes, and effects; use Undo to restore the previous SVG.
- **Simplify** traces crisp-edged groups of solid-color rectangles, including animated sprite frames, into compact color-boundary paths. Shared edges are removed and straight boundary segments are merged. It preserves frame groups, CSS classes, supported SMIL animation elements, pixel geometry, and opacity, reports the character reduction, and supports Undo.

## Clip paths

- Create and apply `clipPath` elements to selected elements.
- Available shapes: **Rect**, **Circle**, and **Ellipse**. The editor creates a `<clipPath>` inside `<defs>` with a generated ID (for example, `clip1`) and applies it with `clip-path="url(#...)"` to selected wrappers.
- Recommended workflow: select elements in **Visual** (including multi-selection and `Ctrl+A`), then open **Clippath** and choose a shape.

## History

- Undo/redo for SVG state, stored in a bounded in-memory history.
- Includes structural and attribute changes controlled by the editor.

## Export

- Generates SVG XML with an XML declaration and serializes the DOM, removing overlays and editor-only attributes where appropriate.
