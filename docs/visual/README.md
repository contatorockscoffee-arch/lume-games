# Visual do Lume (Desktop, PS4, Bartop e site)

Visual aprovado pelo dono em 8/12/2026 ("gostei do visual"); depois ele pediu letra e movimento parecidos com os do PS5 e símbolos no fundo. O modelo é o [modelo.html](modelo.html), com jogos inventados:
abra no navegador (setas, Enter, M = menu do jogo, Q/E = abas; `?43` = tela 4:3). Ele mostra o **estilo**; as funções
são todas as que já existem. **Nenhuma função, filtro ou atalho pode sumir.**

## Cores (as mesmas nos quatro; nenhuma cor solta fora do arquivo de tema)

| Nome | Valor | Uso |
|---|---|---|
| carvao | `#0F0D0B` | fundo |
| chapa / chapa2 | `#1B1815` / `#2A2520` | linha ou painel / item elevado ou em foco |
| linha | `#3A332C` | divisória, quando for mesmo preciso |
| texto / apoio | `#F6F0E8` / `#B5AA9D` | principal / secundário |
| brasa | `#FF7A1F` | aba atual e ação principal; texto em cima: `#1C0D02` |
| luz | `#FFC48A` | contorno do que está em foco |
| ok / erro | `#86CF93` / `#FF7466` | situação |
| X, círculo, quadrado, triângulo | `#7FB0FF` `#FF6B70` `#F094CF` `#4FD6A5` | símbolos dos botões, como no PlayStation |

### Temas: Escuro, Claro e Automático (pedido do dono, 8/12/2026)

Em Ajustes > Tema; começa no Escuro, troca na hora e fica guardado em cada aparelho. Automático segue o Windows; no PS4 e no Bartop só há
Escuro e Claro. O tema só troca valores (classe `.claro` no modelo): nenhuma tela tem desenho próprio por tema.

| Claro | Valor |
|---|---|
| carvao (fundo) / chapa / linha | `#F3F1EE` / `#FFFFFF` / `#D8D2CA` |
| texto / apoio | `#1B1714` / `#655B51` |
| brasa / luz (foco) | `#FF7A1F` / `#D95300` |
| X, círculo, quadrado, triângulo | `#2C69D6` `#CF333D` `#B23A8B` `#0B8259` |
| ok / erro | `#207A37` / `#C22D20` |

Contraste mínimo: texto 4,5:1; foco e símbolos 3:1. O menu dentro do jogo é escuro nos dois temas. Tudo é conferido nos dois.

Sem azul/ciano/roxo de antes, sem linhas de TV, sem letra de máquina, sem brilho em texto.

## Forma

- Letra: **Hind** (licença livre, em [fontes](fontes)), a mais próxima da SST do PS5, que é exclusiva da Sony e não pode entrar no projeto.
  Light em títulos grandes, Regular no texto, Medium no que está escolhido e em botões, SemiBold só em texto pequeno sobre imagem.
  Na TV (grade de 1080): nada abaixo de 24, salvo a coluna A–Z (20); Light só de 40 para cima. No Desktop: corpo 15-16 px, nunca abaixo de 12.
- Margem na TV: 96 (72 em 4:3). Raios: capa 14-18, linha 16-20, botão em pílula.
- O foco sempre tem duas pistas: contorno `luz` e tamanho (até 1,05).
- Uma ação principal laranja por tela. O que é pouco usado vai para "Filtros", "Opções" (triângulo) ou Ajustes.
- Textos curtos, em português simples.

## Onde fica cada coisa

| Aba | Reúne o que hoje está em |
|---|---|
| Jogos | Games, ROMs e Favoritos, com filtro por console; estante de capas e grade |
| Loja | Loja (PKG, Compactados, ROMs), consoles, busca, A–Z; ordem, tipo, favoritos e seleção em "Filtros" |
| Emuladores | igual: grade com **todos os desenhos de console que o Lume já tem** (o dono gosta deles) e a situação em palavras; dentro, os jogos, pastas, BIOS, programa e controles |
| Downloads | filas, baixados e histórico, em **lista** |
| Comunidade | igual |
| Ajustes | Configurações e, para o dono, Administração |
| Aparelhos (Desktop, à direita) | FTP do PS4, Conectar PS4, Conectar Bartop |
| Big Picture (Desktop, à direita e em Ajustes) | igual; dentro dele, Aparelhos e "Sair do Big Picture" também se alcançam pelo controle |

