# Teste do Lume Desktop, função por função

Feito no app de verdade (Electron, Windows do GitHub Actions), operando a tela com mouse, teclado e controle simulado.
Tudo em volta é inventado e local: perfil vazio, catálogo, conta, arquivos, torrent, FTP no lugar do PS4, Bartop e um jogo de NES escrito para o teste.
Para repetir: Actions, "Desktop - testar telas". Rodada: https://github.com/contatorockscoffee-arch/lume-games/actions/runs/48211257038

**174 passaram, 0 falharam, 8 não dão para testar aqui.**

## Atualizar por cima da versão publicada

Passou. O código do ramo principal de antes da reforma (2.9.12, com o que entrou até a 2.9.13) criou conta, favoritos, download e saves num perfil de teste. O Lume novo abriu nesse perfil
sem pedir a conta, com os mesmos ajustes, favoritos, jogos, baixados e saves, e carregou um estado salvo pelo antigo. O instalador assinado não entra neste teste.

## Cada item do inventário

"Fora" é o que o item tem e o teste não experimentou.

| Item | Onde fica agora | Resultado |
|---|---|---|
| Entrada obrigatória | Tela de entrada, sozinha sem conta | passou (1 teste) |
| Entrar e criar conta | Tela de entrada | passou (3 testes) |
| Depois de entrar | Abre em Jogos (antes, Loja) | passou (1 teste) |
| Marca e dicas L1/R1 | Alto da tela; a marca leva a Jogos (antes, Loja); L1/R1 aparecem no Big Picture | passou (2 testes) |
| Abas | Jogos, Loja, Emuladores, Downloads, Comunidade, Ajustes, Administração. Games, ROMs e Favoritos ficam dentro de Jogos | passou (7 testes) |
| Big Picture, atualização, aparelhos, busca, perfil | Alto à direita; FTP, PS4 e Bartop dentro de Aparelhos | passou (4 testes). Fora: instalar atualização |
| Busca, contagem, tamanho das capas | Loja; tamanho em Filtros | passou (2 testes) |
| Lojas, categorias, consoles | Loja; categoria em Filtros | passou (2 testes) |
| Ordem | Loja, Filtros | passou (1 teste) |
| Selecionar vários | Loja, Filtros, Selecionar vários; o botão de baixar aparece na Loja | passou (1 teste) |
| Cartão do jogo | Loja; estrela na capa e botão direito ou Triângulo para as opções | passou (3 testes) |
| Páginas e letras | Loja, embaixo e à esquerda | passou (2 testes) |
| Vazios | Loja | passou (1 teste). Fora: Loja ainda sem nenhum item: só a aparência, nas telas simuladas |
| Filtros lidos pelo código | Conteúdo, sistema emulado e jogos em partes em Loja, Filtros; o campo Console continua escondido e é comandado pelos botões | passou (1 teste). Fora: sistema emulado e jogos em partes: só a aparência, nas telas simuladas |
| Ficha do jogo | Loja, detalhes | passou (1 teste) |
| Ações do painel | Loja, detalhes | passou (6 testes). Fora: buscar capa e dados pela internet |
| Opções de download e arquivos | Loja, detalhes | passou (3 testes) |
| Enviar ao PS4 no painel | Escondido de propósito, como antes; o envio fica em Downloads, Baixados | passou (2 testes) |
| Busca, ordem e filtros | Jogos: Estante, Todos, Games, ROMs | passou (2 testes) |
| Cartões e vazios | Jogos | passou (2 testes) |
| Ficha do item baixado e da ROM | Jogos, abrir o jogo | passou (4 testes) |
| Favoritos | Jogos, Favoritos; o cartão agora recebe foco | passou (1 teste) |
| Partes de Downloads | Downloads: Em andamento, Baixados, Histórico | passou (2 testes) |
| Torrents | Downloads, Em andamento | passou (1 teste). Fora: pausar torrent: só o download por link foi pausado |
| Fila | Downloads, Em andamento | passou (4 testes). Fora: entrar no Archive pela fila |
| Cartão de transferência | Virou linha em Downloads, Em andamento | passou (3 testes) |
| Baixados e histórico | Downloads, Baixados e Histórico | passou (4 testes) |
| Ações de Emuladores | Emuladores | passou (6 testes) |
| Saves na nuvem | Emuladores | passou (2 testes) |
| Consoles e filtros | Emuladores | passou (2 testes) |
| Console aberto | Emuladores, console | passou (1 teste) |
| Programa, BIOS, firmware, controle | Emuladores, console | passou (3 testes). Fora: instalar o firmware do PS3 |
| Procurar jogos e créditos | Emuladores | passou (2 testes) |
| Dica e aviso | Janela do jogo | passou (1 teste) |
| Menu principal | Jogo: Esc, Home, Select+Start ou L3+R3 | passou (5 testes) |
| Espaços de estado | Jogo, menu, Salvar e Carregar estado | passou (2 testes) |
| Vídeo | Jogo, menu, Vídeo | passou (1 teste). Fora: filtros, resolução interna e abertura do console |
| Botões do controle | Jogo, menu, Botões do controle | passou (1 teste) |
| Teclado | Jogo, menu, Teclado | passou (1 teste). Fora: trocar teclas no painel do EmulatorJS |
| Encaixe da imagem | Janela do jogo, sem mudança na regra | passou (3 testes) |
| Regras, moderação, perfil | Comunidade, no alto | passou (3 testes) |
| Aceitar regras e banido | Comunidade | passou (2 testes) |
| Salas e conversas | Comunidade, à esquerda | passou (2 testes) |
| Mensagens da sala | Comunidade, sala | passou (4 testes) |
| Conversa privada | Comunidade, conversa privada | passou (2 testes) |
| Emojis e pessoas | Comunidade | passou (2 testes) |
| Estados e novidades sozinhas | Comunidade | passou (1 teste). Fora: silenciado e servidor antigo |
| Página sem rolagem | Comunidade | passou (1 teste) |
| Perfil | Avatar, no alto à direita | passou (2 testes) |
| Denúncia | Comunidade, mensagem | passou (1 teste) |
| Moderação | Comunidade, Moderação | passou (2 testes) |
| Conta e ligar por código | Ajustes, Conta Lume; também Aparelhos, Conectar por código | passou (2 testes) |
| Conexão do FTP | Aparelhos, FTP do PS4 | passou (2 testes) |
| Painéis do FTP | Aparelhos, FTP do PS4 | passou (2 testes). Fora: arrastar |
| Ações do FTP | Aparelhos, FTP do PS4; "Mover" é novo aqui | passou (8 testes) |
| Fila do FTP | Downloads, Em andamento; "Substituir" no FTP | passou (3 testes) |
| Procurar e registrar PS4 | Aparelhos, Conectar PS4 | passou (1 teste). Fora: PS4 de verdade |
| Sessão do PS4 | Aparelhos, Conectar PS4; a imagem some enquanto há uma pergunta aberta | não testado no app. Fora: PS4 de verdade |
| Bartop | Aparelhos, Conectar Bartop | passou (6 testes). Fora: reconexão; Bartop de verdade |
| Big Picture | Ajustes, Big Picture | passou (3 testes) |
| Conta | Ajustes, Conta Lume | passou (2 testes) |
| Atualizações | Ajustes, Atualizações | passou (1 teste). Fora: instalar |
| Downloads | Ajustes, Downloads | passou (2 testes) |
| Internet Archive | Ajustes, Internet Archive | passou (1 teste). Fora: entrar com conta |
| Capas | Ajustes, Catálogo e capas | passou (3 testes). Fora: buscas na internet, informações e validação do catálogo |
| Emuladores | Ajustes, Emuladores | passou (1 teste) |
| Ajuda de controle e teclado | Ajustes, Controle e teclado | passou (1 teste) |
| Fontes do catálogo | Continuam escondidas, lidas pelo código | não testado no app. Fora: sem tela, como antes |
| Menus da Administração | Administração | passou (8 testes). Fora: varredura e capas na internet |
| Filtros | Administração | passou (2 testes) |
| Seleção | Administração | passou (4 testes) |
| Tabela | Administração; ordenar aparece também em janela estreita | passou (3 testes) |
| Editar, capa, juntar | Administração | passou (3 testes). Fora: procurar capa na internet |
| Lista de capas do dono | Ajustes, Catálogo e capas, Abrir Capas | passou (1 teste). Fora: exportar pacotes e buscar todas |
| Escolher capa | Ajustes, Catálogo e capas, Abrir Capas, Escolher | passou (1 teste). Fora: busca na base, link e capa gerada |
| Avisos, dicas, teclado na tela | Todas as telas; o aviso tem cor de erro e fica por cima das janelas | passou (1 teste). Fora: login do Archive e firmware do PS3 |
| Perguntas | Janela do próprio Lume no lugar das caixas do Windows, com controle | passou (15 testes) |

