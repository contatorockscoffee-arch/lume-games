// Torrent inventado de 130 MB (130 partes de 1 MB, só zeros) no gerenciador de partes de verdade (ps4/torrent).
// Parte concluída não pode contar no limite de 96 MB em andamento: contando, o download parava para sempre ali.
#include "piece_manager.hpp"
#include <cstdio>
#include <set>

int main(int argc, char** argv) {
    if (argc < 2) return 2;
    const std::string dir = argv[1], salvo = dir + "/resume";
    const size_t N = 130, MB = 1024 * 1024;
    const std::vector<uint8_t> zeros(MB, 0), todas((N + 7) / 8, 0xFF);
    bt::Metainfo m;
    m.name = "Jogo Teste.iso";
    m.piece_length = MB;
    m.total_length = (int64_t)(N * MB);
    m.piece_hashes.assign(N, bt::SHA1::hash(zeros.data(), zeros.size()));
    bt::FileEntry f;
    f.length = m.total_length;
    m.files.push_back(f);

    auto baixa = [&](bt::PieceManager& pm, size_t ate) {
        while (pm.pieces_done() < ate) {
            auto r = pm.next_request(todas);
            if (!r) break;
            pm.receive_block(r->piece_index, r->begin, std::vector<uint8_t>(r->length, 0));
        }
        return pm.pieces_done();
    };
    {   // o limite de memória continua valendo: só pedidos, nada chega
        bt::PieceManager pm(m, dir);
        std::set<uint32_t> abertas;
        for (size_t i = 0; i < N * 64; i++) if (auto r = pm.next_request(todas)) abertas.insert(r->piece_index);
        printf("abertas=%zu\n", abertas.size());
    }
    {
        bt::PieceManager pm(m, dir);
        printf("baixadas=%zu\n", baixa(pm, N));
    }
    {   // fechou com 100 MB prontos e abriu de novo
        bt::PieceManager a(m, dir);
        baixa(a, 100);
        a.save_resume(salvo);
        bt::PieceManager b(m, dir);
        size_t voltou = b.load_resume(salvo);
        printf("retomadas=%zu fim=%zu\n", voltou, baixa(b, N));
    }
    return 0;
}
