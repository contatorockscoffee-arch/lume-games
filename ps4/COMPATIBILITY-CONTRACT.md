# Lume Games PS4 — contrato de compatibilidade

Este arquivo é uma lista de comportamentos protegidos. Alterações futuras,
inclusive as feitas por outras sessões ou ferramentas, devem preservar estes
itens. Se uma mudança precisar alterar um deles, ela deve ser explicitamente
aprovada e testada no PS4 antes de gerar um novo PKG.

## Interface

- A ordem das abas é `Jogos`, `Loja`, `Emuladores`, `Downloads` e `Ajustes`; no
  Bartop há também `Comunidade`, antes de `Ajustes` (reforma visual aprovada pelo
  dono em dezembro de 2026). O app abre em `Jogos`.
- O cabeçalho é fixo: só L1/R1 trocam de aba. O direcional nunca sobe até o
  cabeçalho, e Options/Bola não trocam de aba. O foco não pode ficar preso na grade.
- Jogos, Loja e os jogos de um console pulam de letra com L2/R2; na grade, a barra A–Z
  fica na lateral. A fileira de consoles fica sempre à mostra (direcional para cima).
  Options abre Filtros (ordem, tipo, console, jeito de ver e tamanho).
- No PS4 a Loja tem as seções Jogos, Compactados, Homebrew e emuladores e ROMs, e abre em
  Jogos. Compactados e Homebrew e emuladores não têm filtro de console.
- A estante é só para escolher jogos. Downloads é uma lista, Emuladores é uma grade de
  consoles e Ajustes é uma lista que rola.
- O e-mail da conta não aparece na tela: o cabeçalho mostra o avatar e Ajustes
  mostra o apelido (2.4.0).
- A busca (Quadrado) usa o teclado desenhado pelo Lume e filtra enquanto digita.
- A interface é legível em framebuffer 1920x1080 e não pode voltar a usar o
  layout gigante que corta o rodapé em TVs com overscan.
- Jogos reúne tudo que já dá para abrir: ROMs baixadas e o que veio da Loja. O
  catálogo de ROMs fica na Loja, na seção `ROMs` (no Bartop, a Loja inteira).
- Os contadores são números reais: jogos em cada lista, jogos de cada console e, na
  aba Downloads, os que estão em andamento.
- Reiniciar e Sair, no menu durante o jogo, pedem confirmação, e o foco começa em Cancelar.

## Catálogo e fontes

- A fonte de cada opção aparece nos detalhes do jogo (o antigo filtro `Fonte` já não existia).
  Cruz confirma o console na fileira; andar por ela não troca a lista.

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
