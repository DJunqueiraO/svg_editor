# Estado desta versão

## Incluído nesta entrega

- Interface desktop em HTML/CSS/JavaScript executada por pywebview.
- Launcher Linux selecionando GTK explicitamente; dependências de GTK/WebKit documentadas.
- Biblioteca local de SVGs e abertura de SVG externo.
- Preservação de desenho vetorial, grupos, IDs, atributos e estilos SVG.
- Juntas explícitas no exemplo `base_stand_pivot.svg` e juntas inseridas nos grupos dos 29 SVGs de `assets/character/base/`.
- IDs adicionados a grupos identificados por classe nos assets que originalmente não tinham IDs; `data-pivot-parent` registra as relações de grupos aninhados.
- Manipulação angular em torno do pivô, propagação para grupos descendentes e translação com Shift.
- Timeline com adicionar, duplicar, copiar, colar e excluir quadros; seleção múltipla e aplicação de rotação a vários quadros.
- Reprodução, FPS, onion skin antes/depois, viewport configurável e exportação SVG SMIL.
- Documentação em Markdown na pasta `doc/`.

## Ainda não equivale integralmente ao Pivot Animator

Esta versão é uma base funcional de editor/rig e animação, não uma implementação completa de todas as ferramentas do Pivot Animator 5. Em particular:

- não há editor visual de topologia do esqueleto com criação de ossos/conexões por clique e arraste;
- não há interpolação/easing editável, curvas de movimento ou retiming avançado;
- a seleção múltipla de quadros replica a rotação aplicada, mas ainda não possui todas as operações de edição em lote do Pivot;
- CSS `@keyframes` importado é preservado no SVG-fonte, mas não é convertido em poses/quadro-chave editáveis. Durante a edição, as animações CSS são pausadas para não competir com o rig; na exportação de uma timeline, declarações CSS `animation` são desativadas para que as animações SMIL exportadas possam controlar as transformações;
- o editor cria formas SVG básicas. Outros tipos SVG podem ser importados, agrupados e preservados, mas ainda não existe uma ferramenta de desenho completa para cada primitiva, texto, gradientes, filtros e edição de nós Bézier.

Esses pontos estão registrados para que a capacidade atual não seja confundida com recursos já concluídos.
