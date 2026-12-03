# Lume Games PS4 — contrato de compatibilidade

Este arquivo é uma lista de comportamentos protegidos. Alterações futuras,
inclusive as feitas por outras sessões ou ferramentas, devem preservar estes
itens. Se uma mudança precisar alterar um deles, ela deve ser explicitamente
aprovada e testada no PS4 antes de gerar um novo PKG.

## Interface

- A ordem das abas é `Loja`, `Games`, `ROMs`, `Downloads`, `Emuladores` e
  `Configurações` (pedido do usuário na 2.3.0).
- O cabeçalho é fixo: só L1/R1 trocam de aba. O direcional nunca sobe até o
  cabeçalho, e Options/Bola não trocam de aba (exceção: Bola nos cards do
  modo emulador volta para a Loja). O foco não pode ficar preso na grade.
- Loja, Games e ROMs têm a fileira de seções/ordenação em cima (direcional
  para cima) e a barra A–Z na lateral: L2/R2 pulam de letra. Desde 2.4.0 (pedido do
  usuário, igual ao desktop 2.5.0) a Loja tem só as seções Jogos, Homebrew e emuladores
  e ROMs, sem Home, e abre em Jogos. Jogos e ROMs têm a fileira "Console" sempre à
  mostra; Homebrew e emuladores não tem filtro de console.
- O e-mail da conta não aparece na tela: o cabeçalho mostra o avatar e Configurações
  mostra o apelido (2.4.0).
- A busca (Quadrado) usa o teclado desenhado pelo Lume e filtra enquanto digita.
- A interface é legível em framebuffer 1920x1080 e não pode voltar a usar o
  layout gigante que corta o rodapé em TVs com overscan.
- Games mostra conteúdo instalado; ROMs mostra a biblioteca de ROMs baixadas;
  o catálogo de ROMs fica na Loja pelo filtro `ROMs`.
- Os contadores do topo representam os itens reais: biblioteca instalada,
  consoles/emuladores disponíveis e downloads ativos.

## Catálogo e fontes

- Desde 2.3.10, a Loja oferece `Fonte: Todas / Archive / Fast / Outras`.
  A fonte combina com tipo e busca, sem alterar fila, URLs ou arquivos.
  Cruz confirma os chips da Loja, para atravessá-los até Fonte sem trocar o tipo.

- As fontes padrão de jogos, DLC, demos, homebrew, emuladores, temas e ROMs
  devem ser preservadas quando uma versão completa é gerada.
- URLs de jogos e ROMs não podem ser substituídas por links de teste ou
  removidas silenciosamente.
- Itens duplicados devem continuar sendo deduplicados pela identidade do
  pacote; DLC pode aparecer como card separado quando tiver identidade própria.

## Downloads

- PKGs vão para `/user/data/pkg` (com fallback `/data/pkg`); ROMs vão para
  `/data/lume/roms/<console>`.
- Downloads usam `.part`, Range e histórico em `/data/lume-retro/downloads.txt`.
- Quedas transitórias mantêm o parcial e tentam novamente; cancelar remove o
  item/parcial somente quando o usuário confirma a ação.
- Atualização do aplicativo não deve apagar histórico, `.part`, ROMs, PKGs ou
  capas existentes.

## Capas e memória

- Capas válidas ficam em `/data/lume-retro/covers` e não são baixadas de novo.
- Só a janela visível e algumas fileiras à frente são decodificadas em RAM.
- Capas que saem da janela são liberadas; o cache em disco permanece intacto.
- A fila temporária de sincronização é liberada quando termina.
- Antes de abrir um emulador, a sincronização pausa e as imagens do catálogo
  são liberadas para deixar RAM contígua ao jogo.
- (2.4.1) Se o PKG trouxer `assets/misc/capas.pak`, as capas dele valem antes do download e não são baixadas de novo. Capas já baixadas em `covers` e o cache `covers-mini` continuam intactos.
- (2.3.7) A leitura e descompressão das capas acontece na thread `lume-capas`,
  nunca no laço que lê o controle. `covers-mini` guarda só pôsteres derivados
  (pode ser apagada; não substitui `covers`).

## Emuladores e execução

- Os cores e pastas de console existentes não podem ser removidos ao atualizar
  o catálogo.
- ROMs devem continuar sendo direcionadas ao console correto e aparecer na
  biblioteca depois que o download termina.
- Falhas de rede, login ou arquivo devem aparecer com uma mensagem útil; um
  erro de uma fonte não pode derrubar o aplicativo inteiro.

## Validação obrigatória por versão

1. Compilar com OpenOrbis sem reutilizar um `eboot.bin` antigo quando a
   compilação falhar.
2. Rodar `check-pkg.mjs` e `PkgTool.Core pkg_validate --verbose`.
3. Conferir Content ID `IV0000-LUME00003_00-LUMERETRO0000000`, título `Lume
   Games`, ícone e `APP_VER`.
4. Testar no PS4: abertura, abas, filtro de ROMs, download/retomada,
   biblioteca, emulador e retorno ao aplicativo.
5. Só depois publicar o manifesto de atualização.

## Base atual

A base funcional completa mais recente é a **1.9.7**, gerada no pacote
`Lume-Games-PS4-1.9.7-CompleteMemory.pkg`. A versão temporária sem jogos/ROMs
foi apenas um build de diagnóstico e não deve substituir a base completa.
