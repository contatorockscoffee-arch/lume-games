# Regras para qualquer assistente (Claude, ChatGPT, Codex…) que mexer no Lume

1. **Este repositório (`main`) é a única fonte.** Não existe cópia local "oficial"; não compile nem publique a partir de outra pasta.
2. **Lançar versão = só pelos workflows** `PS4 - gerar e publicar` e `Desktop - gerar e publicar` (Actions > Run workflow).
   Nunca rode `electron-builder`, `build.bat` ou scripts de publicação na mão para publicar. Para testar, rode o workflow com **publicar** desmarcado.
3. **PS4 é sempre PKG completo.** Nada de patch.
4. **Chave de assinatura:** só no segredo `LUME_SIGNING_KEY`. Nunca leia, copie, gere ou troque a chave; a pública está embutida nos apps.
5. **No máximo 2 versões de cada app** ficam no GitHub; a limpeza é automática (`.github/scripts/limpar-versoes.sh`). Nunca apague `desktop-latest` nem `kit-ps4-*` / `kit-desktop-*`.
6. **Catálogos do usuário:** não abra, liste nem conte o conteúdo de `catalogs/` nem dos catálogos do app; trabalhe só no código e com dados sintéticos.
7. Mudança de código vai por PR para o `main`; o `cloud/` faz deploy automático no Railway ao entrar no `main`.
