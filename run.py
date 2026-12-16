#!/usr/bin/env python3
"""Abre o editor SVG em janela nativa com backend GTK."""
import base64
import binascii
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
