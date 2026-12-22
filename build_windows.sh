#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
BUILD_DIR="$PROJECT_DIR/build"
PYTHON="${PYTHON:-python}"
VENV_DIR="$BUILD_DIR/.venv-windows"
APP_NAME="SVGEditor"
DIST_DIR="$BUILD_DIR/windows-dist"
WORK_DIR="$BUILD_DIR/windows-work"
OUTPUT="$DIST_DIR/$APP_NAME.exe"

if [[ "$(uname -s)" != MINGW* && "$(uname -s)" != MSYS* && "$(uname -s)" != CYGWIN* ]]; then
  echo "This script must run on Windows using Git Bash, MSYS2, or Cygwin." >&2
  echo "PyInstaller cannot cross-compile a Windows executable from Linux." >&2
  exit 1
fi

mkdir -p "$BUILD_DIR"
"$PYTHON" -m venv "$VENV_DIR"
PYTHON="$VENV_DIR/Scripts/python.exe"
"$PYTHON" -m pip install --upgrade pip
"$PYTHON" -m pip install -r "$PROJECT_DIR/requirements.txt" pyinstaller

rm -rf "$DIST_DIR" "$WORK_DIR"
"$PYTHON" -m PyInstaller \
  --noconfirm \
  --clean \
  --onefile \
  --windowed \
  --name "$APP_NAME" \
  --distpath "$DIST_DIR" \
  --workpath "$WORK_DIR" \
  --specpath "$BUILD_DIR" \
  --add-data "$PROJECT_DIR/index.html;." \
  --add-data "$PROJECT_DIR/app.js;." \
  --add-data "$PROJECT_DIR/style.css;." \
  --add-data "$PROJECT_DIR/assets;assets" \
  --collect-all webview \
  --collect-all vtracer \
  "$PROJECT_DIR/run.py"

if [[ ! -f "$OUTPUT" ]]; then
  echo "PyInstaller completed without creating the expected executable: $OUTPUT" >&2
  exit 1
fi
printf 'Windows executable created: %s\n' "$OUTPUT"
