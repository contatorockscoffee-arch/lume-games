# Catálogo e capas: um lugar só

Decisão de 8/12/2026. O catálogo de cada pessoa fica **na conta Lume dela**. O Desktop é onde se edita; o outro PC, o PS4 e o
Bartop ligados à mesma conta recebem a mesma lista. Nada pessoal vai dentro dos aplicativos nem para o repositório público.

## Por que não chegava
- Só "Publicar para todos" enviava algo. Fontes, edições, remoções, favoritos e capas escolhidas ficavam naquele PC.
- O Desktop guardava a lista no `localStorage` (cerca de 5 milhões de letras). Lista maior falhava ao gravar, e a versão nova já estava
  marcada como aplicada: na abertura seguinte voltava a lista velha, para sempre.
- Capa que falhava (403, 429, 5xx, tempo esgotado) era pedida de novo a cada abertura; versão nova do catálogo apagava as marcas de "já procurei".
- O PS4 só mostrava a lista nova na segunda abertura; itens sumiam sem aviso na conversão; o pacote de capas vencia a capa escolhida.

## Regras
1. **Uma fonte da verdade:** o catálogo da conta, com número de versão. Cada aparelho guarda uma cópia inteira para usar sem internet.
2. **Enviar sozinho e por botão:** mudou no Desktop, envia em seguida. "Enviar para meus aparelhos" força o envio e mostra, por aparelho, qual versão
   ele já recebeu.
3. **Gravar tudo ou nada:** baixa para arquivo temporário, confere, troca, e só então marca a versão.
4. **Nada some calado:** item que um aparelho não abre continua na lista e aparece num resumo "não vai para o PS4/Bartop, por quê".
5. **Dois PCs editando:** junta o que não se choca; no choque vale o mais novo e o outro fica no histórico. Nunca perder edição.
6. **Capa escolhida pela pessoa vence sempre,** nos três aplicativos, e vai junto na conta.
7. **Capa é baixada uma vez.** Falha também fica anotada em disco, com espera crescente. Versão nova do catálogo não apaga nem refaz busca.
8. "Publicar para todos", planilha (CSV), listas por link, fontes, exportar e importar continuam funcionando.
9. Nunca apagar o que já está guardado: a migração copia, confere e deixa a cópia antiga como reserva.
