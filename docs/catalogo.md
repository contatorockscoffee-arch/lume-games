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
   A lista que o dono já tem é a **base** da conta: o Desktop dele a envia uma vez, e depois disso só se acrescenta e se edita. Ler uma fonte de novo
   nunca tira item. Só sai o que a pessoa remove (na Loja ou na Administração), e o histórico traz de volta.
2. **Enviar sozinho e por botão:** mudou no Desktop, envia em seguida. "Enviar para meus aparelhos" força o envio e mostra, por aparelho, qual versão
   ele já recebeu.
3. **Gravar tudo ou nada:** baixa para arquivo temporário, confere, troca, e só então marca a versão.
4. **Nada some calado:** item que um aparelho não abre continua na lista e aparece num resumo "não vai para o PS4/Bartop, por quê".
5. **Dois PCs editando:** junta o que não se choca; no choque vale o mais novo e o outro fica no histórico. Nunca perder edição.
6. **A capa é do jogo, não da conta.** A chave é o código do título com o console; sem código, o nome com o console; por último, o endereço da capa
   (`url/<resumo>`). O mesmo jogo em qualquer lista ou conta usa a mesma capa. Na conta só fica a capa que a pessoa **escolheu**, e essa vence sempre.
7. **Ordem: escolhida, pacote do app, guardada no aparelho, e só então a internet.** O pacote vai dentro do Desktop, do PS4 e do Bartop, só cresce e não tem
   link de download. Nada que está no pacote ou no aparelho é baixado de novo. Falha fica anotada em disco, com espera crescente.
8. "Publicar para todos", planilha (CSV), listas por link, fontes, exportar e importar continuam funcionando.
9. Nunca apagar o que já está guardado: a migração copia, confere e deixa a cópia antiga como reserva.
10. A lista do dono e os links dela nunca vão dentro de instalador, PKG, imagem do Bartop, repositório ou release, nem sozinhos para todos os usuários.

## Como funciona
Rotas e limites: [cloud/README.md](../cloud/README.md). Desktop: `acervo.js`, `conta-catalogo.js`, `app/acervo-tela.js`, `app/conta-catalogo-ui.js`.
Console: `ps4/SDL2/lume_lista.h` e `lume_lista_app.h`. Capas: `desktop/capas-guardadas.js`, `desktop/capas-falhas.js`, `ps4/SDL2/lume_capas_rede.h`.

**Registros.** A conta guarda pares chave → `{n, t, v, m}` (versão em que mudou, hora, valor ou `null`, motivo):

| Chave | O que é |
|---|---|
| `c:<id>` | card próprio |
| `s:<id>` | fonte (lista por link, CSV) |
| `x:<id>` | item removido |
| `f:<id>` | favorito |
| `k:<id>` | capa escolhida |
| `l:<id>` | linha mudada ou juntada por cima do catálogo geral |

A lista que aparece é o catálogo geral publicado, mais `l:` e `c:`, menos `x:`, com as capas de `k:`.

**PC.** Envia só o que mudou, dizendo em qual versão se baseou. Se outro PC enviou antes, o servidor responde 409; o PC busca o que falta, junta campo a campo
e tenta de novo. No mesmo campo vale o mais novo, e o outro vai para "substituídas". Sem internet, a fila fica em disco. Antes de perder muitos cards de uma vez,
ou de misturar a lista de outra conta, o app pergunta.

**Console.** Pergunta `/conta/ps4/estado.json` com a marca que já tem. Igual: 304, menos de 1 KB. Diferente: baixa todas as listas para arquivos novos,
confere marca, conta e fim de cada uma, e só então grava `marca.json`. Há uma pasta por conta. Depois avisa o servidor o que recebeu e quantos itens pulou.
Versão 0 (a conta não tem nada e nada foi publicado) usa as listas antigas do app.

**Migração.** Na primeira abertura, o Desktop copia a lista do lugar antigo para `acervo\lista.json`, relê e confere. O lugar antigo não é apagado.
PC vazio nunca apaga a lista cheia da conta: as duas se juntam.