## Cada teste

| Item | Função | Onde fica agora | Resultado |
|---|---|---|---|
| 2.1 | Abertura: qualquer tecla pula, com a tela já pronta atrás | Tela de entrada, ao abrir sem conta | passou |
| 2.1 | Abre sozinha sem conta e trava o resto | Tela de entrada, ao abrir sem conta | passou |
| 2.1 | Entrar com senha errada mostra o motivo | Tela de entrada, ao abrir sem conta | passou |
| 2.1 | Criar conta: senhas diferentes são recusadas, iguais entram | Tela de entrada, ao abrir sem conta | passou |
| 2.1 | Sair da conta volta para a entrada | Ajustes, Conta Lume | passou |
| 2.1 | Entrar com a conta certa abre o app | Tela de entrada, ao abrir sem conta | passou |
| 2.2 | Aba jogos abre com o mouse | Cabeçalho | passou |
| 2.2 | Aba loja abre com o mouse | Cabeçalho | passou |
| 2.2 | Aba downloads abre com o mouse | Cabeçalho | passou |
| 2.2 | Aba comunidade abre com o mouse | Cabeçalho | passou |
| 2.2 | Aba configuracoes abre com o mouse | Cabeçalho | passou |
| 2.2 | Aba admin abre com o mouse | Cabeçalho | passou |
| 2.2 | A marca leva para Jogos | Cabeçalho | passou |
| 2.2 | Ctrl+Tab e Ctrl+Shift+Tab trocam de aba | Cabeçalho | passou |
| 2.2 | Buscar (lupa e Ctrl+F) põe o cursor na busca | Cabeçalho | passou |
| 2.2 | Aparelhos mostra FTP, Conectar PS4 e Conectar Bartop | Cabeçalho | passou |
| 2.2 | O avatar abre o perfil e Esc fecha | Cabeçalho | passou |
| 2.15 | Tema troca entre Escuro, Claro e Automático | Ajustes, Tema | passou |
| 2.15 | Som do menu: volume, Mudo, e os sons carregam no app | Ajustes, Som do menu | passou |
| 2.15 | Fundo animado liga e desliga | Ajustes, Fundo animado | passou |
| 2.15 | Pasta dos downloads: escolher e voltar ao padrão | Ajustes, Downloads | passou |
| 2.15 | Extrair sozinho: a escolha continua depois de recarregar (defeito antigo) | Ajustes, Downloads | passou |
| 2.15 | Chave do TheGamesDB é guardada (defeito antigo) | Ajustes, Catálogo e capas | passou |
| 2.15 | Exportar catálogo grava o arquivo | Ajustes, Catálogo e capas | passou |
| 2.15 | Conta: e-mail e aparelhos conectados | Ajustes, Conta Lume | passou |
| 2.15 | Ligar um aparelho por código e desconectar | Ajustes, Conta Lume | passou |
| 2.15 | Procurar atualizações agora responde | Ajustes, Atualizações | passou |
| 2.15 | Emuladores: jogar com, botões, imagem e pasta | Ajustes, Emuladores | passou |
| 2.15 | Internet Archive mostra a situação e Sair funciona | Ajustes, Internet Archive | passou |
| 2.15 | Esc volta do quadro para a lista | Ajustes | passou |
| 2.3 | Busca acha pelo nome e limpa | Loja | passou |
| 2.3 | Loja PKG, Compactados e ROMs separam os itens | Loja | passou |
| 2.3 | Filtro por console | Loja | passou |
| 2.3 | Páginas: Próxima e Anterior | Loja | passou |
| 2.3 | Letras: o clique pula para a letra e Page Down também | Loja | passou |
| 2.3 | Filtros: ordem, só favoritos, tamanho das capas, limpar | Loja, Filtros | passou |
| 2.3 | Favoritar pela estrela da capa | Loja, estrela na capa | passou |
| 2.3 | Botão direito abre as opções do jogo | Loja, botão direito ou Triângulo | passou |
| 2.3 | Detalhes: ficha; Remover pergunta e Cancelar não tira | Loja, detalhes do jogo | passou |
| 2.3 | Visualizar original abre o navegador | Loja, detalhes do jogo | passou |
| 2.7 | Baixar no PC por link: o arquivo chega igual | Loja, detalhes, Baixar no PC | passou |
| 2.7 | Baixados: abre a pasta e Ver na Loja | Downloads, Baixados | passou |
| 2.7 | Histórico mostra o que terminou | Downloads, Histórico | passou |
| 2.7 | Andamento: a barra anda, com velocidade, sem refazer a linha | Downloads, Em andamento | passou |
| 2.7 | Pausar para de baixar, guarda o pedaço e o foco fica no botão | Downloads, Em andamento | passou |
| 2.7 | Continuar retoma do ponto e termina igual | Downloads, Em andamento | passou |
| 2.7 | Cancelar tira da lista e apaga o pedaço | Downloads, Em andamento | passou |
| 2.7 | Link que sumiu: diz o que houve e o que fazer | Downloads, Em andamento | passou |
| 2.7 | Selecionar vários e baixar de uma vez | Loja, Filtros, Selecionar vários | passou |
| 2.7 | Compactado: baixa e extrai sozinho | Loja, Compactados | passou |
| 2.7 | ROM baixada vai para o PC | Loja, ROMs | passou |
| 2.7 | Torrent: baixa de um computador ao lado e termina igual | Downloads, Em andamento | passou |
| 2.7 | Arquivo apagado do PC aparece como faltando e baixa de novo | Downloads, Baixados | passou |
| 2.7 | Histórico: limpar | Downloads, Histórico | passou |
| 2.5 | Estante: setas andam, Favoritar e Detalhes | Jogos, Estante | passou |
| 2.5 | Todos: mostra, busca e ordena | Jogos, Todos | passou |
| 2.5 | ROMs: mostra, busca e ordena | Jogos, ROMs | passou |
| 2.5 | Games: mostra o que foi baixado; Abrir pasta | Jogos, Games | passou |
| 2.5 | ROM: ficha e Abrir pasta | Jogos, ROMs | passou |
| 2.5 | Favoritos: total e tirar pela estrela | Jogos, Favoritos | passou |
| 2.8 | Entrar pergunta; Cancelar não faz nada | Aba Emuladores | passou |
| 2.8 | Entrar ocupa a janela, sem cabeçalho e sem rodapé | Emuladores | passou |
| 2.8 | Filtro de consoles | Emuladores | passou |
| 2.8 | Abrir um console, buscar, Abrir pasta e voltar sem pergunta | Emuladores, console | passou |
| 2.8 | PS2: diz que falta a BIOS, abre a pasta dela e troca o controle | Emuladores, PS2 | passou |
| 2.8 | Procurar jogos no PC: acha, procura de novo, mostra não identificados, tira a pasta | Emuladores, Procurar jogos no PC | passou |
| 2.8 | Atualizar biblioteca acha um jogo copiado na pasta; Abrir pasta das ROMs | Emuladores | passou |
| 2.8 | Trocar a pasta das ROMs | Emuladores | passou |
| 2.8 | Créditos das fotos | Emuladores | passou |
| 2.8 | Saves na nuvem: Sincronizar agora | Emuladores | passou |
| 2.8 | Sair pergunta; Cancelar fica; Sair volta para onde estava | Emuladores, Sair do modo emulação | passou |
| 2.9 | Jogar abre em tela cheia e o jogo roda | Jogos ou Emuladores, Jogar | passou |
| 2.9 | A dica de como abrir o menu aparece ao começar | Jogo, ao abrir | passou |
| 2.9 | Esc abre o menu e o jogo para; Continuar volta | Jogo, Esc | passou |
| 2.9 | L3 e R3 juntos abrem o menu; um só não | Jogo, L3 e R3 | passou |
| 2.9 | Home e Select+Start também abrem | Jogo, Home ou Select+Start | passou |
| 2.9 | Salvar estado no espaço 2, com foto | Jogo, menu, Salvar estado | passou |
| 2.9 | Carregar estado volta no tempo | Jogo, menu, Carregar estado | passou |
| 2.9 | Vídeo: mudar o tamanho da imagem vale na hora | Jogo, menu, Vídeo | passou |
| 2.9 | Botões do controle: inverter Cruz e Bola e restaurar | Jogo, menu, Botões do controle | passou |
| 2.9 | Teclado: voltar às teclas padrão | Jogo, menu, Teclado | passou |
| 2.9 | Reiniciar recomeça o jogo | Jogo, menu, Reiniciar | passou |
| 2.9 | Botão do controle chega ao jogo | Jogo | passou |
| 2.9 | Sair grava a memória do cartucho e volta ao Lume | Jogo, menu, Sair | passou |
| 2.9 | Abrir de novo recupera a memória do cartucho | Jogo | passou |
| 2.9 | O save sobe para a conta | Emuladores, Saves na nuvem | passou |
| 2.10 | A sala mostra a mensagem de outra pessoa e a lista de gente | Comunidade | passou |
| 2.10 | Enviar mensagem com emoji | Comunidade, sala | passou |
| 2.10 | Reagir a uma mensagem | Comunidade, sala | passou |
| 2.10 | Apagar a própria mensagem | Comunidade, sala | passou |
| 2.10 | Criar sala e apagar a sala | Comunidade, Criar sala | passou |
| 2.10 | Conversa privada: ler, responder e voltar | Comunidade, conversa privada | passou |
| 2.10 | Bloquear e desbloquear | Comunidade, conversa privada | passou |
| 2.10 | Regras abrem | Comunidade, Regras | passou |
| 2.10 | Mensagem nova chega sozinha | Comunidade, sala | passou |
| 2.10 | Denunciar uma mensagem | Comunidade, sala | passou |
| 2.11 | Perfil: avatar, apelido e cor ficam na conta | Avatar, no alto à direita | passou |
| 2.11 | Moderação: resolver denúncia e ver as resolvidas | Comunidade, Moderação | passou |
| 2.11 | Moderação: silenciar, tirar da lista, banir e desbanir | Comunidade, Moderação | passou |
| 2.12 | Conectar e listar o PS4 | Aparelhos, FTP do PS4 | passou |
| 2.12 | Enviar arquivo e pasta inteira, iguais | Aparelhos, FTP do PS4 | passou |
| 2.12 | Baixar do PS4 | Aparelhos, FTP do PS4 | passou |
| 2.12 | No PS4: nova pasta | Aparelhos, FTP do PS4 | passou |
| 2.12 | No PS4: renomear | Aparelhos, FTP do PS4 | passou |
| 2.12 | No PS4: Mover para outra pasta | Aparelhos, FTP do PS4 | passou |
| 2.12 | No PS4: excluir com pergunta | Aparelhos, FTP do PS4 | passou |
| 2.12 | No PC: nova pasta, renomear e abrir no Windows | Aparelhos, FTP do PS4 | passou |
| 2.12 | Teclado na lista: Ctrl+A, letra, Enter entra, Backspace volta | Aparelhos, FTP do PS4 | passou |
| 2.12 | Ordenar por tamanho | Aparelhos, FTP do PS4 | passou |
| 2.12 | O envio aparece em Downloads | Downloads, Em andamento | passou |
| 2.12 | Endereço errado explica o problema | Aparelhos, FTP do PS4 | passou |
| 2.12 | Enviar ao PS4 um arquivo já baixado | Downloads, Baixados | passou |
| 2.12 | ‹ Aparelhos volta | Aparelhos, FTP do PS4 | passou |
| 2.13 | Procurar sem PS4 na rede avisa, sem travar | Aparelhos, Conectar PS4 | passou |
| 2.14 | Procurar acha e Autorizar mostra o mesmo código dos dois lados | Aparelhos, Conectar Bartop | passou |
| 2.14 | A imagem aparece | Aparelhos, Conectar Bartop | passou |
| 2.14 | O teclado vira controle do Bartop | Aparelhos, Conectar Bartop | passou |
| 2.14 | Som liga e desliga | Aparelhos, Conectar Bartop | passou |
| 2.14 | Tela cheia e volta | Aparelhos, Conectar Bartop | passou |
| 2.14 | Entrar em Emuladores avisa que a imagem vai parar; Cancelar mantém | Aparelhos, Conectar Bartop | passou |
| 2.14 | Encerrar a sessão | Aparelhos, Conectar Bartop | passou |
| 2.16 | Importar planilha CSV | Administração, Planilha | passou |
| 2.16 | Exportar o rascunho para planilha | Administração, Planilha | passou |
| 2.16 | Buscar, ordenar e limpar filtros | Administração | passou |
| 2.16 | Editar um link | Administração, Editar | passou |
| 2.16 | Juntar em um card com link de foto colado (defeito antigo) | Administração, Juntar em um card | passou |
| 2.16 | Publicar pergunta, grava no servidor e entra no histórico | Administração, Publicar para todos (servidor local) | passou |
| 2.16 | Remover selecionados com pergunta | Administração | passou |
| 2.16 | Recarregar do servidor traz o publicado de volta | Administração, Mais | passou |
| 2.16 | Zerar a Loja: Cancelar não mexe em nada | Administração, Mais | passou |
| 2.17 | Abre, filtra por origem e fecha | Ajustes, Catálogo e capas, Abrir Capas | passou |
| 2.7 | Enviar os extraídos ao PS4 | Downloads, Em andamento | passou |
| 2.4 | Mesmo jogo em um card só, com as opções de download separadas | Loja, detalhes do jogo | passou |
| 2.4 | Baixar só a atualização pela opção dela | Loja, detalhes do jogo | passou |
| 2.4 | Baixar pela lista de arquivos | Loja, detalhes do jogo | passou |
| 2.4 | "Enviar ao PS4" continua fora do painel, como antes | Loja, detalhes do jogo | passou |
| 2.4 | Remover um item tira da Loja | Loja, detalhes do jogo | passou |
| 2.8 | Emulador de PC: Jogar abre o programa escolhido com o jogo | Emuladores, console | passou |
| 2.8 | Escolher outro programa e voltar ao padrão | Emuladores, console | passou |
| 2.10 | Clicar numa pessoa da lista abre a conversa privada | Comunidade | passou |
| 2.10 | Tocar na reação de novo tira a reação | Comunidade | passou |
| 2.10 | Copiar o ID da conta, no perfil | Avatar, no alto à direita | passou |
| 2.12 | Cancelar tudo do FTP para os envios | Downloads, Em andamento | passou |
| 2.16 | Trazer a Loja atual para o rascunho | Administração, Planilha | passou |
| 2.16 | Mudar o tipo de vários de uma vez | Administração, seleção | passou |
| 2.16 | Mudar a Loja e o tipo numa linha | Administração | passou |
| 2.16 | Juntar dois e Separar | Administração, seleção | passou |
| 2.16 | Filtros de loja, situação e console | Administração | passou |
| 2.16 | Fontes de capa ficam guardadas | Administração, Capas | passou |
| 2.17 | Escolher uma imagem do PC como capa e remover a escolha | Ajustes, Catálogo e capas, Abrir Capas | passou |
| bp | Entrar sozinho quando um controle é ligado | Ajustes, Big Picture | passou |
| bp | Sempre abrir em Big Picture | Ajustes, Big Picture | passou |
| 2.3 | Busca sem resultado explica e volta ao limpar | Loja | passou |
| 2.12 | Substituir se já existir: desmarcado pula, marcado troca | Aparelhos, FTP do PS4 | passou |
| 2.12 | Excluir no PC pergunta e manda para a Lixeira | Aparelhos, FTP do PS4 | passou |
| 2.16 | Capa de uma linha: link recusado sem https, aceito com https, e tirar | Administração, Capa | passou |
| controle | Options entra no Big Picture: tela cheia e tudo maior | Big Picture no alto, Ajustes, Options ou F11 | passou |
| controle | R1 percorre as abas; em Emuladores pergunta e, com não, segue adiante | L1 e R1 | passou |
| controle | Share abre Aparelhos, Cruz entra, Bola volta | Share | passou |
| controle | Quadrado abre o teclado na tela: digitar, apagar e fechar | Quadrado | passou |
| controle | Triângulo abre as opções do jogo e Cruz escolhe | Triângulo | passou |
| controle | Sair do Big Picture pelo botão visível | Barra de baixo do Big Picture | passou |
| controle | F11 entra e sai | F11 | passou |
| emulacao | Um download continua durante a entrada e a saída, e a pergunta fala dele | Modo emulação, entrar e sair várias vezes | passou |
| emulacao | Dentro, a Loja sai da memória; na volta, mesma busca e rolagem | Modo emulação, entrar e sair várias vezes | passou |
| emulacao | Dez entradas e saídas sem crescer ouvintes, consultas nem memória | Modo emulação, entrar e sair várias vezes | passou |
| telas | Nenhum erro de script na janela principal | Todas as telas | passou |
| reabrir | Conta, tema, favoritos e pasta dos downloads continuam | Ajustes | passou |
| reabrir | Download interrompido ao fechar continua de onde parou | Downloads, Em andamento | passou |
| 2.16 | Zerar a Loja pergunta duas vezes e publica vazio (servidor local) | Administração, Mais | passou |
| 2.10 | Conta nova vê as regras antes; aceitar abre as salas | Comunidade | passou |
| 2.10 | Conta comum não vê Administração nem Moderação | Alto da tela | passou |
| 2.10 | Conta banida vê o aviso e o motivo | Comunidade | passou |
| 2.10 | Entrar com outra conta de volta | Tela de entrada | passou |

