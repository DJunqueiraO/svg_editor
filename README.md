# SVG Editor

A lightweight editor for opening SVG files, selecting and transforming parts, and saving the result as SVG.

## Run as a desktop app (Linux)

From the project directory, run:

```bash
chmod +x install.sh execute.sh
./install.sh
./execute.sh
```

The app uses **pywebview** to open in a native window. On Linux, pywebview requires a WebKitGTK backend. On Ubuntu/Debian-based distributions, install these packages if needed:

```bash
sudo apt install python3-gi python3-gi-cairo gir1.2-webkit2-4.1
```

On other distributions, install the equivalent GTK3/WebKit2GTK packages. `execute.sh` uses the project's `.venv/bin/python` when available. You can also run `.venv/bin/python run.py` directly.

## SVGs for AI-assisted 2D game development

SVGs can be useful assets in AI-assisted 2D game development because they are both renderable graphics and structured, readable text. Their XML describes paths, shapes, colors, transforms, and groups explicitly, so tools and AI models can inspect, calculate, generate, and modify individual parts instead of treating the artwork as an opaque bitmap. This makes SVGs practical for creating and iterating on sprites, poses, and other vector assets. An SVG is therefore not necessarily just a flattened image: it is code describing graphic elements, and can also include reusable structure and animation.

## Build desktop releases

Build each release on its target operating system. On Linux, install Python 3, PyGObject, GTK3, and WebKit2GTK 4.1 development/runtime packages. On Ubuntu/Debian:

```bash
sudo apt install python3 python3-venv python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-webkit2-4.1
./build_linux.sh
```

The Linux build creates one executable file at `build/SVGEditor`; run it directly to open the editor. It bundles the Python app and its resources, including the SVG icon used for the GTK window and application icon, but uses the system GTK3/WebKit2GTK libraries, which must be installed. Linux does not embed launcher icons into ELF executables; to show the icon in the desktop app menu, a `.desktop` launcher must be installed separately. On Windows, run `build_windows.sh` from Git Bash (with Python installed); it creates the single-file `build/windows-dist/SVGEditor.exe`. The Windows build requires the Microsoft Edge WebView2 Runtime on the target machine. The Windows script must run on Windows; PyInstaller does not cross-compile Windows executables from Linux.

## Alternative

Open `index.html` in a browser. Raster image vectorization requires the desktop app and its Python dependencies.

In the desktop app, loading or importing an SVG also resolves local SVG files referenced by `href` on a `<g>` for display. It also resolves `background-image: url(...)` in a `<style>` or `<styles>` rule targeting a group ID. The referenced SVG is shown as a visual overlay anchored at that group's `(0,0)`. If the referenced SVG has a matching outer group with the same transform as the target, that duplicate transform is omitted; other transforms are preserved. The linked SVG does not become editable group content. For example, `#head { background-image: url("./female/head.svg"); }`. The editor accepts the nonstandard `<styles>` spelling and normalizes it to SVG's native `<style>` element; code and saved SVGs preserve the original URL and declarations. The editor also refreshes these linked backgrounds in the visual preview when Code is edited or applied. Relative references must stay within the loaded SVG's directory, and the linked files must remain available for the artwork to render outside the editor.

## Usage

Use **Tools** to select multiple raster images or choose a folder and recursively convert its images to SVG without opening the editor. Folder conversions preserve the selected folder and subfolder hierarchy under `out/`. **Simplify** applies the Builder simplifier to compatible pixel-rectangle output, **Format** formats the SVG, and converted files are saved automatically in `out/`.

1. In **Settings**, choose an **Image conversion strategy**: **Vectorized** or **Pixelized**. The choice is remembered and applies to both **Load** and **Import**. Vectorized raster images are traced into editable shapes; Pixelized images become SVG rectangles aligned to the original pixel grid, preserving each pixel's color and transparency while merging adjacent same-color pixels to reduce SVG size. The pixel rectangles are grouped as one selectable part. Under **Scaling**, enable **Round numbers** to round transform values to one decimal place, or **Integer** to round editor positions and resized dimensions to whole units. Integer does not rewrite original SVG paths, styles, or artwork geometry. These options are mutually exclusive and persist across application restarts independently of **Continue where you left off**.

