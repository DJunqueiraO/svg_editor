# Funcionalidades

## Modo Visual

- Selecionar elementos clicando neles (com `Ctrl/Cmd` para multisseleção conforme implementação).
- **Mover** e **girar** elementos selecionados (modos Mover/Girar ou atalhos).
- Árvore de camadas/estrutura (`#parts`) para navegar e selecionar.
- Ajuste de rotação por controle numérico/slider quando aplicável.
- Reordenação (Z-order): subir/descer, trazer para frente/trás (botões e atalhos).
- Moldura do `viewBox`: arrastar alças para redimensionar/mover a área visível; campos numéricos em `vbX`, `vbY`, `vbW`, `vbH`.
- Zoom: `Ctrl` + roda do mouse.
- Pan horizontal: `Shift` + roda (ou rolagem conforme implementação).

## Modo Code

- Editor de texto (`<textarea>`) com destaque visual (camada sobreposta) para tags, atributos, strings e CSS em `<style>`.
- Sincronização em tempo real: ao editar, após breve debounce o SVG é reprocessado se Visual ou Builder/Clippath estiverem ativos junto com Code.
- `Ctrl+X`: se não houver seleção, recorta a linha atual; caso contrário, corte normal.
- `Tab` insere espaços.
- `Ctrl+S` exporta.

## Modo Builder

- **Formas SVG**: botões para inserir `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `path`, `text`, `image`, `g` no centro do `viewBox`. Quando há seleção, a inserção pode ocorrer no contexto do grupo selecionado (conforme lógica do editor).

## Modo Clippath

- Seção dedicada para criar/aplicar `clipPath` a elementos selecionados.
- Formas disponíveis (vermelhas): **Rect**, **Circle**, **Ellipse**. Ao clicar, é criado um `<clipPath>` em `<defs>` com id gerado (ex.: `clip1`) contendo a forma como “janela”/recorte, e aplicado via `clip-path="url(#...)"` aos **wrappers** dos elementos selecionados.
- Fluxo recomendado: selecione elementos no **Visual** (incluindo multisseleção e `Ctrl+A`), depois abra **Clippath** e escolha a forma.

## Histórico

- Undo/Redo do estado do SVG (histórico em memória, com limite).
- Inclui mudanças estruturais/atributos controlados pelo editor (conforme `historySnapshot`).

## Exportação

- Gera XML SVG com declaração XML e serializa o DOM, removendo overlays/atributos auxiliares de edição quando apropriado.
