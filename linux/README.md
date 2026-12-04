# Lume Linux (mini PC)

Linux mínimo para rodar o Lume direto no mini PC (placa ASRock AD525PV3: Atom D525, 4 GB de RAM, vídeo Intel GMA 3150, só VGA),
sem sistema por baixo e usado só com controle. Montado com o [Buildroot](https://buildroot.org) e gerado pelo GitHub Actions,
como o resto do Lume.

## Equipamento

| | Mini PC | PC Core 2 Duo |
|---|---|---|
| Processador | Atom D525, 1,8 GHz, 2 núcleos | Core 2 Duo (modelo a confirmar pelo relatório) |
| Memória | 4 GB DDR3 | 4 GB DDR2 |
| Vídeo | Intel GMA 3150 na placa, só VGA | GeForce 9400 GT (etiqueta `PV-T94G-ZAH2 V1.4`: 550 MHz, 1 GB DDR2, saídas VGA, DVI e S-Video (VGA confirmada pelo dono; a etiqueta lista só TV e DVI), PCIe), driver `nouveau` |
| Disco | SSD de 240 GB (e um segundo disco, a definir) | a definir |

**Decisão (03/12/2026): a máquina da sala é o PC Core 2 Duo, com foco em PS1 e nos sistemas leves** (8 e 16 bits, Game Boy/GBA, e N64/PSP só se der no teste). **PS2 está fora**: pede uma CPU bem mais forte (nível Haswell ou melhor). O mini PC Atom fica como reserva.

**Tela: projetor Dell 1210S, SVGA 800x600, 4:3.** Pelo que sei ele só tem entradas VGA, S-Video e vídeo composto (sem HDMI): confirmar olhando o painel de trás.

- O mini PC liga **direto na VGA do projetor**, sem conversor. O PC Core 2 liga na **VGA da GT 9400** (ou na VGA da própria placa-mãe), também sem conversor.
- O som não passa pelo vídeo: sai da **saída P2 (verde) da placa-mãe** para o **receiver**, com cabo P2→RCA ou P2→P2 conforme a entrada dele (o projetor só fica com a imagem).
  Testar com `amixer sset Master unmute` e `amixer sset Master 80%`, depois `speaker-test -c 2 -t sine -l 1` (a placa-mãe do HDA costuma vir muda). Se não sair som, ver `aplay -l` e `amixer scontents` no relatório: o nome do controle muda de placa para placa.
- A resolução de trabalho é **800x600**, bem menor que o 1080p do app do PS4. A interface do Lume em Linux precisa ser desenhada para 800x600 em 4:3, com fontes grandes. Jogos em 4:3 preenchem a tela sem faixas.
- Com tão poucos pixels, a placa de vídeo importa pouco: o que decide é a CPU. Vale testar primeiro o vídeo da própria placa-mãe do Core 2 e só usar a GT 9400 se for preciso (ela gasta mais energia e esquenta).

## Etapa 1 — imagem de diagnóstico (esta pasta)

Ainda não tem o Lume. Serve para descobrir, no hardware de verdade, o que funciona (vídeo, rede, disco, áudio, controles)
antes de portar o app do PS4 para Linux. Traz kernel, rede, SSH só com chave e ferramentas de medição.

**Gerar:** GitHub > Actions > **Linux - gerar imagem de diagnóstico** > *Run workflow*. Também roda sozinho em PR que mexe em `linux/`.
A primeira execução leva mais de uma hora (compila toolchain e kernel). O resultado sai em **Artifacts**: `lume-diag.img.xz`
e o hash `.sha256`. Nada é publicado.

**Gravar no pendrive:** [Balena Etcher](https://etcher.balena.io/) aceita o `.img.xz` direto. Pendrive de 1 GB ou mais.

**Ligar:** cabo de rede no roteador, VGA na TV/monitor, boot pelo pendrive. A tela 1 mostra o IP do mini PC.
Login de emergência no teclado: Alt+F3, usuário `root`.

**Acesso remoto:**

```
ssh -i <chave-privada> root@<IP da tela>
lume-diag-report
```

- Só entra com chave. A chave pública está em `buildroot/overlay/root/.ssh/authorized_keys`; a privada **nunca** vai para o repositório.
- A chave do SSH não tem nada a ver com a `LUME_SIGNING_KEY` (assinatura das atualizações), que não é tocada.
- O dropbear gera as chaves do servidor a cada boot, então o SSH avisa que a identidade mudou: use `-o UserKnownHostsFile=/dev/null`.
- Esta imagem é só para a bancada: SSH como root fica na rede local e some quando o Lume entrar.

## Retomar em outro computador

Tudo o que importa está neste repositório, na branch `linux-diagnostico` (ou no `main`, depois do merge). Para continuar de outra máquina:

1. `git clone https://github.com/contatorockscoffee-arch/lume-games.git`, depois `git checkout linux-diagnostico` (se ainda não estiver no `main`).
2. Baixe a imagem em GitHub > Actions > **Linux - gerar imagem de diagnóstico** > execução mais recente > **Artifacts** (`lume-diag-imagem`, vale 14 dias; precisa estar logado no GitHub).
3. **A chave privada tem que estar no computador de onde se conecta.** Ela foi criada no PC original (`%USERPROFILE%\.ssh\lume_diag`) e não está no GitHub.
   Copie esse arquivo por pendrive para `%USERPROFILE%\.ssh\lume_diag` do outro computador (não envie por e-mail nem nuvem).
   Sem ela, é preciso gerar outro par (`ssh-keygen -t ed25519 -f lume_diag -C lume-diag`), trocar `buildroot/overlay/root/.ssh/authorized_keys` pela nova pública e gerar a imagem de novo (mais de uma hora).
4. **O computador que conecta tem que estar na mesma rede do mini PC** (o mesmo roteador, por cabo ou Wi-Fi). O IP da tela é de rede local e não é alcançável de fora.
   Se o roteador isola os aparelhos entre si (rede de convidados), o SSH não chega. Fora da mesma rede só com uma VPN (por exemplo Tailscale), que não está configurada.
5. Conectar (PowerShell):
   ```
   ssh -i $env:USERPROFILE\.ssh\lume_diag -o UserKnownHostsFile=NUL -o StrictHostKeyChecking=no root@<IP da tela>
   ```
6. Rodar `lume-diag-report` e guardar a saída: ela decide as próximas etapas.

Regras do repositório (`CLAUDE.md`): mudança por PR, nada publicado fora dos workflows, não mexer na `LUME_SIGNING_KEY` nem em `catalogs/`.

## Como a imagem é montada

| Arquivo | Para quê |
|---|---|
| `buildroot/prepare-defconfig.sh` | parte da defconfig oficial `pc_x86_64_bios_defconfig` e aplica o que é nosso (sem chave repetida) |
| `buildroot/linux.fragment` | kernel: console na tela depois do i915, controles (Xbox/PS3/PS4), Bluetooth, SATA, FAT/exFAT |
| `buildroot/genimage.cfg`, `buildroot/grub.cfg` | disco com BIOS (a placa não tem UEFI); a raiz é achada por `PARTUUID`, não por `/dev/sda`, para o boot funcionar com o SSD ligado |
| `buildroot/overlay/` | arquivos copiados para dentro do sistema: SSH, painel com o IP na tela 1, `lume-diag-report` |
| `buildroot/post-build.sh` | menu de boot e permissões |
| `tests/test-linux-config.sh` | testa a montagem da configuração sem rede, com dados inventados; roda no workflow |

Buildroot fixado na tag `2025.02`. O Buildroot oficial não tem RetroArch nem cores libretro: eles entram na próxima etapa como pacotes nossos.

## Próximas etapas

1. Com o relatório do hardware do Core 2 Duo em mãos: PS1 (core `pcsx_rearmed`) medido nele. Depois, compilar para o processador dela: `core2` serve em todos os Core 2; `penryn` só nos de 45 nm (SSE4.1).
2. Portar o Lume do PS4 (`ps4/SDL2`) para Linux x86_64, desenhado para 800x600 em 4:3.
3. Instalador no disco e segundo disco de ROMs.
