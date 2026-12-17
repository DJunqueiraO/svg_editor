# Editor Pivot SVG

Editor simples para abrir SVG, selecionar partes, mover e girar, e salvar novamente em SVG.

## Abrir em janela própria (Linux)

No terminal, entre na pasta extraída e execute:

```bash
chmod +x instalar.sh executar.sh
./instalar.sh
./executar.sh
```

O programa usa **pywebview** para abrir a interface em uma janela nativa, sem precisar abrir o navegador manualmente. No Linux, o pywebview precisa de um backend WebKitGTK instalado no sistema. Em distribuições baseadas em Ubuntu/Debian, se necessário:

```bash
sudo apt install python3-gi python3-gi-cairo gir1.2-webkit2-4.1
```

Em outras distribuições, instale os pacotes equivalentes de GTK3/WebKit2GTK. Depois rode `./executar.sh` (o script usa o `.venv/bin/python` do projeto quando existe). Também é possível rodar diretamente: `.venv/bin/python run.py`.

## Alternativa

Também é possível abrir `index.html` diretamente no navegador.
Para vetorizar imagens, execute o aplicativo desktop: essa conversão usa VTracer pelas dependências Python.

## Uso

1. Clique em **Carregar SVG** e escolha um arquivo SVG ou uma imagem PNG, JPEG, WebP, BMP ou TIFF. Imagens raster são vetorizadas automaticamente e abertas como um novo SVG editável.
2. Escolha uma parte na lista ou clique diretamente nela.
3. Use **Mover** e arraste a parte para reposicioná-la.
4. Use **Girar** e arraste ao redor do centro da parte, ou ajuste o controle de rotação.
5. Na seção **Ordem de sobreposição (Z)**, use **Subir/Descer** para alterar uma posição ou **Trazer para frente/Enviar para trás** para ir ao extremo da camada. Para sobrepor a mão à coxa, selecione a linha do grupo `lefthand` na árvore (não um caminho interno) e use **Trazer para frente**.
6. Clique em **Salvar SVG**. No diálogo nativo, escolha a pasta e o nome do arquivo (o botão só fica ativo depois de carregar um SVG). O aplicativo lembra separadamente as últimas pastas usadas para carregar, importar e salvar, inclusive ao ser reaberto. Se o navegador não oferecer o diálogo de salvamento, o arquivo é baixado como `personagem_editado.svg`.

O botão **Animações**, no painel Visual, alterna pausa/retomada das animações SMIL e CSS do SVG. A luz verde indica animações ativadas; apagada, indica pausa. O estado atual vale também para documentos carregados posteriormente.

A moldura azul tracejada na área visual mostra o `viewBox` do documento (as dimensões delimitadoras do SVG, como `0 0 78 143`), com um rótulo sobreposto contendo os números. Arraste as alças dos cantos e bordas para esticar ou reduzir essas dimensões; a alça central translada a região. Os campos "Dimensões do SVG (viewBox)" na barra lateral permitem digitar Min X, Min Y, Largura e Altura com precisão. SVGs sem `viewBox` recebem um calculado a partir do conteúdo ao serem carregados. Essas edições entram no histórico (`Ctrl+Z`/`Ctrl+Y`) e são refletidas no painel Code e no arquivo salvo; a moldura e as alças nunca são exportadas.

A aplicação envolve cada elemento vetorial selecionável em um grupo SVG de transformação. O desenho original permanece vetorial, e a exportação mantém as transformações e a ordem de pintura no próprio SVG. A ordem Z é alterada entre elementos irmãos no mesmo grupo SVG; essa restrição preserva herança de estilos, transformações e recortes definidos pelos grupos ancestrais.


## Atalhos e navegação
- `Ctrl+C`: copiar parte(s) selecionada(s); `Ctrl+V`: duplicar/colar; `Ctrl+Z`: desfazer; `Ctrl+Y`: refazer; `Ctrl+A`: selecionar todos os elementos; `Esc`: limpar seleção.
- Roda: rolagem vertical; `Shift` + roda: rolagem horizontal; `Ctrl` + roda: zoom.
- A lista de partes agora é uma árvore hierárquica baseada na estrutura de grupos do SVG, com expandir/recolher.
- `run.py` força o backend GTK (`webview.start(gui="gtk")`) e não tenta inicializar Qt. Avisos do Gio sobre arquivos `.desktop` sem permissão são do ambiente do sistema; não impedem a janela de funcionar se o processo termina com código 0.


## Edição Visual e Code lado a lado

Os botões **Visual** e **Code** no topo funcionam como toggles independentes. Pelo menos um painel permanece ativo:
- **Visual ligado / Code desligado:** editor visual ocupa a janela inteira.
- **Visual desligado / Code ligado:** editor de código ocupa a janela inteira.
- **Visual ligado / Code ligado:** os dois painéis aparecem lado a lado, cada um ocupando metade da largura disponível.

Quando os dois painéis estão abertos, alterações válidas no código atualizam automaticamente a prévia visual (após uma pequena pausa na digitação). O botão **Aplicar código** e `Ctrl+Enter` continuam disponíveis para aplicar manualmente. Um SVG inválido não substitui a prévia atual. Ao editar visualmente, o código também é sincronizado quando não há alterações de código pendentes.

### Atalhos do modo Visual

- `M`: ativar modo Mover; `R`: ativar modo Girar.
- `[` / `]`: descer / subir no Z; `Shift` + `[` / `]`: enviar ao fundo / trazer à frente.
- Setas: mover a seleção em 1 unidade; `Shift` + setas: mover em 10 unidades.
- `Alt` + esquerda/direita: girar 1°; `Alt` + `Shift` + esquerda/direita: girar 5°.
- `Ctrl+C` / `Ctrl+V`: copiar / colar seleção.
- `Ctrl+Z` / `Ctrl+Y`: desfazer / refazer.
- `Ctrl+A`: selecionar todas as partes; `Esc`: limpar seleção.
- `Ctrl+S`: salvar SVG (diálogo de salvamento quando o navegador oferece).

Os atalhos de edição são desativados enquanto o foco está em campos de texto ou no editor Code, para não interferir na digitação do código.


## Sincronização Visual / Code e atalhos do editor de código

- Com Visual e Code abertos, alterações válidas no código atualizam a prévia automaticamente.
- Alterações feitas no painel Visual sincronizam o código durante a movimentação/rotação e após operações concluídas.
- O editor Code possui histórico próprio de edição: `Ctrl+Z` desfaz e `Ctrl+Y` ou `Ctrl+Shift+Z` refaz.
- `Ctrl+A` seleciona o código; `Ctrl+S` salva o SVG; `Ctrl+Enter` aplica explicitamente o código.
- A prévia é atualizada com pequeno atraso para evitar reconstruir o SVG a cada tecla pressionada.
