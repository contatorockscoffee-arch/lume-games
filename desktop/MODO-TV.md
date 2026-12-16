# Modo TV do Lume (PC ligado no projetor)

Tela inicial com Netflix, Prime Video, Disney+, HBO Max, Filmes (servidor de casa, pelo Kodi) e Jogos (o Lume inteiro).
Liga pelo botão **Modo TV** no alto do Lume, ou com `--modo-tv` (é o que o "Abrir ao ligar o PC" usa).

Voltar para a tela inicial:
- botão **Início** (casinha) do controle de TV, ou Ctrl+Alt+H;
- **Select + Start** juntos, por 1 segundo, no controle de videogame;
- levar a seta até o **canto de cima, à esquerda**: aparece o botão "Início".

Nos streamings, o controle de videogame vira mouse: analógico esquerdo move, A clica, B volta, X pausa.

## Instalar no i3

Leve: o PC, o cabo HDMI, o extrator com o cabo óptico, o air mouse e o controle de videogame.
O i3 precisa estar na mesma rede do servidor.

### 1. Windows
1. Ligue: PC → extrator (HDMI) → projetor. Do extrator sai o cabo óptico para o home theater.
2. Configurações > Sistema > Tela: use a resolução marcada como **Recomendada**.
3. Configurações > Sistema > Energia: suspensão **Nunca**.
4. Para o PC entrar sozinho, sem senha: peça ajuda nessa parte; muda conforme o Windows. A senha é sua, ninguém precisa saber.

### 2. Lume
1. Rode o instalador de teste (`Lume-Homebrew-3.5.0-Instalador-x64.exe`). Se o Windows avisar, clique em
   **Mais informações > Executar assim mesmo** (o instalador não tem certificado pago).
2. Abra o Lume, entre na sua conta e clique em **Modo TV**.
3. Na tela inicial, clique em **Abrir ao ligar o PC** até ficar **Sim**.

### 3. Streamings
Abra Netflix, Prime, Disney+ e HBO Max uma vez cada e entre com a sua senha. Fica guardado.
Eles abrem no Edge do próprio Windows, num perfil separado do seu.

### 4. Filmes (Kodi)
Por que o Kodi: toca o arquivo original (o servidor não precisa converter o vídeo), funciona com controle e
converte o som 5.1 para Dolby Digital, que é o que passa pelo cabo óptico.

1. Instale o Kodi por `kodi.tv/download/windows` (o instalador de 64 bits, não o da Microsoft Store).
2. Idioma: Settings > Interface > Regional > Language > Portuguese (Brazil).
3. Ajustes > Gerenciador de arquivos > Adicionar fonte: `https://kodi.jellyfin.org`, nome `jellyfin`.
4. Add-ons > Instalar de um arquivo zip (o Kodi pede para liberar "fontes desconhecidas") > `jellyfin` >
   `repository.jellyfin.kodi.zip`.
5. Add-ons > Instalar do repositório > Kodi Jellyfin Add-ons > Add-ons de vídeo > **Jellyfin** > Instalar.
6. Quando ele pedir: modo **Add-on**, servidor `http://192.168.2.241:8096`, seu usuário e senha, biblioteca **Filmes**.

### 5. Som 5.1
1. No extrator, ponha a chave na posição **5.1**.
2. No Windows, escolha como saída de som o aparelho HDMI (o que aparece com o extrator ligado).
3. No Kodi: Ajustes > Sistema > Áudio. Embaixo, mude o nível para **Especialista**. Depois:
   - Dispositivo de saída: o HDMI (WASAPI);
   - Número de canais: **2.0** (é assim mesmo: isso libera a conversão para Dolby Digital);
   - Permitir passagem direta (passthrough): **ligado**, no mesmo dispositivo HDMI;
   - Receptor compatível com Dolby Digital (AC3): **ligado**;
   - Ativar conversão para Dolby Digital (AC3): **ligado**;
   - E-AC3 e TrueHD: **desligados**.
4. No Kodi: Ajustes > Reprodutor > Vídeos > Ajustar a taxa de atualização da tela: **Ao iniciar/parar**.

A Netflix e os outros streamings no PC tendem a sair em estéreo.

## O que já foi testado
Num Windows de teste do GitHub: o Modo TV abre em tela cheia, a Netflix abre no Edge em tela cheia e a volta funciona
por Ctrl+Alt+H, pela tecla de página inicial (simulada) e pelo botão Início. Nada disso foi testado com os seus controles.

## O que só dá para testar no aparelho
- Se o botão casinha do air mouse volta para o início (se não voltar, use o canto de cima).
- Se Select + Start e o controle como mouse funcionam. Só controles do tipo Xbox (XInput) viram mouse.
- Se o botão "Início" aparece por cima da Netflix em tela cheia.
- Se o som sai em 5.1 no home theater.
- Se o i3 toca os filmes 4K sem engasgar, e se as cores de filmes HDR ficam boas no projetor.
- A resolução real do projetor.
- Se o PC liga e cai direto no Modo TV.

## Atualizações
Esta é uma versão de teste, numerada 3.5.0. O atualizador do Lume não a troca por uma 3.4.x. Uma versão 3.5.1 ou
maior publicada **sem** o Modo TV o apagaria do i3: antes de publicar a próxima, junte o Modo TV ao principal.
