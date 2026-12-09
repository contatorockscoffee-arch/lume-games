// Cores do Lume (docs/visual/README.md). É o único lugar com cor escrita em número: as telas usam só os nomes daqui.
// Trocar de tema troca os valores; nenhuma tela tem desenho próprio por tema. O menu dentro do jogo é sempre escuro.
#pragma once
#include <stdint.h>

struct Col { uint8_t r, g, b, a; };
#define LT(v) {(uint8_t)((v) >> 16), (uint8_t)((v) >> 8), (uint8_t)(v), 255}

struct Tema {
    Col carvao, chapa, chapa2, linha, texto, apoio, brasa, luz, sobreBrasa;
    Col x, bola, quadrado, triangulo, ok, erro;
    Col sombraCapa;      // a capa fora do centro escurece (ou clareia) nesta direção
    Col dica;            // fundo do símbolo do botão e do item escolhido num grupo
    Col brilho;          // luz em volta do que está em foco
    Col palco;           // luz fraca atrás do desenho do console
    Col ponto;           // ponto da marca
    Col tom;             // luz do fundo quando não há capa
    int fundoLuz;        // força da luz do jogo no fundo (0 a 255)
    int simbolo;         // força dos símbolos flutuando (256 = normal)
    bool claro;
};

static const Tema TEMAS[2] = {
    {LT(0x0F0D0B), LT(0x1B1815), LT(0x2A2520), LT(0x3A332C), LT(0xF6F0E8), LT(0xB5AA9D), LT(0xFF7A1F), LT(0xFFC48A), LT(0x1C0D02),
     LT(0x7FB0FF), LT(0xFF6B70), LT(0xF094CF), LT(0x4FD6A5), LT(0x86CF93), LT(0xFF7466),
     LT(0x0F0D0B), LT(0x2A2520), {255, 122, 31, 107}, {255, 236, 214, 77}, LT(0xFFC48A), LT(0x5A2A10), 87, 256, false},
    {LT(0xF3F1EE), LT(0xFFFFFF), LT(0xFFFFFF), LT(0xD8D2CA), LT(0x1B1714), LT(0x655B51), LT(0xFF7A1F), LT(0xD95300), LT(0x1C0D02),
     LT(0x2C69D6), LT(0xCF333D), LT(0xB23A8B), LT(0x0B8259), LT(0x207A37), LT(0xC22D20),
     LT(0xF3F1EE), LT(0xE6E1DA), {255, 122, 31, 128}, {255, 255, 255, 0}, LT(0xFF7A1F), LT(0x5A2A10), 41, 320, true},
};
#undef LT
static const Tema* T = &TEMAS[0];        // tema do que está sendo desenhado agora
static const Col C_PRETO = {0, 0, 0, 255}, C_BRANCO = {255, 255, 255, 255};   // QR code (lido pela câmera) e sombras
