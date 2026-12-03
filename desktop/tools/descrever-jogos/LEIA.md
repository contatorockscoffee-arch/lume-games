# Descrições curtas da Loja (Lume Homebrew 2.7.0)

Não precisa de chave de API nem de pagamento. Quem busca é o próprio app, na **Wikipédia**.

## O que o app faz sozinho

Com o Lume aberto, em segundo plano e sem travar nada, para cada jogo/ROM da Loja que ainda não tem descrição:

1. Procura o artigo na **Wikipédia em português**. O título do artigo tem que ser o nome do jogo (número igual: "Sonic 3" não pega o "Sonic 2")
   e o texto tem que falar de jogo. Usa 1 ou 2 frases, até ~200 caracteres.
2. Se só houver na Wikipédia em **inglês**, guarda o texto em `traduzir.json` (veja abaixo) para ser traduzido.
3. Se não houver fonte confiável, **deixa em branco** (e só tenta de novo depois de 30 dias).

No painel do jogo aparece **"Fonte: Wikipédia"** (link para o artigo; texto sob licença CC BY-SA 4.0). A URL fica guardada no cache.

Cuidados com a Wikipédia (2.8.0): User-Agent no padrão da Wikimedia (versão + URL pública do projeto, sem dados pessoais) também em `Api-User-Agent`; consulta por **título em lote** (até 10 jogos por pedido, seguindo redirecionamentos) e a busca por texto só no fim, 1 por jogo, só em português;
quando ela pede para esperar (429), o app espera o `Retry-After` (mínimo 60 s), continua do mesmo ponto e, depois de 3 limites seguidos, passa de 1,1 s para 2,5 s entre pedidos. A pausa fica gravada: se fechar e abrir o app, a espera continua e a rodada retoma sozinha.
Só o **nome limpo** do item e o console vão na busca. No log do app só aparecem contagens. Em Configurações › Capas aparece o andamento: prontas, aguardando tradução, sem fonte, feitas/total, ritmo e "volta em N min"; há "Buscar descrições agora" (e "Parar") e "Abrir pasta das descrições".

## Traduzindo os que só existem em inglês (Claude Code)

Pasta: `%APPDATA%\Lume Homebrew\cache\loja-info`

- `traduzir.json`: `{"itens":[{"chave","nome","console","en","url"}]}`
- Você abre o **Claude Code** (plano Max, sem chave) nessa pasta e pede, por exemplo:
  > Leia traduzir.json. Para cada item, escreva em português do Brasil uma descrição de 1 a 2 frases (até 200 caracteres) com base só no texto
  > em `en`, sem inventar nada. Grave `traduzidas.json` no formato `{"<chave>": "texto em português"}`.
- O Lume incorpora `traduzidas.json` sozinho na próxima vez que abrir ou ao clicar em "Buscar descrições agora": a descrição entra com a fonte e a
  marca "traduzido do inglês", e o item sai de `traduzir.json`. O arquivo usado é renomeado para `traduzidas-incorporadas-AAAA-MM-DD.json`.
- Textos com menos de 15 ou mais de 240 caracteres, ou de chaves que não estão em `traduzir.json`, são ignorados.

Arquivos da pasta: `descricoes.json` (prontas, com fonte e URL), `traduzir.json` (aguardando tradução), `semdescricao.json` (sem fonte, não repete por 30 dias).
