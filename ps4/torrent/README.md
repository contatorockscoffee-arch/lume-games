# Backend torrent nativo do Lume — 2.4.1

Núcleo BitTorrent em C++17 para o Lume no PS4, derivado do `angeloINTJ/ps4-torrent` (MIT, ver `LICENSE.ps4-torrent`). Não contém nenhum link, magnet ou catálogo: só o mecanismo.

## O que entrou na 2.4.1

| Recurso | Arquivos |
|---|---|
| Magnet (`xt=urn:btih` hex/base32, `dn`, `tr`, `x.pe`, `xl`) | `magnet.*` |
| Metadados a partir do magnet (BEP-9 sobre BEP-10), verificados por SHA-1 | `metadata_fetch.*`, `metainfo.*` |
| Trackers HTTP e **UDP (BEP-15)**, consultados em paralelo | `tracker.*` |
| **DHT (BEP-5)** cliente somente-leitura (BEP-43), nós salvos entre sessões | `dht.*` |
| Peers também por mensagem `PORT` e dicas `x.pe` | `session.cpp` |
| Retomada real: `.resume` + reverificação SHA-1 do que já está no disco | `piece_manager.*` |
| Pausar (mantém tudo) e cancelar (opcionalmente apaga arquivos) | `session.*`, ponte C |
| Gravação direta em `/data/lume2/downloads` (padrão) | `lume_torrent_bridge.hpp` |

Proteções: nomes/caminhos vindos de peers com `..`, `/` ou vazios são recusados; limites de tamanho para metadados (32 MiB), peça (64 MiB), aninhamento bencode e número de arquivos; só blocos inteiros e alinhados são aceitos; erro de disco (cheio, USB removido) vira falha explícita, nunca "concluído" falso.

## Estado em disco

`<save_dir>/.lume-torrent/` guarda `<infohash>.torrent` (metadados já baixados — retomar um magnet não precisa buscá-los de novo), `<infohash>.resume` e `dht-nodes.bin`.

## Contrato com o app (ponte C)

```c
lume_torrent_start(source, save_dir);   // magnet:?… ou caminho .torrent; save_dir NULL → /data/lume2/downloads
lume_torrent_pause();                   // retomar = chamar start de novo com a mesma fonte
lume_torrent_cancel(delete_files);
lume_torrent_get_status(&st);           // state, progress, bytes, peers, peers_known, seeders, leechers, speed, name, note
lume_torrent_check_magnet(uri, err, n); // validação para a UI
```

Estados: `RESOLVING` (procurando metadados) → `CHECKING` → `DOWNLOADING` → `DONE`; ou `PAUSED`, `FAILED` (motivo em `note`), `CANCELLED`. `bytes_total` é 0 até os metadados chegarem.

## Build e testes

```sh
make test       # Linux/WSL: e2e original + suíte nova (magnet/UDP/DHT/BEP-9/retomada), offline em 127.0.0.1
bash build-check.sh  # warnings clang/g++ + ThreadSanitizer
make ps4-lib    # com OO_PS4_TOOLCHAIN → build/ps4/liblumetorrent.a
```

## Limitações conhecidas

- Sem TLS: trackers `https://` são ignorados (UDP e HTTP funcionam).
- Só baixa (não aceita conexões de entrada nem semeia); por isso o DHT é somente-leitura.
- Magnets apenas v2 (`btmh`) não são suportados.
- Sem arquivo `.resume`, mas com arquivos já existentes, é feita reverificação completa (lenta em arquivos grandes).

## Verificação (02/12/2026, Ubuntu no WSL2, clang 21 e g++ 15)

- `make test-e2e`: suíte original — passou (clang e g++).
- `make test-magnet`: suíte nova com AddressSanitizer + UBSan — 10/10 passaram.
- ThreadSanitizer na suíte nova: 0 corridas.
- Warnings: 0 no código do backend.

Ainda não verificado: build com OpenOrbis e execução no PS4 real.
