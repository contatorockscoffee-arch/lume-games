# Lume

Este repositório é a **única fonte** do Lume. Tudo é gerado e publicado pelo GitHub Actions; nenhum PC precisa compilar nada.

**Vai continuar o trabalho?** Leia o [GUIA.md](GUIA.md) e as regras em [AGENTS.md](AGENTS.md).

| Pasta | O que é | Como vai ao ar |
|---|---|---|
| `ps4/` | Lume Games para PS4 (código nativo, assets, scripts de build) | workflow **PS4 - gerar e publicar** |
| `desktop/` | Lume Homebrew para Windows (Electron) | workflow **Desktop - gerar e publicar** |
| `linux/` | Lume Bartop: Linux que liga direto no Lume (usa o código de `ps4/SDL2`) | workflow **Bartop - publicar** |
| `cloud/` | servidor `lume-api` (Railway, deploy automático do `main`) | push no `main` |
| `catalogs/ps4/` | feeds verificados (Archive e Torrent) que o PS4 baixa do `main` | push no `main` |

## Lançar uma versão (fluxo único)

**PS4** — sempre o PKG **completo** (nunca patch):

1. GitHub > **Actions** > **PS4 - gerar e publicar** > **Run workflow** (branch `main`).
2. Preencha a versão nova (ex.: `2.4.4`) e as notas.
3. Deixe **publicar** marcado para ir direto para a atualização online, ou desmarque para só gerar:
   o PKG assinado fica em **Artifacts** da execução para instalar e testar no console; depois rode de novo com a mesma versão e **publicar** marcado.

O workflow aplica a versão (`ps4/SDL2/lume_core.h` e `PKG_VERSION` do `build.bat`), compila com o kit (`kit-ps4-1`), valida o PKG, assina o manifesto,
cria a release `ps4-v<versão>` e grava a versão no `main`. O `lume-api` anuncia a release mais nova e o PS4 se atualiza ao abrir o app.

**Desktop**:

1. GitHub > **Actions** > **Desktop - gerar e publicar** > **Run workflow** (branch `main`).
2. Versão nova (ex.: `2.9.1`) e notas; **publicar** marcado ou não (sem publicar, o instalador fica em **Artifacts**).

O workflow roda os testes, gera instalador e portátil com o kit (`kit-desktop-1`), confere que todo arquivo do app está dentro do pacote,
assina o manifesto, cria `desktop-v<versão>`, atualiza o canal `desktop-latest` (que o app lê ao abrir) e grava a versão no `main`.

**Bartop**: monte a imagem, teste no aparelho e rode **Bartop - publicar** com o número da execução dela (passo a passo no [GUIA.md](GUIA.md)).

## Regras

- **Assinatura:** as duas plataformas usam a mesma chave (ECDSA P-256), guardada só no segredo `LUME_SIGNING_KEY` do repositório.
  A chave pública está embutida nos apps (`ps4/SDL2/lume_update_key.h` e `desktop/app-updater.js`). Nunca gere uma chave nova:
  quem já tem o app deixaria de receber atualizações.
- **Kits:** `kit-ps4-1` (OpenOrbis PS4 Toolchain + núcleos dos emuladores já compilados) e `kit-desktop-1`
  (emuladores de PC, 7-Zip, Remote Play, código-fonte do chiaki-ng) são releases fixas usadas só pelos workflows. Para trocar o
  conteúdo de um kit, publique `kit-…-2` e atualize o nome no workflow.
- **No máximo 2 versões de cada app** (a atual e a anterior). As mais antigas são apagadas sozinhas depois de cada publicação e toda segunda-feira (workflow **Limpeza de versões antigas**). `desktop-latest` e os kits nunca são apagados.
- Versão do PS4: `X.Y.Z` com um dígito em `Y` e `Z` (o `APP_VER` do PKG é `XX.YZ`).
