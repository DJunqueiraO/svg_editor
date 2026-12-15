# Solução de problemas

## `QT cannot be loaded` / `QtBindingsNotFoundError`

O launcher agora seleciona GTK explicitamente (`webview.start(gui="gtk")`), portanto não deve tentar inicializar Qt. Não é necessário instalar PyQt ou PySide.

## `gi` ou GTK não encontrado

Instale `python-gobject`, `gtk3` e WebKitGTK pelo gerenciador de pacotes. Recrie o ambiente virtual com `--system-site-packages`, pois o módulo `gi` fornecido pela distribuição normalmente não é instalado pelo pip dentro do venv.

```bash
sudo pacman -S --needed python-gobject gtk3 webkit2gtk-4.1
rm -rf .venv
python -m venv --system-site-packages .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python launcher.py
```

## Avisos de arquivos `.desktop` com permissão negada

Mensagens do GTK ao enumerar arquivos de `/usr/share/applications` não são, por si só, falhas do editor. O importante é verificar se a janela abre e se o WebKit renderiza `index.html`.

## Biblioteca vazia

A biblioteca é carregada pelo Python a partir de `assets/**/*.svg`. Execute `launcher.py` na pasta do projeto; não mova `launcher.py` para fora da pasta `svg_editor`.

## SVG não abre

Confirme que o arquivo é XML SVG válido. O editor preserva elementos SVG não reconhecidos, mas recursos externos referenciados por URL podem depender de acesso ao arquivo/rede e de permissões do WebKit.
