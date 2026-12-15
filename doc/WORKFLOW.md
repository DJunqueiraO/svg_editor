# Fluxo de trabalho inspirado no Pivot Animator

## Interface

- **Viewport**: retângulo branco que delimita a área final. O `viewBox` do SVG define suas coordenadas e proporção.
- **Biblioteca**: lista os SVGs encontrados em `assets/`. Abrir um asset não o rasteriza; o documento continua sendo SVG editável.
- **Elementos da figura**: árvore dos grupos e elementos com ID. Selecione uma camada para inspecionar seu ID, transformação e opacidade.
- **Juntas**: alças vermelhas posicionadas pelos círculos `pivot-joint` do próprio SVG.
- **Timeline**: cada cartão é um quadro da animação. O cartão azul é o quadro corrente; cartões com contorno âmbar fazem parte da seleção múltipla.
- **Playback**: reproduz os quadros na taxa FPS definida. Espaço alterna reprodução; setas esquerda/direita navegam.

## Animar uma pose

1. Abra `base_stand_pivot.svg`.
2. Arraste a junta do braço ou da perna. A rotação acontece em torno da coordenada do círculo, não do centro geométrico da forma.
3. Clique em **＋ Quadro** para criar o próximo quadro a partir da pose atual.
4. Faça uma nova pose e repita. Use **Duplicar** quando quiser manter uma pose idêntica como referência ou para trabalhar em 2s/3s/4s.
5. Selecione dois ou mais quadros com Ctrl/Shift. O deslocamento angular aplicado à junta ativa é replicado aos quadros selecionados.
6. Ligue **Antes** e ajuste Onion para ver poses anteriores como referência. **Depois** habilita referências posteriores.
7. Reproduza a sequência e ajuste as poses até obter o movimento desejado.

## Edição e exportação

- **Salvar SVG** salva o desenho e o rig (juntas) sem a linha do tempo.
- **Exportar animação SVG** salva o desenho e os valores de transformação dos quadros em elementos SMIL `<animate>`.
- O código exportado é XML SVG legível, editável em outros editores vetoriais.
- Use **Abrir SVG** para importar outro desenho. O editor preserva os elementos SVG e seus atributos que o navegador SVG suporta.

## O que a transcrição do tutorial motivou

A organização da interface e das operações cobre viewport, timeline, playback, FPS, onion skin, adicionar/duplicar/copiar/colar/excluir quadros, poses sucessivas e seleção de múltiplos quadros. O projeto não tenta copiar a aparência proprietária do Pivot; implementa o fluxo de animação equivalente no contexto SVG.
