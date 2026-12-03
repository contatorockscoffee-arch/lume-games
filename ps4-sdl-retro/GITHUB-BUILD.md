# Lume Games PS4 — base 2.4.3 migrada para o GitHub

Este diretório é a fonte versionada da base que gerou o PS4 2.4.3. A cópia inclui
o cliente SDL2, a ponte nativa de torrent (magnet, BEP-9, trackers HTTP/UDP e
DHT somente leitura), a fila de downloads e os scripts de publicação.

## Catálogos versionados

- `catalogs/ps4/archive-funcionando.metadata.json`: 802 itens Archive verificados.
- `catalogs/ps4/torrent-verificado.metadata.json`: catálogo de magnets verificados,
  com 769 hashes ativos e os itens removidos preservados apenas nas contagens.

Os catálogos são dados de organização e consulta. O cliente só deve baixar
conteúdo que o usuário tenha autorização para acessar.

## Build reproduzível

O PKG completo precisa ser gerado em um runner que tenha o OpenOrbis PS4 Toolchain
e as bibliotecas SDL2/BearSSL/cores disponíveis. A chave privada de assinatura
fica exclusivamente no segredo do ambiente de publicação; ela não é armazenada
neste repositório.

Na máquina/runner configurado, o comando é executado a partir de `SDL2`:

```bat
call .\build.bat x64\Release lume ..
```

Depois do teste do PKG, o manifesto assinado deve ser publicado pelo script
`tools/release/publicar-ps4.mjs`. A tag de release só deve ser criada quando o
PKG e o manifesto passarem pela validação.

