# Como usar

## Carregar e importar

- **Carregar** substitui o documento atual pelo SVG ou imagem selecionada.
- **Importar** permite selecionar vários arquivos e adiciona o conteúdo de cada um dentro de um grupo `<g id="nome_do_arquivo">`, sem substituir o elemento raiz nem o `viewBox` atual. Imagens rasterizadas também são vetorizadas e agrupadas dessa forma.
- No aplicativo desktop, os seletores nativos lembram separadamente as últimas pastas de carregamento, importação e salvamento, mesmo depois de fechar e reabrir o programa.
- O botão **Animações**, no painel Visual, alterna a pausa das animações SVG: aceso indica que estão ativadas; apagado indica que estão pausadas. O estado vale também para SVGs carregados ou atualizados depois.
- Se o Code estiver vazio ao iniciar, um template SVG básico é criado automaticamente.

## Modos (abas)

- **Visual**: edição direta na área de desenho (seleção, mover, girar, zoom/pan no canvas, moldura do `viewBox`).
- **Code**: editor de texto com realce básico de sintaxe SVG/CSS embutido. A edição é sincronizada em tempo real com Visual/Builder quando ambos estão ativos (com pequeno atraso/debounce).
- **Builder**: painel à esquerda com ferramentas e formas; preview à direita. Útil para inserir elementos e recursos em `defs` sem editar XML manualmente.

É possível usar **Code + Visual** ou **Code + Builder** em modo dividido (split).

## Salvar / exportar

- Botão **Salvar SVG** exporta o SVG (tenta diálogo nativo quando disponível; senão faz download).
- Atalho: `Ctrl+S` (ou `Cmd+S`) para exportar.

## Dicas

- Elementos desenháveis (path, rect, circle, etc.) são “embrulhados” internamente para permitir transformações (mover/girar) de forma consistente; na exportação o editor remove invólucros desnecessários.
- A moldura azul indica o `viewBox` atual (pode ser ajustada por alças na borda).
