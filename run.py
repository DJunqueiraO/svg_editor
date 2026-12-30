#!/usr/bin/env python3
"""Open the SVG editor in a native window using the GTK backend."""
import base64
import binascii
from io import BytesIO
import json
import logging
import os
from pathlib import Path
from pathlib import PurePosixPath, PureWindowsPath
import sys
from urllib.parse import unquote, urlsplit

import webview

APP_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
ICON_PATH = APP_DIR / "assets" / "svg-editor.svg"
DEFAULT_NAME = "edited_artwork.svg"
MAX_PIXELIZED_RECTANGLES = 1024 * 1024


class EditorApi:
    """JavaScript-to-Python bridge for system-level actions."""

    def __init__(self):
        self.window = None
        self.last_directories = {"load": None, "import": None, "save": None}
        self.continue_session = True
        self.image_conversion_strategy = "vectorized"
        self.round_transform_numbers = False
        self.round_transform_numbers_configured = False
        self.integer_numbers = False
        self.integer_numbers_configured = False
        self.svg_reference_sources = set()
        self.tool_image_files = set()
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
        if isinstance(settings.get("continue_session"), bool):
            self.continue_session = settings["continue_session"]
        strategy = settings.get("image_conversion_strategy")
        if isinstance(strategy, str) and strategy in {"vectorized", "pixelized"}:
            self.image_conversion_strategy = strategy
        if isinstance(settings.get("round_transform_numbers"), bool):
            self.round_transform_numbers = settings["round_transform_numbers"]
            self.round_transform_numbers_configured = True
        if isinstance(settings.get("integer_numbers"), bool):
            self.integer_numbers = settings["integer_numbers"]
            self.integer_numbers_configured = True

    def _save_settings(self):
        try:
            self.settings_file.parent.mkdir(parents=True, exist_ok=True)
            settings = {
                purpose: str(directory) if directory else None
                for purpose, directory in self.last_directories.items()
            }
            settings["continue_session"] = self.continue_session
            settings["image_conversion_strategy"] = self.image_conversion_strategy
            if self.round_transform_numbers_configured:
                settings["round_transform_numbers"] = self.round_transform_numbers
            if self.integer_numbers_configured:
                settings["integer_numbers"] = self.integer_numbers
            self.settings_file.write_text(
                json.dumps(settings, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            return True
        except OSError as exc:
            logging.warning("Could not save folder preferences: %s", exc)
            return False

    @property
    def session_file(self):
        return self.settings_file.with_name("session.json")

    def set_continue_session(self, enabled):
        """Enable or disable session restoration and persistence."""
        if not isinstance(enabled, bool):
            return {"error": "The session setting must be a boolean."}
        self.continue_session = enabled
        if not self._save_settings():
            return {"error": "Could not save the session setting."}
        if not enabled:
            try:
                self.session_file.unlink(missing_ok=True)
            except OSError as exc:
                return {"error": f"Could not remove the saved session: {exc}"}
        return {"enabled": self.continue_session}

    def get_image_conversion_strategy(self):
        """Return the persisted raster-to-SVG conversion strategy."""
        return {"strategy": self.image_conversion_strategy}

    def set_image_conversion_strategy(self, strategy):
        """Persist the selected raster-to-SVG conversion strategy."""
        if not isinstance(strategy, str) or strategy not in {"vectorized", "pixelized"}:
            return {"error": "Invalid image conversion strategy."}
        self.image_conversion_strategy = strategy
        if not self._save_settings():
            return {"error": "Could not save the image conversion strategy."}
        return {"strategy": self.image_conversion_strategy}

    def get_round_transform_numbers(self):
        """Return the persisted SVG transform rounding preference."""
        return {
            "enabled": self.round_transform_numbers,
            "configured": self.round_transform_numbers_configured,
        }

    def set_round_transform_numbers(self, enabled):
        """Persist the SVG transform rounding preference."""
        if not isinstance(enabled, bool):
            return {"error": "The round numbers setting must be a boolean."}
        self.round_transform_numbers = enabled
        self.round_transform_numbers_configured = True
        if not self._save_settings():
            return {"error": "Could not save the round numbers setting."}
        return self.get_round_transform_numbers()

    def get_integer_numbers(self):
        """Return the persisted integer rounding preference."""
        return {
            "enabled": self.integer_numbers,
            "configured": self.integer_numbers_configured,
        }

    def set_integer_numbers(self, enabled):
        """Persist the integer rounding preference."""
        if not isinstance(enabled, bool):
            return {"error": "The integer setting must be a boolean."}
        self.integer_numbers = enabled
        self.integer_numbers_configured = True
        if not self._save_settings():
            return {"error": "Could not save the integer setting."}
        return self.get_integer_numbers()

    def get_session_state(self):
        """Return the saved editing session when session continuation is enabled."""
        if not self.continue_session:
            return {"enabled": False, "session": None}
        try:
            session = json.loads(self.session_file.read_text(encoding="utf-8"))
        except FileNotFoundError:
            session = None
        except (OSError, json.JSONDecodeError) as exc:
            logging.warning("Could not read the saved editing session: %s", exc)
            return {"error": f"Could not read the saved editing session: {exc}"}
        if session is not None and not isinstance(session, dict):
            return {"error": "The saved editing session has an invalid format."}
        return {"enabled": True, "session": session}

    def save_session(self, session):
        """Atomically persist the current editor state."""
        if not self.continue_session:
            return {"saved": False, "disabled": True}
        if not isinstance(session, dict):
            return {"error": "The editing session has an invalid format."}
        try:
            content = json.dumps(session, ensure_ascii=False, separators=(",", ":"))
            if len(content.encode("utf-8")) > 128 * 1024 * 1024:
                return {"error": "The editing session exceeds the 128 MB limit."}
            self.session_file.parent.mkdir(parents=True, exist_ok=True)
            temporary_file = self.session_file.with_name(self.session_file.name + ".tmp")
            temporary_file.write_text(content, encoding="utf-8")
            os.replace(temporary_file, self.session_file)
        except (OSError, TypeError, ValueError) as exc:
            return {"error": f"Could not save the editing session: {exc}"}
        return {"saved": True}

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
                        if len(rectangles) >= MAX_PIXELIZED_RECTANGLES + 2:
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
                                return {"error": "The image exceeds the 1,048,576-pixel-block limit for pixelized SVG conversion."}
                        next_active = {}
                        for key, rectangle in row_runs.items():
                            if key in active_rectangles:
                                previous = active_rectangles[key]
                                rectangle = (*previous[:3], previous[3] + 1, previous[4])
                            next_active[key] = rectangle
                        active_rectangles = next_active

                    for rectangle in active_rectangles.values():
                        if not append_rectangle(rectangle):
                            return {"error": "The image exceeds the 1,048,576-pixel-block limit for pixelized SVG conversion."}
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
        if purpose not in {"load", "import", "tools"}:
            return {"error": "Invalid file-picker purpose."}

        directory_purpose = "import" if purpose == "tools" else purpose
        dialog_options = {
            "allow_multiple": purpose != "load",
            "file_types": (
                "Raster images (*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.tif;*.tiff)",
            ) if purpose == "tools" else (
                "SVG or image (*.svg;*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.tif;*.tiff)",
            ),
        }
        directory = self.last_directories[directory_purpose]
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
        self._remember_directory(directory_purpose, selected[0].parent)
        self.svg_reference_sources.update(
            path.resolve() for path in selected if path.suffix.lower() == ".svg"
        )
        try:
            entries = [
                {
                    "name": path.name,
                    "path": str(path.resolve()),
                    "data": base64.b64encode(path.read_bytes()).decode("ascii"),
                }
                for path in selected
            ]
        except OSError as exc:
            return {"error": f"Could not read the selected file: {exc}"}
        return {"files": entries}

    def open_tools_folder(self):
        """Select a folder and list raster images beneath it without loading them all at once."""
        directory = self.last_directories["import"]
        dialog_options = {}
        if directory and directory.is_dir():
            dialog_options["directory"] = str(directory)
        folders = self.window.create_file_dialog(webview.FileDialog.FOLDER, **dialog_options)
        if not folders:
            return {"cancelled": True}

        chosen = folders[0] if isinstance(folders, (list, tuple)) else folders
        try:
            root = Path(chosen).resolve(strict=True)
        except (OSError, RuntimeError) as exc:
            return {"error": f"Could not open the selected folder: {exc}"}
        if not root.is_dir():
            return {"error": "The selected path is not a folder."}
        self._remember_directory("import", root)

        image_extensions = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}
        entries = []
        failures = []

        def walk_error(error):
            failures.append(f"Could not inspect {error.filename}: {error.strerror}")

        for current, directories, filenames in os.walk(root, followlinks=False, onerror=walk_error):
            directories[:] = sorted(
                name for name in directories
                if not (Path(current) / name).is_symlink()
            )
            for filename in filenames:
                path = Path(current) / filename
                if path.suffix.lower() not in image_extensions or path.is_symlink():
                    continue
                try:
                    resolved = path.resolve(strict=True)
                    relative_path = resolved.relative_to(root).as_posix()
                    if not resolved.is_file():
                        continue
                except (OSError, ValueError) as exc:
                    failures.append(f"Could not inspect {path}: {exc}")
                    continue
                self.tool_image_files.add(resolved)
                entries.append({
                    "name": resolved.name,
                    "relative_path": relative_path,
                    "source_path": str(resolved),
                })
        entries.sort(key=lambda entry: entry["relative_path"].casefold())
        return {
            "files": entries,
            "folder_name": root.name,
            "errors": failures,
        }

    def read_tool_image(self, source_path):
        """Read a raster image only if it was found beneath a folder selected in Tools."""
        if not isinstance(source_path, str):
            return {"error": "Invalid selected image path."}
        try:
            path = Path(source_path).resolve(strict=True)
            if path not in self.tool_image_files or not path.is_file():
                return {"error": "The image was not selected from a Tools folder."}
            if path.stat().st_size > 32 * 1024 * 1024:
                return {"error": "The image exceeds the 32 MB limit."}
            data = base64.b64encode(path.read_bytes()).decode("ascii")
        except OSError as exc:
            return {"error": f"Could not read the selected image: {exc}"}
        return {"data": data}

    def save_svg_to_output(self, content="", suggested_name=DEFAULT_NAME, relative_path=""):
        """Save an SVG into the application's out directory without overwriting files."""
        if not isinstance(content, str) or not content.strip():
            return {"saved": False, "error": "There is no SVG to save."}
        if len(content.encode("utf-8")) > 64 * 1024 * 1024:
            return {"saved": False, "error": "The SVG exceeds the 64 MB output limit."}
        if not isinstance(suggested_name, str) or not isinstance(relative_path, str):
            return {"saved": False, "error": "Invalid output filename."}

        requested_path = relative_path.strip() or suggested_name
        normalized_path = requested_path.replace("\\", "/")
        safe_path = PurePosixPath(normalized_path)
        if (
            not normalized_path.strip()
            or safe_path.is_absolute()
            or PureWindowsPath(normalized_path).drive
            or not safe_path.parts
            or any(part in {"", ".", ".."} for part in safe_path.parts)
        ):
            return {"saved": False, "error": "Invalid output filename."}
        output_relative_path = safe_path.with_suffix(".svg")
        stem = output_relative_path.stem or "converted_image"
        output_directory = (
            Path(sys.executable).resolve().parent / "out"
            if getattr(sys, "frozen", False)
            else APP_DIR / "out"
        )
        try:
            output_root = output_directory.resolve()
            output_root.mkdir(parents=True, exist_ok=True)
            target_directory = output_root
            for part in output_relative_path.parts[:-1]:
                target_directory = target_directory / part
                target_directory.mkdir(exist_ok=True)
                target_directory = target_directory.resolve()
                target_directory.relative_to(output_root)
            suffix = 1
            while True:
                candidate_name = (
                    output_relative_path.name
                    if suffix == 1
                    else f"{stem}-{suffix}.svg"
                )
                path = target_directory / candidate_name
                try:
                    with path.open("x", encoding="utf-8") as output:
                        output.write(content)
                    return {"saved": True, "path": str(path)}
                except FileExistsError:
                    suffix += 1
        except OSError as exc:
            return {"saved": False, "error": f"Could not save SVG to {output_directory}: {exc}"}

    def read_svg_reference(self, source_path, href):
        """Read a local SVG referenced by an opened SVG, confined to its directory."""
        if not isinstance(source_path, str) or not isinstance(href, str):
            return {"error": "Invalid SVG reference."}
        try:
            reference = urlsplit(href)
        except ValueError as exc:
            return {"error": f"Invalid SVG reference: {exc}"}
        if reference.scheme or reference.netloc or reference.query or reference.fragment:
            return {"error": "Only local SVG file references are supported."}
        relative_path = Path(unquote(reference.path))
        if relative_path.is_absolute() or not relative_path.name:
            return {"error": "The SVG reference must be a relative file path."}
        try:
            base_file = Path(source_path).resolve(strict=True)
            if base_file not in self.svg_reference_sources:
                return {"error": "The SVG reference source was not opened by the file picker."}
            base_directory = base_file.parent
            target = (base_directory / relative_path).resolve(strict=True)
            target.relative_to(base_directory)
            if target.suffix.lower() != ".svg" or not target.is_file():
                return {"error": "The referenced file is not an SVG."}
            if target.stat().st_size > 10 * 1024 * 1024:
                return {"error": "The referenced SVG exceeds the 10 MB limit."}
            content = target.read_text(encoding="utf-8-sig")
        except (OSError, ValueError) as exc:
            return {"error": f"Could not read SVG reference {href!r}: {exc}"}
        self.svg_reference_sources.add(target)
        return {"content": content, "path": str(target)}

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

    def save_animation_project(self, content="", suggested_name="animation.svgaproj"):
        """Save editable Animator poses and their source SVG."""
        name = suggested_name or "animation.svgaproj"
        if not name.lower().endswith(".svgaproj"):
            name += ".svgaproj"
        if not content or not content.strip():
            return {"saved": False, "error": "There is no animation project to save."}
        if len(content.encode("utf-8")) > 128 * 1024 * 1024:
            return {"saved": False, "error": "The animation project exceeds the 128 MB limit."}
        dialog_options = {
            "save_filename": name,
            "file_types": ("SVG Animator project (*.svgaproj)",),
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
