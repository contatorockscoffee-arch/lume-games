# Limpeza do Lume Desktop

O que estava morto, repetido ou quebrado (seções 0 e 6 do [inventário](inventario-desktop.md)) e o que foi feito.
Prova "sem referência": busca do nome em `desktop/app`, `desktop/*.js` e `package.json` sem nenhum resultado, e o app aberto no teste real sem erro de script.

## Consertado

| Item | Motivo | Prova |
|---|---|---|
| Juntar em um card com link de foto colado | expressão sem as barras invertidas dava erro | `test-defeitos-tela.js` falha no código antigo e passa no novo |
| "Extrair sozinho" (`#autoExtract`) | só gravava ao fechar uma janela que não abria | idem |
| Chave do TheGamesDB (`#gamesKey`) | idem | idem |
| PC não dormir durante o download (`queueActivity`) | o app nunca avisava o Windows | idem |
| Pasta das ROMs em Emuladores (`#retroRoot`) | ninguém escrevia nela | aparece na tela de Emuladores |
| Filtros de conteúdo, "emula" e jogos em partes | ficavam em uma caixa que não abria | Loja, Filtros |
| Situação do Internet Archive e das capas | podia ficar velha | é lida de novo ao entrar em Ajustes |
| Relógio do Bartop | continuava rodando fora da tela dele | para ao sair da tela |
| "Visualizar original" | aparecia sem página para abrir | só aparece quando há endereço |
| Baixar no PC pelo painel (`refreshDownloadOption`) | já vinha consertado na base desta reforma | `test-baixar-2913.js` e o download no teste real |

## Juntado

| Item | Ficou em |
|---|---|
| Três formulários de login (`#loginGate`, `#cloudDialog`, `#accountInvite`) | tela de entrada |
| Ligar um aparelho por código, que só existia em `#cloudDialog` | Ajustes, Conta Lume; também em Aparelhos |
| Dois gerenciadores de FTP | Aparelhos, FTP do PS4, agora com "Mover" |
| Quatro áreas de andamento (torrents, fila, cartão de transferência, FTP) | Downloads, uma lista só |
| Janela de configurações escondida (`#settingsDialog`) | Ajustes |
| `density.css`, `shell.css` e temas empilhados | `styles.css`, com as cores em `retro/tema.css` |
| Ordem e categoria escondidas (`#catalogOrder`, `#catalogCategory`) | Loja, Filtros |

## Retirado

Sem entrada na tela e sem leitor. Marcação, script, CSS, método do preload e tratador saíram juntos; prova "sem referência".

- Tela: abertura antiga da Loja (hero), `#learnMore`, `#helpDialog`, `#backToCatalog`, `#toggleFilters`, `#catalogOptions`, `#refreshTorrentQueue` (a lista se atualiza sozinha), atalho `#adminCatalogoAbrir` na Loja (há a aba Administração), primeira versão de `openDetails`.
- Arquivos: `ftp-ui.js`, `ftp-explorer.js`.
- Preload e main: `ftpList`, `ftpEdit`, `ftpUploadLocal`, `ftpDownloadLocal`, `updateDownload`, `chiakiLaunch`, `accountInviteAuto`.

## Mantido, na dúvida

| Item | Por quê |
|---|---|
| Fontes do catálogo (`#sourceList` e vizinhos), `#importDialog`, `#catalogPlatform` | o catálogo lê esses campos ao abrir; é área da outra frente |
| `lojaCoversCancel` no preload | sem uso na tela, mas faz parte da busca de capas |
| `lumeCovers.sync`, `#coverTrack`, `#stopCovers` | usados pela busca de capas do dono |
| "Enviar ao PS4" no painel do jogo | já era escondido de propósito; continua escondido |

Dados do usuário, chaves do `localStorage`, formatos de arquivo, planilhas e o que `capas.yml` usa não foram mexidos.

Testes antigos que abrem o Electron e nunca rodaram no workflow (`test-cloud-app`, `test-conta`, `test-ftp-aba`, `test-moderacao-260`, `test-perfil-250`,
`test-retro`, `test-loja-270`, `test-owner-280`, `test-dono-conta-290` e outros) foram feitos para a tela antiga. Ficam guardados; quem confere a tela agora é `desktop/test/real`.
