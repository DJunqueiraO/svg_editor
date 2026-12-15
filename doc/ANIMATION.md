# Animação e exportação SVG

## Modelo atual

A linha do tempo armazena, por quadro, os atributos `transform` de cada elemento identificado. A taxa FPS define o intervalo de reprodução e a duração aproximada usada na exportação. O exportador cria elementos SMIL `<animate attributeName="transform">` com listas `values`, `keyTimes` e `dur`.

A animação continua vetorial: não há captura de tela, canvas rasterizado ou conversão para PNG/GIF.

## Importação

- Elementos SVG, IDs, grupos, estilos e elementos SMIL já presentes são mantidos no documento importado.
- A versão atual não converte automaticamente regras CSS `@keyframes` em quadros editáveis da timeline. A animação CSS original pode continuar no SVG importado, mas o editor ainda não faz o bake dessas curvas para poses.
- Para editar uma animação importada como quadros, será necessário criar os quadros no editor ou converter previamente a animação para transformações SMIL/poses estáticas.

## Limitações técnicas conhecidas

- Interpolação entre poses é feita pelo mecanismo SMIL do visualizador SVG; não há ainda curvas Bézier de easing por quadro.
- A timeline registra transformações, não mudanças arbitrárias de todos os atributos (por exemplo, morph de `d` em paths, cor ou gradiente).
- A edição de múltiplos quadros replica o deslocamento angular da junta; ferramentas completas de seleção de intervalos, ripple edit e retiming ainda não existem.
- O rig hierárquico é mais confiável quando as partes estão organizadas em grupos SVG com pivôs explícitos.
