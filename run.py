#!/usr/bin/env python3
"""Abre o editor SVG em janela nativa com backend GTK."""
import base64
import binascii
import json
import logging
import os
from pathlib import Path
import sys

import webview

APP_DIR = Path(__file__).resolve().parent
DEFAULT_NAME = "personagem_editado.svg"


class EditorApi:
    """Ponte JavaScript -> Python para ações que precisam do sistema."""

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
            logging.warning("Não foi possível carregar as preferências de pastas: %s", exc)
            return

        if not isinstance(settings, dict):
            logging.warning("Preferências de pastas inválidas em %s.", self.settings_file)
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
            logging.warning("Não foi possível salvar as preferências de pastas: %s", exc)

    def _remember_directory(self, purpose, directory):
        self.last_directories[purpose] = Path(directory)
        self._save_settings()

    def ping(self):
        # Permite ao front-end confirmar que a ponte está viva.
        return {"ready": True}

    def vectorize_image(self, image_data="", filename="imagem.png"):
        """Converte uma imagem raster em SVG vetorial com VTracer."""
        if not image_data:
            return {"error": "Nenhum dado de imagem foi recebido."}

        extension = Path(filename).suffix.lower()
        if extension not in {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}:
            return {"error": "Formato não suportado. Use PNG, JPEG, WebP, BMP ou TIFF."}

        try:
            image_bytes = base64.b64decode(image_data, validate=True)
        except (binascii.Error, ValueError):
            return {"error": "Não foi possível ler os dados da imagem selecionada."}
        if not image_bytes:
            return {"error": "O arquivo de imagem está vazio."}
        if len(image_bytes) > 32 * 1024 * 1024:
            return {"error": "A imagem excede o limite de 32 MB."}

        try:
            import vtracer
        except ImportError:
            return {"error": "O conversor não está instalado. Reinstale as dependências do aplicativo."}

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
            return {"error": f"Falha ao vetorizar a imagem: {exc}"}

    def open_files(self, purpose="load"):
        """Abre um seletor nativo e retorna os arquivos escolhidos ao front-end."""
        if purpose not in {"load", "import"}:
            return {"error": "Tipo de abertura de arquivo inválido."}

        dialog_options = {
            "allow_multiple": purpose == "import",
            "file_types": (
                "SVG ou imagem (*.svg;*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.tif;*.tiff)",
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
            return {"error": f"Não foi possível ler o arquivo selecionado: {exc}"}
        return {"files": entries}

    def save_svg(self, content="", suggested_name=DEFAULT_NAME):
        """Grava o SVG no caminho escolhido no diálogo nativo de salvamento."""
        name = suggested_name or DEFAULT_NAME
        if not name.lower().endswith(".svg"):
            name += ".svg"
        if not content or not content.strip():
            return {"saved": False, "error": "Não há um SVG para salvar."}

        dialog_options = {
            "save_filename": name,
            "file_types": ("Imagem SVG (*.svg)",),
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
        "Editor Pivot SVG",
        (APP_DIR / "index.html").as_uri(),
        width=1280,
        height=800,
        min_size=(800, 520),
        background_color="#17191d",
        js_api=api,
    )
    # A instância de janela só existe depois de criar; a API precisa dela
    # para abrir os diálogos nativos do GTK.
    api.window = webview.windows[0]
    # Força GTK no Linux para não tentar inicializar Qt antes do backend correto.
    webview.start(gui="gtk", debug=False)
