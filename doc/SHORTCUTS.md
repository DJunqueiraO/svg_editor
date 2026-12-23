# Keyboard shortcuts

> Some shortcuts depend on focus (window/canvas/code editor) and the active mode.

## General

| Shortcut | Action |
|----------|--------|
| `Ctrl+S` / `Cmd+S` | Export/save SVG (when handled by the global shortcut handler) |

## Visual / Builder mode (canvas or editing area focused, outside text fields)

| Shortcut | Action |
|----------|--------|
| `M` | Move mode |
| `R` | Rotate mode |
| Arrow keys | Move the selection (modifiers may change the step or rotate, depending on implementation) |
| `Ctrl/Cmd+Z` | Undo |
| `Ctrl/Cmd+Shift+Z` | Redo |
| `Ctrl/Cmd+Y` | Redo |
| `Ctrl/Cmd+C` | Copy selection |
| `Ctrl/Cmd+V` | Paste |
| `Ctrl/Cmd+A` | Select all (where implemented) |
| `Delete` / `Backspace` | Remove the selected parts when the canvas or editing area has focus |
| `[` / `]` | Adjust Z-order; `Shift` may send to back or bring to front |
| `Esc` | Clear selection |

## Code editor

| Shortcut | Action |
|----------|--------|
| `Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z` | Undo/redo in the code editor history |
| `Ctrl+S` | Export |
| `Ctrl+Shift+F` | Format SVG code |
| `Ctrl+/` | Toggle XML comment on the selected lines or current line |
| `Ctrl+F` | Open find and replace; `Enter` / `Shift+Enter` navigates results; use **Replace** or **Replace All** to change text |
| `Ctrl+A` | Select all |
| `Tab` | Insert spaces |
| `Ctrl+X` | Cut the current line if there is no selection; otherwise, perform a standard cut |
| `Delete` / `Backspace` | Edit the SVG source text while the Code editor has focus |

Clicking the canvas transfers keyboard focus to it, so subsequent editing shortcuts act on the visual selection rather than the Code text.
