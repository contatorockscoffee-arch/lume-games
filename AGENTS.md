# Regras para qualquer assistente (Claude, ChatGPT, Codex…) que mexer no Lume

**Comece pelo [GUIA.md](GUIA.md):** onde está cada coisa, como montar, testar e publicar, problemas já resolvidos e o que está em aberto.
`AGENTS.md` e `CLAUDE.md` têm o mesmo texto: mudou um, mude o outro. Publicou ou resolveu algo, atualize o guia.

1. **Este repositório (`main`) é a única fonte.** Não existe cópia local "oficial"; não compile nem publique a partir de outra pasta.
2. **Lançar versão = só pelos workflows** `PS4 - gerar e publicar` e `Desktop - gerar e publicar` (Actions > Run workflow).
   O Bartop sai pelo `Bartop - publicar`, que assina a imagem já testada (não compila de novo).
   Nunca rode `electron-builder`, `build.bat` ou scripts de publicação na mão para publicar. Para testar, rode o workflow com **publicar** desmarcado.
3. **PS4 é sempre PKG completo.** Nada de patch.
4. **Chave de assinatura:** só no segredo `LUME_SIGNING_KEY`. Nunca leia, copie, gere ou troque a chave; a pública está embutida nos apps.
5. **Só 1 versão de cada app (a mais nova)** fica no GitHub; a limpeza é automática (`.github/scripts/limpar-versoes.sh`). Nunca apague `desktop-latest`, `capas` nem `kit-ps4-*` / `kit-desktop-*`.
6. **Catálogos do usuário:** não abra, liste nem conte o conteúdo de `catalogs/` nem dos catálogos do app; trabalhe só no código e com dados sintéticos.
7. Mudança de código vai por PR para o `main`; o `cloud/` faz deploy automático no Railway ao entrar no `main`.

## Como trabalhar (o que deu errado na 2.9.2 e não pode se repetir)

Na 2.9.2 do desktop, o commit "Remove cards without downloadable content" dizia filtrar cards sem link, apagar itens velhos
e forçar nova sincronização. **O código não fazia nada disso**: só acrescentou uma linha que usava `CATALOG_SYNC_VERSION`,
um nome que não existia. Resultado: `ReferenceError` ao abrir o app, as fontes padrão pararam de ser registradas e
sincronizadas, e a versão foi publicada assim, sem teste e direto no `main`. A 2.9.3 corrigiu.

8. **A mensagem do commit tem que bater com o diff.** Antes de commitar, leia o `git diff` inteiro e confira que cada
   coisa que a mensagem promete está lá.
9. **Toda correção vem com teste que falha antes e passa depois**, com dados inventados (Jogo Teste, CUSA9xxxx,
   example.com, magnet 000…). Rode o teste contra o código antigo e veja falhar. Se mexer em código do app que roda
   ao abrir (ex.: `desktop/app/catalog-sources.js`), o teste precisa carregar esse arquivo de verdade; veja
   `desktop/test/test-loja-limpa-293.js`, que roda o arquivo num ambiente simulado, sem Electron.
10. **Teste novo entra no workflow** (passo "Testes" de `.github/workflows/desktop.yml`), senão ele nunca roda.
11. **Antes de publicar:** rode o workflow com *publicar* desmarcado, abra o instalador do Artifacts e confira a tela
    que você mudou. Publicar só com o OK do usuário.
12. **Na dúvida sobre o formato de um catálogo, leia o código que o gera** (`desktop/tools/prepare-lume-catalogs.mjs`),
    nunca o catálogo (regra 6).

### Regras da Loja do desktop (2.9.3)
- Só vira card o item com pelo menos um link de download: magnet com `btih`, URL http(s), ou arquivo de item do
  Internet Archive. A regra fica em `lumeAgrupamento.temLink` (`desktop/app/agrupamento-codigo.js`), e
  `gitCatalog.isLegacyPlaceholder` usa essa regra para a Loja, as contagens e o agrupamento.
- Sincronizar uma fonte **substitui** tudo o que veio dela antes; item velho não fica para trás.
- Um card por jogo, com a mesma regra do PS4: código do título (CUSA/SLUS…) + console. Sem código, vale o nome, e a
  região entre ()/[] é ignorada (`semRegiao`).
- Mudou a regra de limpeza? Suba `CATALOG_SYNC_VERSION` em `catalog-sources.js`: na abertura seguinte o app limpa
  a lista guardada e consulta de novo as fontes padrão.

### Capas (2.9.4)
- O pacote de capas sai do workflow **Capas - atualizar pacote** (`.github/workflows/capas.yml`, toda segunda ou na hora),
  que roda o app desktop escondido (`electron . --gerar-capas-ci`) com a mesma busca do modo dono:
  PlayStation Store (CUSA) → libretro-thumbnails → Wikipédia → capa gerada.
- 3.1.3: entre o libretro e a Wikipédia entram IGDB, SteamGridDB e ScreenScraper (`desktop/capas-extras.js`), só quando a conta
  existe: segredos `LUME_IGDB_ID`, `LUME_IGDB_SECRET`, `LUME_STEAMGRIDDB_KEY`, `LUME_SS_DEVID`, `LUME_SS_DEVPASS`, `LUME_SS_USER`, `LUME_SS_PASS`
  no workflow, ou Ajustes > Catálogo e capas no app do dono. Sem conta, a fonte é pulada. A conta nunca vai para log, banco ou pacote.
- O resultado fica na release **`capas`** (nunca apague): `capas-desktop.tar`, `capas.pak` e `banco-capas.tar`
  (banco do dono; a rodada seguinte só busca o que falta). Os workflows do desktop e do PS4 baixam dali antes de compilar.
- O relatório dos itens sem capa encontrada (`sem-capa.txt`) fica no Artifacts da execução. Não leia nem conte (regra 6).
- 2.9.10: a capa que já está no catálogo também entra no pacote, com a chave `url/<hash do endereço>`. PC, PS4 e Bartop procuram pelo
  nome e depois pelo endereço. O que ainda não está no pacote é baixado **uma vez** e fica guardado (`desktop/capas-guardadas.js`;
  `covers/` no PS4 e no Bartop). Na tela do desktop, capa da internet sempre passa por `capaLocal()`, nunca direto no `src`.
