# SVG Editor Documentation

A web-based SVG editor (HTML/CSS/JavaScript) with three editing modes: **Visual**, **Code**, and **Builder**. It can load, edit, save, and export `.svg` files.

## Contents

- [Overview](USAGE.md)
- [Features](FEATURES.md)
- [Architecture and files](ARCHITECTURE.md)
- [Keyboard shortcuts](SHORTCUTS.md)

## Quick start

1. Open `index.html` in a modern browser, or launch the desktop app with `run.py`.
2. Click **Load** to open an `.svg` file.
3. Edit in **Visual** (drag/rotate and use the layer tree), **Builder** (insert shapes and resources into `defs`), or **Code** (edit SVG/XML directly).

## Requirements

- A browser with SVG, DOMParser, and File API support.
- Some environments can use the optional `pywebview` integration for a native **Save As** dialog; otherwise, the browser downloads the file.

## Language

English is the default language for the project. Keep the interface and documentation in English unless another language is explicitly requested as a localization.
