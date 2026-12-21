#!/usr/bin/env python3
"""Open the SVG editor in a native window using the GTK backend."""
import base64
import binascii
from io import BytesIO
import json
import logging
import os
from pathlib import Path
import sys

import webview

APP_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
ICON_PATH = APP_DIR / "assets" / "svg-editor.svg"
DEFAULT_NAME = "edited_artwork.svg"


class EditorApi:
    """JavaScript-to-Python bridge for system-level actions."""

    def __init__(self):
        self.window = None
        self.last_directories = {"load": None, "import": None, "save": None}
        self.settings_file = self._settings_file()
        self._load_settings()

    @staticmethod
    def _settings_file():
        if sys.platform == "win32":
            base = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming"))
        elif sys.platform == "darwin":
            base = Path.home() / "Library" / "Application Support"
        else:
            base = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))
        return base / "svg_editor" / "settings.json"

    def _load_settings(self):
        try:
            settings = json.loads(self.settings_file.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return
        except (OSError, json.JSONDecodeError) as exc:
            logging.warning("Could not load folder preferences: %s", exc)
            return

        if not isinstance(settings, dict):
            logging.warning("Invalid folder preferences in %s.", self.settings_file)
            return
        for purpose in self.last_directories:
            directory = settings.get(purpose)
            if isinstance(directory, str) and Path(directory).expanduser().is_dir():
                self.last_directories[purpose] = Path(directory).expanduser()

    def _save_settings(self):
        try:
            self.settings_file.parent.mkdir(parents=True, exist_ok=True)
            settings = {
                purpose: str(directory) if directory else None
                for purpose, directory in self.last_directories.items()
            }
            self.settings_file.write_text(
                json.dumps(settings, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        except OSError as exc:
            logging.warning("Could not save folder preferences: %s", exc)

    def _remember_directory(self, purpose, directory):
        self.last_directories[purpose] = Path(directory)
        self._save_settings()

    def ping(self):
        # Allows the frontend to confirm that the bridge is available.
        return {"ready": True}

    def vectorize_image(self, image_data="", filename="image.png", mode="vectorized"):
        """Convert a raster image to SVG using vector tracing or pixel rectangles."""
        if not image_data:
            return {"error": "No image data was received."}

        if mode not in {"vectorized", "pixelized"}:
            return {"error": "Invalid image conversion mode."}

        extension = Path(filename).suffix.lower()
        if extension not in {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}:
            return {"error": "Unsupported format. Use PNG, JPEG, WebP, BMP, or TIFF."}

        try:
            image_bytes = base64.b64decode(image_data, validate=True)
        except (binascii.Error, ValueError):
            return {"error": "Could not read the selected image data."}
        if not image_bytes:
            return {"error": "The image file is empty."}
        if len(image_bytes) > 32 * 1024 * 1024:
            return {"error": "The image exceeds the 32 MB limit."}

        if mode == "pixelized":
            try:
                from PIL import Image
            except ImportError:
                return {"error": "Pixelized image conversion requires Pillow. Reinstall the app dependencies."}

            try:
                with Image.open(BytesIO(image_bytes)) as image:
                    width, height = image.size
                    if width * height > 4_000_000:
                        return {"error": "The image exceeds the 4 million pixel limit for pixelized SVG conversion."}
                    rgba_image = image.convert("RGBA")
                    pixels = rgba_image.load()
                    rectangles = [
                        '<svg xmlns="http://www.w3.org/2000/svg" '
                        f'width="{width}" height="{height}" '
                        f'viewBox="0 0 {width} {height}" shape-rendering="crispEdges">',
                        '<g data-pixelized-image="">',
                    ]
                    active_rectangles = {}

                    def append_rectangle(rectangle):
                        if len(rectangles) >= 100_002:
                            return False
                        x, y, rect_width, rect_height, color = rectangle
                        red, green, blue, alpha = color
                        attributes = (
                            f'x="{x}" y="{y}" width="{rect_width}" height="{rect_height}" '
                            f'fill="#{red:02X}{green:02X}{blue:02X}"'
                        )
                        if alpha < 255:
                            attributes += f' fill-opacity="{alpha / 255:.10g}"'
                        rectangles.append(f"<rect {attributes}/>")
                        return True

                    for y in range(height):
                        row_runs = {}
                        x = 0
                        while x < width:
                            color = pixels[x, y]
                            end = x + 1
                            while end < width and pixels[end, y] == color:
                                end += 1
                            if color[3]:
                                key = (x, end - x, color)
                                row_runs[key] = (x, y, end - x, 1, color)
                            x = end

                        for key, rectangle in active_rectangles.items():
                            if key not in row_runs and not append_rectangle(rectangle):
                                return {"error": "The image contains too many separate pixel blocks for an editable SVG."}
                        next_active = {}
                        for key, rectangle in row_runs.items():
                            if key in active_rectangles:
                                previous = active_rectangles[key]
                                rectangle = (*previous[:3], previous[3] + 1, previous[4])
                            next_active[key] = rectangle
                        active_rectangles = next_active

                    for rectangle in active_rectangles.values():
                        if not append_rectangle(rectangle):
                            return {"error": "The image contains too many separate pixel blocks for an editable SVG."}
                    rectangles.extend(("</g>", "</svg>"))
                    return {"svg": "".join(rectangles)}
            except (OSError, ValueError, RuntimeError, Image.DecompressionBombError) as exc:
                return {"error": f"Failed to create pixelized SVG: {exc}"}

        try:
            import vtracer
        except ImportError:
            return {"error": "The converter is not installed. Reinstall the app dependencies."}

        try:
            config = vtracer.Config(
                hierarchical="stacked",
                mode="spline",
                filter_speckle=4,
                color_precision=6,
                layer_difference=16,
                corner_threshold=60,
                length_threshold=4.0,
                max_iterations=10,
                splice_threshold=45,
                path_precision=3,
            )
            svg = vtracer.convert_bytes(image_bytes, config=config, format=extension.lstrip("."))
            return {"svg": svg}
        except (OSError, TypeError, ValueError, RuntimeError) as exc:
            return {"error": f"Failed to vectorize the image: {exc}"}

    def open_files(self, purpose="load"):
        """Open a native file picker and return the selected files to the frontend."""
        if purpose not in {"load", "import"}:
            return {"error": "Invalid file-picker purpose."}

        dialog_options = {
            "allow_multiple": purpose == "import",
            "file_types": (
                "SVG or image (*.svg;*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.tif;*.tiff)",
            ),
        }
        directory = self.last_directories[purpose]
        if directory and directory.is_dir():
            dialog_options["directory"] = str(directory)
        files = self.window.create_file_dialog(webview.FileDialog.OPEN, **dialog_options)
        if not files:
            return {"cancelled": True}

        paths = [files] if isinstance(files, (str, Path)) else list(files)
        if purpose == "load":
            paths = paths[:1]
        if not paths:
            return {"cancelled": True}

        selected = [Path(path) for path in paths]
        self._remember_directory(purpose, selected[0].parent)
        try:
            entries = [
                {
                    "name": path.name,
                    "data": base64.b64encode(path.read_bytes()).decode("ascii"),
                }
                for path in selected
            ]
        except OSError as exc:
            return {"error": f"Could not read the selected file: {exc}"}
        return {"files": entries}

    def save_svg(self, content="", suggested_name=DEFAULT_NAME):
        """Save the SVG to the path selected in the native save dialog."""
        name = suggested_name or DEFAULT_NAME
        if not name.lower().endswith(".svg"):
            name += ".svg"
        if not content or not content.strip():
            return {"saved": False, "error": "There is no SVG to save."}

        dialog_options = {
            "save_filename": name,
            "file_types": ("SVG image (*.svg)",),
        }
        directory = self.last_directories["save"]
        if directory and directory.is_dir():
            dialog_options["directory"] = str(directory)
        files = self.window.create_file_dialog(webview.FileDialog.SAVE, **dialog_options)
        if not files:
            return {"saved": False, "cancelled": True}

        chosen = files[0] if isinstance(files, (list, tuple)) else files
        path = Path(chosen)
        self._remember_directory("save", path.parent)
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
        except OSError as exc:
            return {"saved": False, "error": str(exc)}
        return {"saved": True, "path": str(path)}


if __name__ == "__main__":
    api = EditorApi()
    webview.create_window(
        "SVG Editor",
        (APP_DIR / "index.html").as_uri(),
        width=1280,
        height=800,
        min_size=(800, 520),
        background_color="#17191d",
        js_api=api,
    )
    # The window instance is available only after creation; the API needs it
    # to open native GTK dialogs.
    api.window = webview.windows[0]
    # Force GTK on Linux to avoid initializing Qt before the correct backend.
    webview.start(gui="gtk", debug=False, icon=str(ICON_PATH))
