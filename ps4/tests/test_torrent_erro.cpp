// PS4 2.6.4: erro dentro de uma linha paralela do torrent chamava std::terminate e fechava o Lume (CE-34878-0,
// backtrace em bt::Session::progress_thread). Torrent inventado, sem rede (sem tracker nem DHT), e um aviso de
// progresso que lança erro: o programa tem que continuar vivo e a sessão parar normalmente.
#include "session.hpp"
#include "metainfo.hpp"
#include <chrono>
#include <cstdio>
#include <fstream>
#include <stdexcept>
#include <thread>

int main(int argc, char** argv) {
    if (argc < 2) return 2;
    const std::string dir = argv[1];
    const std::vector<uint8_t> zeros(1024 * 1024, 0);
    auto h = bt::SHA1::hash(zeros.data(), zeros.size());   // 2 partes de 1 MB, só zeros
    std::string pecas(reinterpret_cast<const char*>(h.data()), 20); pecas += pecas;
    std::string info = "d6:lengthi2097152e4:name14:Jogo Teste.bin12:piece lengthi1048576e6:pieces40:" + pecas + "e";
    { std::ofstream o(dir + "/teste.torrent", std::ios::binary); o << "d4:info" << info << "e"; }
    bt::SessionOptions op; op.enable_dht = false;
    bt::Session s(dir + "/teste.torrent", dir + "/baixa", op);
    int avisos = 0;
    s.set_progress_callback([&](const bt::ProgressInfo&) { avisos++; throw std::runtime_error("aviso de progresso falhou (teste)"); });
    std::thread t([&] { try { s.start(); } catch (const std::exception& e) { std::printf("start: %s\n", e.what()); } });
    std::this_thread::sleep_for(std::chrono::milliseconds(2600));
    s.stop(); t.join();
    std::printf("vivo depois de %s avisos com erro\n", avisos >= 2 ? "varios" : "poucos");
    return avisos >= 2 ? 0 : 1;
}