**Settings → Continue where you left off** is enabled by default. The editor automatically saves the current SVG, unsaved Code changes, filename, selection, view state, selected image conversion strategy, and scaling rounding option, then restores them on the next launch. The strategy and scaling preferences are also saved as application preferences when changed. Disable session continuation to remove the saved editing session without clearing those preferences.
2. Select a part from the layer tree or click it directly.
3. Use **Move** and drag the part to reposition it.
4. Use **Rotate** and drag around the part's center, or adjust the rotation slider.
5. In **Z-order**, use **Raise/Lower** to move one layer, or **Bring to front/Send to back** to move it to the top or bottom. To place a hand over a thigh, select the `lefthand` group in the tree (not an inner path) and choose **Bring to front**.
6. Click **Save**. The suggested filename defaults to the name of the file loaded with **Load** (raster images use the same name with an `.svg` extension). In the native dialog, choose a folder and filename. The app remembers the last folders used for loading, importing, and saving, even after it is restarted. If no file has been loaded, the default is `edited_artwork.svg`.

In **Builder → Pixelize**, set the grid cell size in SVG units and click **Pixelize SVG** to rasterize the visible composition into merged rectangles. **Merge similar colors** controls perceptual CIELAB color tolerance from 0 (exact colors) to 100 (strong merging); transparency remains separate. **Rectify** rasterizes on a fixed 1 SVG-unit grid and merges only adjacent cells with exactly matching colors. Both operations preserve the `viewBox` but flatten the original layers and effects; use `Ctrl+Z` to undo them. **Builder → Simplify** traces the boundaries of crisp-edged, solid-color rectangles into compact paths, merging shared edges rather than retaining a path segment for every rectangle. Animated frame groups, their CSS classes, and supported SMIL animation elements remain intact; the operation reports the character reduction and can be undone with `Ctrl+Z`.

Builder also provides **Selected Part** controls for rotation and reset. Choose **Move**, **Rotate**, or **Resize** in the sidebar and drag the selected part in the preview; Resize scales horizontally and vertically from the drag start point. When Code is visible alongside Builder, selecting an element in the preview scrolls to and selects its opening tag in the SVG source. `M`, `R`, and `E` select Move, Rotate, and Resize.

In **Builder → Pivoter**, select one part and click **Pivot** to place the rig's `connection="center"` pivot at the part's center. With two or more parts selected, the first two are connected and the pivot is automatically placed at the center of their shared bounding-box area, including a shared edge when they touch. A part may have multiple pivot connections at distinct positions; duplicate pivot positions and cycles are rejected before insertion. The editor also reports an error if the parts do not touch or overlap. In Visual and Builder, pivot markers can be selected and moved like other SVG elements. The editor prevents adding a second center pivot; pivot creation can be undone with `Ctrl+Z`.

The **Animations** button in the Visual panel toggles SVG SMIL and CSS animations. Its green light means animations are enabled; the dimmed state means they are paused. The setting also applies to SVGs loaded later.

## Animator

The **Animator** page builds a 2D skeletal rig from SVG circles with `class="pivot"` and `connection="childId+parentId"`. The connection defines the child-to-parent hierarchy; each joint has its own angle, and connected parts and descendants follow while preserving the joint. A part may have multiple joints at distinct positions; their rotations are applied in SVG order. Duplicate joint positions, missing or ambiguous IDs, and cyclic connections are reported in the Animator panel. To define the whole-character move handle, add one `class="pivot"` circle with `connection="center"`, for example `<circle cx="5.5" cy="4.5" r=".5" fill="black" class="pivot" connection="center"/>`. The Animator locates a common group for the connected parts; dragging this handle moves that complete group without changing its pose. The older `class="pivot-center"` group convention remains supported. Use **Read pivots**, select a joint in the hierarchy, then use **Rotate (R)** to rotate around the anchor or **Resize (E)** and drag to scale the connected part from that anchor. Descendant joints move with the resized part, keeping the rig connected.

