# Formato de esqueleto SVG

## Estrutura recomendada

Cada segmento articulado deve ser um grupo SVG identificado:

```xml
<g id="forearm">
  <path d="..." fill="#55aaff" />
  <circle class="pivot-joint joint-upperarm-forearm"
          cx="120" cy="85" r="2" />
</g>
```

O círculo representa o pivô em coordenadas SVG. A forma pode ser qualquer elemento SVG e não precisa ser uma linha ou um segmento rígido.

## Hierarquia

A junta deve ficar dentro do grupo que será girado por ela. O grupo é transformado em torno de `cx,cy`. As classes no formato `joint-parent-child` documentam as ligações entre segmentos; o editor usa o grupo que contém o círculo como segmento articulado e propaga o movimento para os grupos descendentes reconhecidos.

Para rigs novos, prefira grupos aninhados quando a estrutura visual permitir. Isso torna a hierarquia explícita no próprio XML e melhora a interoperabilidade com outros editores.

## Juntas automáticas

Se o documento não tiver nenhum `circle.pivot-joint`, o editor cria uma junta inicial para cada `<g id="...">`, no topo central do `getBBox()` do grupo. É apenas um ponto inicial genérico, não uma interpretação anatômica. Ajuste as coordenadas no inspetor e salve o SVG. Se já existir ao menos uma junta explícita, o editor respeita o rig existente e não preenche automaticamente as demais.

## Boas práticas

- IDs únicos, estáveis e sem espaços.
- Cada segmento deve estar agrupado no `<g>` correspondente.
- Não coloque elementos decorativos e segmentos articulados diferentes no mesmo grupo se precisarem mover independentemente.
- Use `transform` no grupo, não em cada forma individual.
- Mantenha os pivôs no mesmo sistema de coordenadas local do grupo que os contém.