No tema escuro, uma luz fraca atrás do desenho do console faz os pretos (PS2, PS3, Xbox) aparecerem. Restos brancos do recorte (Mega Drive,
Nintendo 64, Master System) viram transparentes, sem mudar o desenho.

**Emuladores no Desktop é tela cheia dentro do Lume** (modo emulação, como hoje): o menu de cima e o rodapé somem e fica "Sair do modo emulação";
com um console aberto, "Consoles" volta um passo. O jogo abre em tela cheia. É diferente do Big Picture, que põe o aplicativo todo no modo TV.

**Entrar e sair do modo emulação** (pedido do dono, 8/12/2026):
- Entrar pergunta "Entrar no modo emulação?" (Entrar / Cancelar). No sim, o Lume descarrega o resto: grade e capas da Loja e de Jogos, Comunidade, Aparelhos,
  fundo animado e consultas repetidas. Fica só o que o modo emulação usa.
- Sair pergunta "Sair do modo emulação?" (Sair / Cancelar). No sim, o resto é carregado **antes** de aparecer, com a logo na tela enquanto isso: nunca tela vazia ou montando na frente da pessoa.
- Voltar de um console para a lista de consoles, ou de um jogo para o console, não pergunta nada.
- Downloads, envios e o save na nuvem continuam por trás; a pergunta de entrada avisa se houver algum em andamento. Texto digitado, filtros, seleção e posição das listas voltam como estavam.
- O ganho é medido: memória e uso do processador antes, dentro e depois, e o tempo para sair.

**Aparelhos são três ferramentas completas**, não só atalhos: FTP com dois painéis (enviar, baixar, criar, renomear, apagar, arrastar, fila); Conectar PS4
e Conectar Bartop com a imagem ao vivo, controle, som, tela cheia e encerrar. A imagem do PS4 é uma janela própria do Windows: nada pode precisar aparecer por cima dela.

Toda função tem um caminho visível; atalho de teclado ou controle é só um extra.

**A estante é só para escolher jogo** (pedido do dono, 8/12/2026). Downloads é lista: Em andamento, Baixados e Histórico. Cada linha tem capa pequena,
nome, console, destino, situação em palavras, barra, %, tamanho, velocidade, tempo que falta e as próprias ações. Erro diz o que houve e o que fazer.
Atualizar uma linha não refaz a lista nem tira o foco, que acompanha o item e não a posição.

## Logo e abertura

Marca: um **L que termina num ponto de luz** ([lume-marca.svg](logo/lume-marca.svg)); ícone do aplicativo em [lume-icone.svg](logo/lume-icone.svg).
Substitui a logo antiga em tudo: cabeçalho, login, ícone do Windows, ícone e fundo do PS4, Bartop ligando e site. O nome é só **Lume**.

Abertura no ritmo de `sons/abertura.wav`: 0,30 s o ponto cai e pousa; até 0,75 s o L nasce dele; 0,80 s sai o nome; 1,40 s a logo some e uma onda
de luz abre a tela; as capas sobem e só então o contorno acende. Cerca de 2 s; qualquer botão pula e corta o som; o carregamento corre junto.

## Tudo no centro (cobrança do dono)

Letra e ícone ficam no centro do botão, e ícone no centro do contorno: no máximo **1 px** fora, **medido**. Para a letra vale o centro da maiúscula, não
o da caixa do texto. [conferir-centro.js](conferir-centro.js) faz a conta em qualquer página; no PS4/Bartop, medir nos pixels da imagem gerada.
Roda nos testes, em todas as telas, tamanhos e temas. Botão novo sem essa conferência não está pronto.

## Nada em cima de nada