## Minhas contas
Quem tem mais de uma conta Lume escolhe a principal, a que muda a lista. No Desktop dela, "Minhas contas" cria um código que vale 10 minutos e um uso.
No Desktop da outra conta, já conectada, a pessoa digita o código. A ligação é da conta, então vale para todos os aparelhos dela; o console não precisa de nada.
- A outra conta **só recebe** a lista e as capas escolhidas. O servidor recusa mudanças dela, e a tela diz qual conta muda a lista.
- Favoritos, saves, perfil, mensagens e a lista própria continuam separados. A lista própria fica guardada e volta ao desligar.
- Sem corrente: quem recebe não repassa, e a principal não recebe de outra.
- Qualquer um dos lados desliga. Um aparelho sem internet só fica sabendo quando voltar a ter.
- A principal vê da outra conta só o e-mail e os aparelhos (nome, tipo, visto por último, em dia).
- "Publicar para todos" é outra coisa: vai para todo usuário do Lume e nunca é disparado daqui.

## Aparelho desligado, dois consoles e contas diferentes
| Situação | O que acontece |
|---|---|
| Enviou com o console desligado | A versão espera na conta ("Recebe quando ligar"). Ao abrir com internet, o console busca e mostra **nessa** abertura, com as capas escolhidas. |
| Dois PS4 na mesma conta, um ligado | O ligado recebe sem reiniciar: confere ao abrir, ao voltar ao menu e a cada 10 minutos no menu (Bartop: 5). Nunca com jogo aberto. |
| O outro ficou desligado por várias versões | Baixa só a última. O PC pode estar desligado. |
| Contas diferentes | Só recebe se foi ligada em "Minhas contas". Uma terceira conta não recebe nada, nem a capa. |
| Trocou de conta no console | Aparece a lista da conta nova e some a anterior. Downloads, saves e ROMs ficam. Voltar funciona até sem internet. |
| Download cortado, sem internet ou desligou no meio | Continua a lista anterior inteira e tenta de novo depois. |
| Aparelho retirado da conta | A lista particular deixa de aparecer. Vale a lista geral até entrar de novo. |

Prova: `desktop/test/test-conta-ponta-a-ponta.js` (servidor de verdade, dois PCs com mais de 12 mil cards inventados e o código do console compilado, sem a tela).
Falta ver num PS4 e num Bartop de verdade: a troca da lista na tela, a velocidade e a pausa durante o jogo.

## Colocar no ar
1. **Servidor primeiro.** Os apps já instalados continuam funcionando com ele: as rotas antigas não mudaram.
2. Desktop do dono: abre, migra e envia a base. 3. PS4 e Bartop, em qualquer ordem.

App novo com servidor antigo usa a lista geral, como antes.

## Limpeza
| Item | Decisão | Motivo | Prova |
|---|---|---|---|
| `refreshMetadata`, "Sincronizar todas as capas", busca do `loja-covers.js` | saíram | três buscas para a mesma capa, cada uma com a sua anotação; ficou a do `owner-covers.js` | test-capas-dono-2910, test-minha-lista |
| Anotações de falha espalhadas (memória, `.nao`) | um registro em disco por app | a falha era esquecida ao fechar | test-acervo, test-capas-2910, test_capas_abertura |
| Lista no `localStorage` e rascunho no IndexedDB | não são mais usados; ficam como reserva | limite de tamanho | test-minha-lista |
| `prompt()` em Histórico e Fontes de capa | trocado por janela do app | o Electron não tem `prompt()`: o botão não fazia nada | test-minha-lista |
| Console: listas gravadas uma a uma, "aparece na próxima abertura", Bartop reabrindo sozinho | saíram | misturava versões e pedia duas aberturas | test-conta-ponta-a-ponta, test_troca |
| Bartop baixando o pacote de capas inteiro | saiu; o pacote vai na imagem | a imagem não trazia o pacote. O que já foi baixado continua valendo | linux.yml e bartop.yml param sem o pacote |
| Capa borrada na estante nova do PS4 e do Bartop | `capas-grandes.pak`, até 360x480 | o pacote só tinha 120x160 | test_capas_grandes, test-capas-pacote, test-capas-2910 |
| "Exportar lista PKG do PS4" | fica | serve para quem usa sem conta | |
| Chave do TheGamesDB | fica (dúvida) | ainda pode ser escolhida como fonte de capa | |
| Cards das fontes padrão saem quando há catálogo geral publicado | fica (dúvida) | já era assim, para não repetir jogos | |
| Cards sem nenhum link não ficam na lista | fica (dúvida) | regra da 2.9.3 | |
| Rotas do servidor usadas por versões antigas | ficam | apps instalados dependem delas | testes do `cloud/` |
| `prompt()` no FTP e na moderação | trocado na reforma visual do Desktop | mesmo defeito | test/tela |
