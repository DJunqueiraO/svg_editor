#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
BUILD_DIR="$PROJECT_DIR/build"
PYTHON="${PYTHON:-python3}"
APP_NAME="SVGEditor"
OUTPUT="$BUILD_DIR/$APP_NAME"

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "This script must run on Linux." >&2
  exit 1
fi

mkdir -p "$BUILD_DIR"
BUILD_TMP="$(mktemp -d "${TMPDIR:-/tmp}/svg-editor-build.XXXXXX")"
trap 'rm -rf "$BUILD_TMP"' EXIT
VENV_DIR="$BUILD_TMP/venv"
WORK_DIR="$BUILD_TMP/work"
"$PYTHON" -m venv --system-site-packages "$VENV_DIR"
PYTHON="$VENV_DIR/bin/python"
"$PYTHON" -m pip install --upgrade pip
"$PYTHON" -m pip install -r "$PROJECT_DIR/requirements.txt" pyinstaller

if ! "$PYTHON" -c 'import gi; gi.require_version("Gtk", "3.0"); gi.require_version("WebKit2", "4.1"); from gi.repository import Gtk, WebKit2' 2>/dev/null; then
  echo "GTK3 and WebKit2GTK 4.1 Python bindings are required to build the Linux app." >&2
  echo "On Ubuntu/Debian, install python3-gi, python3-gi-cairo, gir1.2-gtk-3.0, and gir1.2-webkit2-4.1." >&2
  exit 1
fi

rm -f "$OUTPUT"
"$PYTHON" -m PyInstaller \
  --noconfirm \
  --clean \
  --onefile \
  --name "$APP_NAME" \
  --distpath "$BUILD_DIR" \
  --workpath "$WORK_DIR" \
  --specpath "$BUILD_TMP" \
  --add-data "$PROJECT_DIR/index.html:." \
  --add-data "$PROJECT_DIR/app.js:." \
  --add-data "$PROJECT_DIR/style.css:." \
  --add-data "$PROJECT_DIR/assets:assets" \
  --collect-all webview \
  --collect-all vtracer \
  --hidden-import gi.repository.Gtk \
  --hidden-import gi.repository.WebKit2 \
  "$PROJECT_DIR/run.py"

chmod +x "$OUTPUT"
printf 'Linux executable created: %s\n' "$OUTPUT"
