# Arquitetura e arquivos

## Arquivos principais

| Arquivo | Papel |
|--------|--------|
| `index.html` | Estrutura da UI: abas (Visual/Code/Builder), painéis, botões, containers `#canvas`, `#bldCanvas`, editor de código. |
| `style.css` | Estilos da interface, layouts split, temas escuros, estilos do Builder e borracha ativa. |
| `app.js` | Lógica principal: carregamento SVG, wrappers de edição, transformações, histórico, Code sync/highlight, Builder (inserção, defs, borracha), export. |
| `README.md` (raiz) | Notas gerais do projeto (se presente). |
| `doc/*.md` | Documentação detalhada (esta pasta). |

## Conceitos no código (resumo)

- **`svg`**: referência ao elemento `<svg>` atualmente carregado (movido entre `#canvas` e `#bldCanvas` conforme o modo).
- **Wrappers**: elementos `<g data-editor-wrapper="...">` criados em torno de nós desenháveis para aplicar translação/rotação de forma controlada (`data-tx`, `data-ty`, `data-angle`).
- **`drawable`**: seletor lógico de tags tratadas como editáveis (path, rect, circle, ellipse, line, polyline, polygon, text, use, image, g em contextos filtrados).
- **`viewBox`**: garantido/ajustado via `viewBoxEnsure`; overlay visual desenhado dinamicamente (removido antes de serializar/exportar).
- **Histórico**: `history` / `historyIndex`, snapshots via `historySnapshot()` / `restoreHistory()`.
- **Code**: `syncCodeFromVisual()` usa `serializeSvg()`; edição no textarea pode acionar `loadSvg()` após debounce quando em split com Visual/Builder.

## Clippath

- Aba/painel “Clippath”: botões criam um `<clipPath>` em `<defs>` (id `clip*`) contendo `rect`/`circle`/`ellipse` e definem `clip-path` nos wrappers selecionados (`topSelectedWrappers`).

## Exportação

- `serializeSvg()` clona o SVG, remove overlays e atributos auxiliares de edição, desmonta wrappers quando seguro, remove estilos/marks de seleção e retorna string com declaração XML.

## Limitações conhecidas

- `clipPath` aplicado via editor usa formas geradas automaticamente (posicionadas no centro do `viewBox`); ajustes finos podem exigir edição no Code.
- SVGs muito complexos ou com estruturas incomuns podem exigir ajustes manuais no Code.