## Para o dono experimentar

Precisa de aparelho, programa, conta ou internet de verdade.

| Função | Onde fica | Por que não deu aqui |
|---|---|---|
| Aviso de atualização pronta e Reiniciar e atualizar | Cabeçalho | precisa de um aviso assinado com a chave de publicação, que o teste não pode usar; o aspecto foi conferido nas telas simuladas |
| Login no Internet Archive | Ajustes, Internet Archive | abre o site deles e pede uma conta de verdade |
| Jogar em PS2, PS3, Wii, Xbox e outros emuladores de PC | Emuladores, console | precisam dos programas, de BIOS ou firmware e de jogos de verdade |
| Filtros de imagem, resolução interna e abertura do console | Jogo, menu, Vídeo | dependem de placa de vídeo, núcleos 3D e BIOS de verdade |
| Trocar teclas (painel do EmulatorJS) | Jogo, menu, Teclado | o painel é do EmulatorJS e pede apertar teclas nele; falta experimentar à mão |
| Arrastar arquivos do Explorador do Windows | Aparelhos, FTP do PS4 | depende do arrastar do Windows; falta experimentar à mão |
| Imagem, som e controle do PS4 | Aparelhos, Conectar PS4 | precisa de um PS4 de verdade |
| Varrer links e procurar capas na internet | Administração, Varredura e Capas | consultam sites de verdade; a lógica tem testes próprios (test-admin-catalogo, test-capas-dono) |

## Modo emulação medido

Máquina do GitHub, sem placa de vídeo, com 1.400 itens inventados na Loja. Memória em MB.

| Momento | App todo | Janela | Script | Peças na tela | Ouvintes | Processador % | Consultas ligadas |
|---|---|---|---|---|---|---|---|
| Antes de entrar | 551 | 291 | 6.7 | 34346 | 1015 | 7.4 | 3 |
| Dentro, 1ª vez | 519 | 289 | 6.7 | 29215 | 365 | 6.1 | 0 |
| Dentro, 10ª vez | 553 | 338 | 6.8 | 29215 | 383 | 6.1 | 0 |
| Depois de sair, 1ª vez | 512 | 285 | 6.8 | 32145 | 966 | 8.1 | 3 |
| Depois de sair, 10ª vez | 545 | 333 | 6.8 | 32145 | 984 | 6.9 | 3 |

Tempo para sair, com a tela pronta: 260 a 281 ms.
