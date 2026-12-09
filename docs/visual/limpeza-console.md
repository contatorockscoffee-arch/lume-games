# Limpeza da interface do PS4 e do Bartop

O que estava morto, repetido ou estranho na interface antiga (dívidas listadas em `inventario-console.md`) e o que foi feito.
"Prova" diz como se sabe que nada ficou apontando para o item. As buscas são `git grep` no repositório, fora de `catalogs/`.

| Item | Decisão | Motivo | Prova |
|---|---|---|---|
| `drawHome` e a aba Home antiga | retirado | nunca era chamada | nenhuma referência a `drawHome` |
| Seletor de fonte (Archive/Fast) e seletor "Console:" | retirado | desligados no código; um tinha acento corrompido | nenhuma referência a `hasSourceSel`; a fonte aparece em cada opção dos detalhes |
| "Options para ver tudo" no painel da fila | consertado | Options não fazia nada | Options abre Filtros; a fila fica na aba Downloads (teste de navegação) |
| Painel lateral "SELECIONADO" | juntado | repetia o cartão e a fila | nome, console, ano, tamanho e ação na estante; o resto em Detalhes; a fila em Downloads |
| Abas Games e ROMs do PS4 | juntado | as duas mostravam o que já está no aparelho | aba Jogos, com filtro por console e "Da Loja" |
| "Modo emulador" (barra própria e Bola voltando à Loja) | retirado | era uma aba com regras diferentes das outras | `LUME_ACT_EMU_ENTER/LEAVE` e `CONSOLE_CLOSE` sem referência |
| Janelas desenhadas em cerca de dez cópias | juntado | cada uma tinha margem e cor próprias | todas usam `janela()` de `lume_pecas.h` |
| Cores com números no meio do código | juntado | não dava para ter dois temas | `lume_tema.h` |
| Textos abaixo de 24 px | consertado | ilegíveis na TV | menor letra é 24; a exceção é a régua A–Z (20) |
| Glifos que sumiam sem aviso (setas, triângulo) | consertado | a letra não existia na fonte | `ps4/tests/telas/letras.py` e a conferência de cada tela |
| Última coluna em 4:3 encostando no painel | consertado | conta de largura errada | `ps4/tests/telas` em 1440x1080 |
| Ajustes do Bartop cheio e sem rolar | consertado | linhas novas não cabiam | lista única que rola; o teste alcança todas as linhas |
| Foco de Downloads por posição | consertado | a ordem muda enquanto se navega e a ação ia para outro item | o foco segue o item (teste de navegação) |
| Reiniciar e Sair do jogo sem perguntar | consertado | um toque errado perdia a partida | `pausaPergunta`, com foco em Cancelar; conferir no aparelho |
| Painel do menu escurecendo sem memória para a foto | consertado | desenhava por cima de si mesmo | sem a foto, o painel é opaco (tela `menu-jogo-sem-memoria`) |
| "Opções do emulador" quando não há nenhuma | retirado | abria só para avisar que estava vazio | a linha aparece quando o emulador tem opções |
| Avisos de botões trocados que quase nunca eram vistos | consertado | só apareciam depois de voltar ao jogo | aparecem no rodapé do próprio menu |
| Hora dos espaços de estado e relógio | consertado | o aparelho sem fuso mostrava outra hora | `lume_hora.h`; conferir no aparelho |
| "LUME RETRO", "Lume Games" e "Lume Bartop" nas telas | juntado | três nomes para o mesmo app | as telas dizem "Lume"; o título do pacote do PS4 não mudou |
| Textos de PS4 e de PKG no Bartop | consertado | não fazem sentido lá | rede, conta, espaço e Downloads sem "PS4"; os textos de PKG só existem no caminho de PKG |
| Teclado do sistema para a busca (`openSearchKeyboard`) | retirado | ninguém chamava; a busca usa o teclado do Lume | nenhuma referência; `LUME_ACT_SEARCH` saiu |
| `LUME_CLEAN_BUILD` (build sem jogos) | retirado | valia sempre 0 e nenhum workflow ligava | nenhuma referência em `ps4`, `linux` e `.github` |
| Letras Montserrat (12 atlas e 2 fontes) e `images/logo.png` | retirado | a interface usa Hind e `nome-lume.png` | `FONT_NAMES` não cita os nomes; nenhuma referência |
| `tools/gen-assets`: `main.js`, `gen.html`, `games.js`, `covers.js` e 2 imagens | retirado | geravam as letras e capas antigas | `gerar-visual.py` faz as letras e a arte de hoje |
| Comentário do convite da conta ("fecha com Círculo") | consertado | a conta é obrigatória e só Cruz funciona | `lume_core.h` e `press()` dizem o mesmo |
| "Falta a BIOS" no cartão do console | consertado | só aparecia como aviso rápido | `lume_system_warn` depois da falha, até um jogo do console abrir |
| Código da Comunidade no PS4 | mantido | o PS4 não tem a aba, mas o código é o mesmo do Bartop | – |
| Filtro PS5 na Loja | mantido | já existia, ainda sem itens | – |
| Desenhos dos consoles e avatares | mantido | são os usados em Emuladores e no perfil | as imagens de `assets/consoles` abrem todas |
| Consoles sem foto que o desktop tem (Nintendo 64, DS, PlayStation 2, Saturn, 32X, Jaguar, PC-FX, C64 e Amiga) | consertado | apareciam só com a sigla | mesmas fotos do desktop, reduzidas a 320x240, com os créditos |
| `covers`, `covers-mini`, saves, estados, listas, histórico e ajustes | mantido | são da pessoa | nenhuma chave de `settings.txt` mudou de nome ou de ordem; só entraram novas |
