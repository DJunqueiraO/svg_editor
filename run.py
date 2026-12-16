#!/usr/bin/env python3
"""Abre o editor SVG em janela nativa com backend GTK."""
from pathlib import Path

import webview

APP_DIR = Path(__file__).resolve().parent
DEFAULT_NAME = "personagem_editado.svg"


class EditorApi:
    """Ponte JavaScript -> Python para ações que precisam do sistema."""

    def __init__(self):
        self.window = None
        self.last_saved_directory = None

    def ping(self):
        # Permite ao front-end confirmar que a ponte está viva.
        return {"ready": True}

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
        if self.last_saved_directory:
            dialog_options["directory"] = str(self.last_saved_directory)
        files = self.window.create_file_dialog(webview.FileDialog.SAVE, **dialog_options)
        if not files:
            return {"saved": False, "cancelled": True}

        chosen = files[0] if isinstance(files, (list, tuple)) else files
        path = Path(chosen)
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
        except OSError as exc:
            return {"saved": False, "error": str(exc)}
        self.last_saved_directory = path.parent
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
