# Editor SVG — Documentação

Editor SVG web (HTML/CSS/JS) com três modos de edição: **Visual**, **Code** e **Builder**. Permite carregar, editar, salvar e exportar arquivos `.svg`.

## Sumário

- [Visão geral](USAGE.md)
- [Funcionalidades](FEATURES.md)
- [Arquitetura e arquivos](ARCHITECTURE.md)
- [Atalhos de teclado](SHORTCUTS.md)

## Início rápido

1. Abra `index.html` em um navegador moderno (ou use `launcher.py` / `run.py` do projeto, se disponível).
2. Use **Carregar SVG** para abrir um arquivo `.svg`.
3. Edite em **Visual** (arrastar/girar, árvore de camadas), **Builder** (inserir formas e recursos em `defs`) ou **Code** (edição direta do XML/SVG).

## Requisitos

- Navegador com suporte a SVG, DOMParser, File API.
- Para “Salvar como” nativo em alguns ambientes, pode haver integração via `pywebview` (opcional); caso contrário, usa download do navegador.