Use **Add frame** to capture the current joint angles and sizes, select the frame tabs below the canvas to edit individual poses, and set playback FPS. Playback interpolates along the shortest angular distance and interpolates part sizes between frames. **Shift-click** to add parts to a multi-selection, then drag any selected part to move the whole selection between frames, with or without a rig loaded. Hold **Ctrl**/**Cmd** and click-drag to select and move an individual SVG element. **Save pose** exports the current SVG pose; **Save animated** exports all frames as one SVG with discrete SMIL opacity animation, embedding linked SVG backgrounds inside the animated parts so they follow their joints. **Save project** and **Load project** preserve the source SVG, frame poses and sizes, FPS, and current pose in an editable `.svgaproj` file.

Adding frames and saving or loading an animation project do not require **Read pivots** or any pivot markers. Without a rig, drag selectable groups directly on the Animator canvas to move them between frames; frames record those group positions and playback/export them. Animator frames are retained when switching between Animator and Builder. Use **Read pivots** when you want to edit joint angles or resize rig parts.

The dashed blue frame shows the document's `viewBox` (the SVG's visible bounds, such as `0 0 78 143`) with an overlaid label. Drag the corner and edge handles to resize it; drag the center handle to reposition it. Enter precise Min X, Min Y, Width, and Height values in the sidebar's **SVG Dimensions (viewBox)** fields. SVGs without a `viewBox` get one calculated from their content when loaded. These edits are undoable with `Ctrl+Z`/`Ctrl+Y`, appear in the Code panel, and are included when saved. The frame and handles are never exported.

The editor wraps each selectable vector element in an SVG transform group. The original drawing remains vector-based, and export preserves transforms and paint order in the SVG. Z-order changes apply among sibling elements in the same SVG group, preserving inherited styles, transforms, and clipping from ancestor groups.

## Keyboard shortcuts and navigation

- `Ctrl+C`: copy selected parts; `Ctrl+V`: duplicate/paste; `Ctrl+Z`: undo; `Ctrl+Y`: redo; `Ctrl+A`: select all elements; `Esc`: clear the selection.
- `Ctrl+G`: group selected sibling parts; `Ctrl+Shift+G`: ungroup while preserving position. In Visual/Builder, hold `Ctrl`/`Cmd` and click to toggle selection of only the SVG element directly under the pointer instead of its enclosing group; hold `Ctrl+Shift`/`Cmd+Shift` to toggle individual elements in a multi-selection. Clicking inside an already-selected group with either modifier deselects that group. In Animator, `Ctrl`/`Cmd`-click-drag selects and moves the individual SVG element under the pointer, even with a rig loaded. Drag on empty canvas to marquee-select (left-to-right contains; right-to-left intersects), `Shift` adds to the selection, and `Ctrl`/`Cmd` toggles marquee hits. In the structure tree, `Shift` selects the range between clicked parts.
- Pasting clones the selected part's top-level SVG child (including its parent groups and descendants), inserts the clone outside that original hierarchy at the root beside it, and selects the copied part.
- Mouse wheel: scroll vertically; `Shift` + wheel: scroll horizontally; `Ctrl` + wheel: zoom.
- The parts list is a hierarchical tree based on the SVG group structure, with expand/collapse controls.
- `run.py` forces the GTK backend (`webview.start(gui="gtk")`) and does not try to initialize Qt. Gio warnings about `.desktop` files without permissions are system-environment warnings and do not prevent the window from working if the process exits with code 0.

## Visual and Code side by side

The **Visual** and **Code** buttons at the top work as independent toggles. At least one panel must remain active:

- **Visual on / Code off:** the visual editor fills the window.
- **Visual off / Code on:** the code editor fills the window.
- **Visual on / Code on:** both panels appear side by side, each using half of the available width.

When both panels are open, valid code edits automatically update the visual preview after a short pause. For large SVGs (over 250,000 characters or 5,000 lines), syntax highlighting and automatic preview are paused to keep editing responsive; use **Apply Code** or `Ctrl+Enter` to update the canvas. Invalid SVG does not replace the current preview. Visual edits synchronize to Code when there are no pending code changes.

### Visual mode shortcuts

- `M`: enable Move mode; `R`: enable Rotate mode.
- In Builder, `E` enables Resize mode.
- `[` / `]`: lower / raise in Z-order; `Shift` + `[` / `]`: send to back / bring to front.
- Arrow keys: move the selection by 1 unit; `Shift` + arrow keys: move by 10 units.
- `Alt` + Left/Right: rotate by 1°; `Alt` + `Shift` + Left/Right: rotate by 5°.
- `Ctrl+C` / `Ctrl+V`: copy / paste selection.
- `Ctrl+Z` / `Ctrl+Y`: undo / redo.
- `Ctrl+A`: select all parts; `Esc`: clear the selection.
- `Delete` / `Backspace`: delete selected parts when the visual canvas has focus.
- `Ctrl+S`: save the SVG (opens a save dialog when the browser supports it).

Editing shortcuts are disabled when a text field or the Code editor has focus. Clicking the canvas transfers focus back to the visual editor, so delete keys act on the selection rather than the SVG source.

## Visual / Code synchronization and code editor shortcuts

- With Visual and Code open together, valid code edits automatically update the preview.
- Visual edits synchronize to Code while moving or rotating and after completed operations.
- The Code editor has its own edit history: `Ctrl+Z` undoes, and `Ctrl+Y` or `Ctrl+Shift+Z` redoes.
- `Ctrl+/` toggles XML comments (`<!-- ... -->`) on the selected lines or the current line.
- `Ctrl+A` selects all code; `Ctrl+S` saves the SVG; `Ctrl+Enter` applies the code explicitly.
- The preview updates after a short delay to avoid rebuilding the SVG on every keystroke.

## Language policy

English is the project's default language. Keep the user interface, buttons, messages, documentation, code comments, logs, and installer output in English for future changes. Add another language only as an explicitly requested localization; do not replace the English default.