Barras, coluna A–Z, dicas de botões, avisos e teclado têm espaço reservado. Texto comprido termina em "…" e aparece inteiro
no foco ou no detalhe. Conferir por medida (retângulos que se cruzam), não só no olho, em 16:9, 4:3 e nas janelas menores do Desktop.

## Movimento e fluidez

- Foco 160 ms, capas 260 ms, troca de tela 320 ms, sempre por tempo e nunca por contagem de quadros. Curva: rápida no começo, macia no fim.
- **Troca de jogo na estante, no jeito do PS5:** a seleção fica sempre no centro e a fileira desliza; a capa cresce ao chegar e o contorno
  aceso vai junto dela, apagando na que sai (nunca cortando duas capas); um reflexo corre na borda; nome e console entram do lado do movimento (300 ms); a cor do fundo troca em 520 ms.
  A fileira segue uma mola sem balanço (rigidez 190, amortecimento crítico; ver `quadro` no modelo), calculada pelo tempo real.
  Segurar o botão emenda os deslizes, sem tranco. A mesma conta vale no Desktop, no PS4 e no Bartop, e na rolagem das grades.
- O botão responde no mesmo quadro; um novo aperto interrompe a animação a partir de onde ela está.
- Meta: 60 quadros por segundo, 16,6 ms no pior quadro da navegação, **medidos** no aparelho.
- Desktop: animar só `transform` e `opacity`; sem `backdrop-filter`; capas decodificadas fora da tela principal.
- PS4/Bartop (desenho pelo processador): brilho, cantos e capas reduzidas ficam prontos na memória; só a área que mudou é redesenhada.
- Abertura: ver "Logo e abertura".

## Símbolos flutuando no fundo (pedido do dono, 8/12/2026)

Triângulo, círculo, X e quadrado só em contorno, nas cores dos botões, atrás de tudo: 12 símbolos em duas camadas (longe 12% e
perto 20% de opacidade), subindo e descendo devagar (11 a 20 s) e andando um pouco para o lado quando o foco muda.
- Força total só na estante de Jogos e na abertura. Em telas com grade, lista ou texto, 30% disso.
- Nunca por cima de texto, capa ou painel, nem aparecendo através de capa escurecida (escurecer a capa, não deixá-la transparente).
- Param com jogo aberto, janela escondida, "reduzir movimento" do sistema e na opção "Fundo animado" em Ajustes.
- A fluidez vem antes: no PS4/Bartop são desenhos prontos na memória; se o quadro passar da meta, usar menos símbolos ou deixá-los parados.

## Sons do menu (pedido do dono, 8/12/2026)

Sons próprios, no estilo do PlayStation, em [sons](sons) (`gerar.mjs` recria os arquivos). Nunca usar os originais da Sony.

| Som | Quando |
|---|---|
| mover | o foco mudou (segurando, no máximo um a cada 70 ms) |
| aba | trocou de aba ou seção |
| confirmar / voltar | abriu ou escolheu / voltou ou fechou |
| limite | não há mais nada naquela direção |
| erro | a ação falhou |
| abertura | uma vez, com a animação de entrada; para se a pessoa pular |

- Em Ajustes: **Som do menu**, volume de 0 a 10 (começa em 4) e **Mudo**. Vale na hora e fica guardado em cada aparelho.
- Só em resposta a uma ação da pessoa, nunca por atualização automática. Mouse passando por cima não faz som.
- Com jogo rodando, o volume do jogo não muda; no menu L3+R3 os sons do menu valem. Janela do Desktop escondida: sem som.
- O som sai em até 50 ms e nunca segura o quadro: arquivos já abertos na memória, tocados fora do desenho.
- Sem saída de som ou com erro no som, o menu funciona igual.

## Menu dentro do jogo (L3+R3)

Painel à esquerda (640 de 1920) com `carvao` a 74%, o jogo pausado visível atrás e um véu de 28% no resto. Capa, nome, "Pausado",
lista com ícones e a foto do save à direita em Salvar/Carregar. Todas as opções atuais continuam.
