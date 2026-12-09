// =============================================================================
// session.cpp — Download session implementation (.torrent and magnet)
// =============================================================================

#include "session.hpp"
#include "metadata_fetch.hpp"
#include "peer_wire.hpp"

#include <fcntl.h>
#include <signal.h>
#include <sys/stat.h>
#include <unistd.h>

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <stdexcept>
#include <thread>

namespace bt {

using Clock = std::chrono::steady_clock;

// PS4 2.6.7: condition_variable::wait_for chama pthread_cond_timedwait, e no PS4 o "tempo esgotado" volta com um código
// que o libc++ não conhece. Ele trata como erro grave dentro de uma função que não pode lançar erro e chama
// std::terminate (CE-34878-0 logo ao abrir, ao retomar um torrent: registro do PS4 em __do_timed_wait, chamado por
// progress_thread). Nenhum try/catch segura isso. Por isso o torrent nunca usa espera com tempo marcado: espera em
// fatias curtas de sleep, soltando a trava em cada fatia. Quem chama tem a trava; volta com ela.
template <class Pred> static bool lume_espera(std::unique_lock<std::mutex>& lk, std::chrono::milliseconds total, Pred pred) {
    const auto fim = std::chrono::steady_clock::now() + total;
    while (!pred()) {
        if (std::chrono::steady_clock::now() >= fim) return false;
        lk.unlock();
        std::this_thread::sleep_for(std::chrono::milliseconds(20));
        lk.lock();
    }
    return true;
}


namespace {

void mkdir_p(const std::string& path) {
    for (size_t i = 1; i <= path.size(); ++i) {
        if (i == path.size() || path[i] == '/') {
            std::string sub = path.substr(0, i);
            ::mkdir(sub.c_str(), 0755);
        }
    }
}

// "Unknown size" for trackers while resolving a magnet (must be > 0 so the
// tracker treats us as a leecher and returns seeders).
constexpr int64_t UNKNOWN_LEFT = 16LL * 1024 * 1024 * 1024;

} // namespace

// =============================================================================
// Construction
// =============================================================================

Session::Session(const std::string& torrent_path, const std::string& save_dir,
                 SessionOptions opts)
    : opts_(std::move(opts)), save_dir_(save_dir)
{
    meta_      = std::make_unique<Metainfo>(Metainfo::parse(read_file(torrent_path)));
    info_hash_ = meta_->info_hash;
    trackers_  = meta_->all_trackers();
    init_common();
}

Session::Session(const MagnetLink& magnet, const std::string& save_dir,
                 SessionOptions opts)
    : opts_(std::move(opts)), save_dir_(save_dir)
{
    info_hash_     = magnet.info_hash;
    magnet_name_   = magnet.display_name;
    magnet_length_ = magnet.exact_length;
    for (const std::string& t : magnet.trackers)
        if (std::find(trackers_.begin(), trackers_.end(), t) == trackers_.end())
            trackers_.push_back(t);

    // x.pe peer hints (host:port); resolution failures are ignored.
    std::vector<PeerAddr> hints;
    for (const std::string& h : magnet.peer_hints) {
        std::string host;
        uint16_t    port = 0;
        if (!net::split_host_port(h, host, port)) continue;
        try {
            for (uint32_t ip : net::resolve_ipv4(host)) hints.push_back(PeerAddr{ip, port});
        } catch (...) {}
    }
    init_common();
    add_peers(hints);
}

void Session::init_common() {
    // Writing to a socket closed by the remote side must not kill the app.
    ::signal(SIGPIPE, SIG_IGN);

    if (save_dir_.empty()) throw std::runtime_error("session: empty save directory");
    while (save_dir_.size() > 1 && save_dir_.back() == '/') save_dir_.pop_back();

    state_dir_ = opts_.state_dir.empty() ? save_dir_ + "/.lume-torrent" : opts_.state_dir;
    peer_id_   = generate_peer_id();

    if (opts_.enable_dht) {
        Dht::Options d;
        if (!opts_.dht_bootstrap.empty()) d.bootstrap = opts_.dht_bootstrap;
        d.allow_loopback = opts_.dht_allow_loopback;
        dht_ = std::make_unique<Dht>(d);
    }
}

Session::~Session() {
    stop();
}

// =============================================================================
// Small helpers
// =============================================================================

std::string Session::read_file(const std::string& path) {
    int fd = ::open(path.c_str(), O_RDONLY);
    if (fd < 0) throw std::runtime_error("session: could not open: " + path);

    std::string data;
    char buf[16384];
    ssize_t n;
    while ((n = ::read(fd, buf, sizeof(buf))) > 0) {
        data.append(buf, static_cast<size_t>(n));
        if (data.size() > 64u * 1024 * 1024) {
            ::close(fd);
            throw std::runtime_error("session: file too large: " + path);
        }
    }
    ::close(fd);
    if (data.empty()) throw std::runtime_error("session: empty or invalid file: " + path);
    return data;
}

bool Session::write_file_atomic(const std::string& path, const std::string& data) {
    std::string tmp = path + ".tmp";
    int fd = ::open(tmp.c_str(), O_CREAT | O_WRONLY | O_TRUNC, 0644);
    if (fd < 0) return false;
    const char* p = data.data();
    size_t rem = data.size();
    while (rem > 0) {
        ssize_t w = ::write(fd, p, rem);
        if (w <= 0) {
            ::close(fd);
            ::unlink(tmp.c_str());
            return false;
        }
        p   += w;
        rem -= static_cast<size_t>(w);
    }
    ::close(fd);
    return ::rename(tmp.c_str(), path.c_str()) == 0;
}

std::string Session::generate_peer_id() {
    // Azureus-style: "-LU2000-" + 12 random alphanumerics
    static constexpr char ALNUM[] = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
    std::string id = "-LU2000-";
    uint8_t rnd[12];
    net::random_bytes(rnd, sizeof(rnd));
    for (uint8_t b : rnd) id += ALNUM[b % (sizeof(ALNUM) - 1)];
    return id;
}

void Session::set_progress_callback(ProgressCallback cb) { progress_cb_ = std::move(cb); }

bool Session::is_complete() const noexcept {
    PieceManager* pm = pm_ptr_.load();
    return pm && pm->is_complete();
}

std::string Session::display_name() const {
    if (pm_ptr_.load() && meta_) return meta_->name;
    return magnet_name_;
}

bool Session::should_run() const noexcept {
    return !stop_requested_.load() && !is_complete();
}

bool Session::sleep_or_stop(int seconds) {
    std::unique_lock<std::mutex> lk(wake_mutex_);
    lume_espera(lk, std::chrono::seconds(seconds),
                      [this] { return stop_requested_.load() || is_complete(); });
    return !stop_requested_.load();
}

void Session::set_fatal(const std::string& msg) {
    {
        std::lock_guard<std::mutex> lk(error_mutex_);
        if (fatal_error_.empty()) fatal_error_ = msg;
    }
    stop();
}

void Session::stop() noexcept {
    stop_requested_.store(true);
    sockets_.shutdown_all();
    // Pass through wake_mutex_ so a waiter that just evaluated its predicate
    // (stop_requested_ == false) is already blocked and cannot miss this notify.
    { std::lock_guard<std::mutex> lk(wake_mutex_); }
    wake_cv_.notify_all();
}

std::string Session::cache_torrent_path() const { return state_dir_ + "/" + info_hash_hex() + ".torrent"; }
std::string Session::resume_path()        const { return state_dir_ + "/" + info_hash_hex() + ".resume"; }
std::string Session::dht_nodes_path()     const { return state_dir_ + "/dht-nodes.bin"; }

// =============================================================================
// Peer pool
// =============================================================================

void Session::add_peers(const std::vector<PeerAddr>& peers) {
    std::lock_guard<std::mutex> lk(peers_mutex_);
    for (const PeerAddr& p : peers) {
        if (p.ip == 0 || p.port == 0) continue;
        if (known_peers_.size() >= 2000) break;
        auto& rec = known_peers_[p.key()];
        rec.addr = p;
    }
}

std::optional<PeerAddr> Session::next_peer() {
    std::lock_guard<std::mutex> lk(peers_mutex_);
    auto now = Clock::now();
    PeerRecord* best = nullptr;
    for (auto& [key, rec] : known_peers_) {
        if (active_peers_.count(key)) continue;
        if (rec.tried) {
            // A peer that worked may be reconnected after 2 s (e.g. metadata
            // fetched, now download pieces). Failures back off 30 s, 60 s, ... 10 min.
            auto backoff = rec.failures == 0
                ? std::chrono::seconds(2)
                : std::chrono::seconds(std::min(600, 30 * rec.failures));
            if (now - rec.last_attempt < backoff) continue;
        }
        if (!best || (!rec.tried && best->tried) ||
            (rec.tried == best->tried && rec.failures < best->failures))
            best = &rec;
        if (!rec.tried) break;  // never-tried peers first
    }
    if (!best) return std::nullopt;
    best->tried        = true;
    best->last_attempt = now;
    active_peers_.insert(best->addr.key());
    return best->addr;
}

void Session::release_peer(const PeerAddr& addr, bool success) {
    std::lock_guard<std::mutex> lk(peers_mutex_);
    active_peers_.erase(addr.key());
    auto it = known_peers_.find(addr.key());
    if (it == known_peers_.end()) return;
    if (success) it->second.failures = 0;
    else         it->second.failures++;
    it->second.last_attempt = Clock::now();
}

int Session::peers_known() const {
    std::lock_guard<std::mutex> lk(peers_mutex_);
    return static_cast<int>(known_peers_.size());
}

// =============================================================================
// Discovery threads
// =============================================================================

AnnounceRequest Session::make_announce(const std::string& event) const {
    AnnounceRequest req;
    req.info_hash = info_hash_;
    req.peer_id   = peer_id_;
    req.port      = LOCAL_PORT;
    req.event     = event;
    if (PieceManager* pm = pm_ptr_.load()) {
        req.downloaded = pm->bytes_downloaded();
        req.left       = pm->bytes_total() - pm->bytes_downloaded();
    } else {
        req.left = magnet_length_ > 0 ? magnet_length_ : UNKNOWN_LEFT;
    }
    return req;
}

// PS4 2.6.4: erro solto numa linha paralela chama std::terminate e fecha o Lume inteiro (CE-34878-0, visto em
// progress_thread). Toda linha paralela passa por aqui: o erro vai para o registro e só esta linha para.
template <class F> static void lume_guarda(const char* onde, F&& f) {
    try { f(); }
    catch (const std::exception& e) { std::printf("[torrent] erro em %s: %s\n", onde, e.what()); }
    catch (...) { std::printf("[torrent] erro em %s\n", onde); }
}

// PS4 2.6.5: o PS4 limita quantas linhas paralelas um app pode ter. Quando acaba, criar mais uma lança erro; o erro
// saía da função com outras linhas ainda vivas e o C++ fechava o Lume inteiro (CE-34878-0 logo ao abrir, ao retomar
// um torrent). Agora a linha que não pôde ser criada volta vazia (não "joinable") e o torrent segue com as que tem.
template <class F> static std::thread lume_linha(const char* onde, F&& f) {
    try { return std::thread(std::forward<F>(f)); }
    catch (const std::exception& e) { std::printf("[torrent] sem linha livre para %s: %s\n", onde, e.what()); }
    catch (...) { std::printf("[torrent] sem linha livre para %s\n", onde); }
    return std::thread();
}

void Session::tracker_thread() {
    std::string event = "started";
    while (should_run()) {
        std::vector<std::string> urls;
        {
            std::lock_guard<std::mutex> lk(tracker_mutex_);
            urls = trackers_;
        }
        if (urls.empty()) {
            // Magnet without tr= : DHT only. Re-check later (metadata may add trackers).
            if (!sleep_or_stop(30)) break;
            continue;
        }

        TrackerResponse resp = announce_all(urls, make_announce(event));
        int wait = 60;
        if (resp.ok()) {
            event.clear();
            add_peers(resp.peers);
            std::lock_guard<std::mutex> lk(tracker_mutex_);
            last_interval_ = resp.interval;
            seeders_       = resp.complete;
            leechers_      = resp.incomplete;
            // Respect the tracker but re-announce sooner while we lack peers.
            wait = std::max(60, std::min(resp.interval, peers_active_.load() < 5 ? 120 : 1800));
        }
        if (!sleep_or_stop(wait)) break;
    }

    if (is_complete()) {
        std::vector<std::string> urls;
        {
            std::lock_guard<std::mutex> lk(tracker_mutex_);
            urls = trackers_;
        }
        announce_all(urls, make_announce("completed"));
    }
}

void Session::dht_thread() {
    if (!dht_) return;
    dht_->load_nodes(dht_nodes_path());

    while (should_run()) {
        std::vector<PeerAddr> found = dht_->get_peers(info_hash_, stop_requested_, 30, 200);
        add_peers(found);
        dht_->save_nodes(dht_nodes_path());

        // Look up again sooner while the swarm looks thin.
        int wait = (peers_known() < 20 || peers_active_.load() < 5) ? 60 : 300;
        if (!sleep_or_stop(wait)) break;
    }
    dht_->save_nodes(dht_nodes_path());
}

// =============================================================================
// Progress
// =============================================================================

ProgressInfo Session::snapshot(double speed) const {
    ProgressInfo info{};
    info.phase        = phase_.load();
    info.peers_active = peers_active_.load();
    info.peers_known  = peers_known();
    info.speed_bps    = speed;
    {
        std::lock_guard<std::mutex> lk(tracker_mutex_);
        info.seeders  = seeders_;
        info.leechers = leechers_;
    }
    if (PieceManager* pm = pm_ptr_.load()) {
        info.pct         = pm->progress_pct();
        info.bytes_done  = pm->bytes_downloaded();
        info.bytes_total = pm->bytes_total();
    } else if (magnet_length_ > 0) {
        info.bytes_total = magnet_length_;
    }
    return info;
}

void Session::progress_thread() {
    auto    last_time    = Clock::now();
    int64_t last_bytes   = 0;
    auto    last_resume  = Clock::now();
    int64_t resume_bytes = -1;

    while (!stop_requested_.load() && !is_complete()) {
      bool chegou = false;
      lume_guarda("progresso", [&] {   // um erro numa volta não derruba a linha: tenta de novo na próxima
        {
            std::unique_lock<std::mutex> lk(wake_mutex_);
            lume_espera(lk, std::chrono::milliseconds(500),
                              [this] { return stop_requested_.load() || is_complete(); });
        }

        PieceManager* pm  = pm_ptr_.load();
        auto    now       = Clock::now();
        int64_t cur_bytes = pm ? pm->bytes_downloaded() : 0;
        double  elapsed   = std::chrono::duration<double>(now - last_time).count();
        double  speed     = (elapsed > 0 && cur_bytes >= last_bytes)
                                ? static_cast<double>(cur_bytes - last_bytes) / elapsed : 0.0;
        last_time  = now;
        last_bytes = cur_bytes;

        // Persist resume data every ~10 s when something changed.
        if (pm && cur_bytes != resume_bytes && now - last_resume > std::chrono::seconds(10)) {
            pm->save_resume(resume_path());
            resume_bytes = cur_bytes;
            last_resume  = now;
        }

        if (progress_cb_) progress_cb_(snapshot(speed));
        chegou = true;
      });
      if (!chegou) std::this_thread::sleep_for(std::chrono::milliseconds(500));   // a volta não chegou ao fim
    }
}

// =============================================================================
// Metadata (magnet)
// =============================================================================

bool Session::try_load_cached_metadata() {
    try {
        Metainfo m = Metainfo::parse(read_file(cache_torrent_path()));
        if (!SHA1::equal(m.info_hash, info_hash_)) return false;
        {
            std::lock_guard<std::mutex> lk(tracker_mutex_);
            m.add_trackers(trackers_);
            trackers_ = m.all_trackers();
        }
        meta_ = std::make_unique<Metainfo>(std::move(m));
        return true;
    } catch (...) {
        return false;
    }
}

void Session::resolve_metadata() {
    phase_.store(SessionPhase::Resolving);

    std::mutex               result_mutex;
    std::optional<std::string> result;
    std::atomic<bool>        found{false};
    std::atomic<bool>        workers_stop{false};
    // Own registry: once metadata is found (or on stop/timeout) the other
    // workers' sockets are shut down so they do not linger in recv().
    net::SocketRegistry      meta_sockets;

    auto worker = [&]() {
        while (!workers_stop.load() && !stop_requested_.load()) {
            std::optional<PeerAddr> peer = next_peer();
            if (!peer) {
                std::unique_lock<std::mutex> lk(wake_mutex_);
                lume_espera(lk, std::chrono::seconds(1),
                                  [&] { return stop_requested_.load() || workers_stop.load(); });
                continue;
            }
            peers_active_.fetch_add(1);
            std::optional<std::string> info = fetch_metadata_from_peer(
                *peer, info_hash_, peer_id_, workers_stop,
                [this, &peer](uint16_t port) {
                    if (dht_) dht_->add_node(PeerAddr{peer->ip, port});
                },
                &meta_sockets);
            peers_active_.fetch_sub(1);
            release_peer(*peer, info.has_value());

            if (info) {
                std::lock_guard<std::mutex> lk(result_mutex);
                if (!result) result = std::move(info);
                found.store(true);
                workers_stop.store(true);
                wake_cv_.notify_all();
                return;
            }
        }
    };

    static constexpr int METADATA_WORKERS = 8;
    std::vector<std::thread> workers;
    workers.reserve(METADATA_WORKERS);
    for (int i = 0; i < METADATA_WORKERS; ++i) {
        std::thread t = lume_linha("metadados", [&] { lume_guarda("metadados", worker); });
        if (!t.joinable()) break;   // sem linha livre: segue com as que já tem
        workers.push_back(std::move(t));
    }

    const auto started = Clock::now();
    while (!found.load() && !stop_requested_.load()) {
        std::unique_lock<std::mutex> lk(wake_mutex_);
        lume_espera(lk, std::chrono::seconds(1),
                          [&] { return found.load() || stop_requested_.load(); });
        if (opts_.metadata_timeout_sec > 0 &&
            Clock::now() - started > std::chrono::seconds(opts_.metadata_timeout_sec))
            break;
    }
    workers_stop.store(true);
    meta_sockets.shutdown_all();
    { std::lock_guard<std::mutex> lk(wake_mutex_); }
    wake_cv_.notify_all();
    for (auto& t : workers) t.join();

    if (stop_requested_.load() && !found.load()) return;   // paused while resolving
    if (!result)
        throw std::runtime_error(peers_known() == 0
            ? "Nenhum peer encontrado para este magnet (trackers/DHT sem resposta)"
            : "Os peers encontrados não enviaram os metadados do torrent");

    std::vector<std::string> trackers;
    {
        std::lock_guard<std::mutex> lk(tracker_mutex_);
        trackers = trackers_;
    }
    Metainfo m = Metainfo::from_info_dict(*result, info_hash_, trackers);
    mkdir_p(state_dir_);
    write_file_atomic(cache_torrent_path(), m.to_torrent_file());
    meta_ = std::make_unique<Metainfo>(std::move(m));
}

// =============================================================================
// Storage
// =============================================================================

void Session::open_storage() {
    phase_.store(SessionPhase::Checking);
    mkdir_p(state_dir_);
    pm_ = std::make_unique<PieceManager>(*meta_, save_dir_);
    // 2.4.5: publica o PieceManager ANTES de conferir as peças salvas. Assim a
    // barra sobe enquanto confere ("Verificando partes já baixadas"), em vez de
    // ficar em 0% e parecer que o download recomeçou do zero.
    pm_ptr_.store(pm_.get());

    size_t restored = pm_->load_resume(resume_path());
    if (restored == 0 && pm_->files_preexisted()) pm_->recheck_all();

    pm_->save_resume(resume_path());
}

// =============================================================================
// Peer workers
// =============================================================================

void Session::peer_worker(PeerAddr addr) {
    PieceManager* pm = pm_ptr_.load();
    std::vector<BlockRequest> in_flight;
    bool got_data = false;

    peers_active_.fetch_add(1);
    struct Guard {
        Session* s; PieceManager* pm; std::vector<BlockRequest>& in_flight;
        PeerAddr addr; bool& got_data;
        ~Guard() {
            if (pm && !in_flight.empty()) pm->release_requests(in_flight);
            s->peers_active_.fetch_sub(1);
            s->release_peer(addr, got_data);
        }
    } guard{this, pm, in_flight, addr, got_data};

    try {
        PeerConnection conn;
        conn.connect(addr.ip, addr.port);
        net::SocketGuard sg(&sockets_, conn.fd());

        if (!conn.handshake(meta_->info_hash, peer_id_)) return;

        conn.send_bitfield(pm->our_bitfield());
        conn.send_interested();

        std::vector<uint8_t> peer_bf;
        static constexpr size_t PIPELINE_DEPTH = 16;

        auto maybe_request = [&]() {
            while (in_flight.size() < PIPELINE_DEPTH && !conn.state().peer_choking) {
                auto req = pm->next_request(peer_bf);
                if (!req) break;
                conn.send_request(req->piece_index, req->begin, req->length);
                in_flight.push_back(*req);
            }
        };

        while (!stop_requested_.load() && !pm->is_complete()) {
            auto msg_opt = conn.read_message();
            if (!msg_opt) {
                conn.send_keepalive();
                continue;
            }
            const PeerMessage& msg = *msg_opt;

            switch (msg.type) {
            case MsgType::Bitfield:
                peer_bf = msg.bitfield;
                maybe_request();
                break;

            case MsgType::Have: {
                if (msg.piece_index >= meta_->num_pieces()) break;
                size_t byte_needed = (msg.piece_index / 8) + 1;
                if (peer_bf.size() < byte_needed) peer_bf.resize(byte_needed, 0);
                peer_bf[msg.piece_index / 8] |= static_cast<uint8_t>(0x80 >> (msg.piece_index % 8));
                maybe_request();
                break;
            }

            case MsgType::Unchoke:
                maybe_request();
                break;

            case MsgType::Choke:
                if (!in_flight.empty()) {
                    pm->release_requests(in_flight);
                    in_flight.clear();
                }
                break;

            case MsgType::Port:
                if (dht_ && msg.dht_port) dht_->add_node(PeerAddr{addr.ip, msg.dht_port});
                break;

            case MsgType::Piece: {
                auto it = std::find_if(in_flight.begin(), in_flight.end(),
                    [&](const BlockRequest& r) {
                        return r.piece_index == msg.piece_index && r.begin == msg.begin;
                    });
                if (it != in_flight.end()) in_flight.erase(it);

                bool completed = false;
                try {
                    completed = pm->receive_block(msg.piece_index, msg.begin, msg.block);
                } catch (const std::exception& e) {
                    // Disk errors (full, removed USB, permissions) are fatal.
                    set_fatal(std::string("Erro de gravação: ") + e.what());
                    return;
                }
                got_data = true;
                if (completed) conn.send_have(msg.piece_index);
                maybe_request();
                break;
            }

            default:
                break;
            }
        }
    } catch (const std::exception&) {
        // Connection errors are expected; the guard releases in-flight blocks.
    }
}

void Session::run_peer_pool() {
    struct WorkerEntry {
        std::thread                        thread;
        std::shared_ptr<std::atomic<bool>> finished;
    };
    std::vector<WorkerEntry> workers;

    while (should_run()) {
        for (auto it = workers.begin(); it != workers.end();) {
            if (it->finished->load(std::memory_order_acquire)) {
                if (it->thread.joinable()) it->thread.join();
                it = workers.erase(it);
            } else {
                ++it;
            }
        }

        while (static_cast<int>(workers.size()) < opts_.max_peers) {
            std::optional<PeerAddr> addr = next_peer();
            if (!addr) break;
            auto done = std::make_shared<std::atomic<bool>>(false);
            PeerAddr a = *addr;
            std::thread t = lume_linha("conexao", [this, a, done]() {
                lume_guarda("conexao", [&] { peer_worker(a); });
                done->store(true, std::memory_order_release);
            });
            if (!t.joinable()) { release_peer(a, false); break; }   // sem linha livre: tenta de novo na próxima volta
            workers.reserve(workers.size() + 1);
            workers.push_back(WorkerEntry{std::move(t), done});
        }

        std::unique_lock<std::mutex> lk(wake_mutex_);
        lume_espera(lk, std::chrono::milliseconds(250),
                          [this] { return stop_requested_.load() || is_complete(); });
    }

    // Completed: wake workers blocked in recv() so they exit promptly.
    sockets_.shutdown_all();
    for (auto& w : workers)
        if (w.thread.joinable()) w.thread.join();
}

// =============================================================================
// start — public entry point (blocking)
// =============================================================================

void Session::start() {
    // A Session runs once. To resume after a pause, create a new Session with
    // the same source and save_dir: cached metadata + resume data make that cheap.
    // (stop_requested_ is deliberately not reset, so a stop() issued before
    // start() actually ran is honoured.)
    if (running_.exchange(true))
        throw std::runtime_error("session: already running");
    {
        std::lock_guard<std::mutex> lk(error_mutex_);
        fatal_error_.clear();
    }

    std::thread t_tracker, t_dht, t_progress;
    auto join_all = [&]() {
        stop();
        if (t_tracker.joinable())  t_tracker.join();
        if (t_dht.joinable())      t_dht.join();
        if (t_progress.joinable()) t_progress.join();
    };

    try {
        mkdir_p(save_dir_);
        mkdir_p(state_dir_);

        if (!meta_ && try_load_cached_metadata()) {
            // Resumed magnet: metadata already on disk.
        }

        t_progress = lume_linha("progresso", [this] { lume_guarda("progresso", [this] { progress_thread(); }); });
        t_tracker  = lume_linha("tracker", [this] { lume_guarda("tracker", [this] { tracker_thread(); }); });
        if (dht_) t_dht = lume_linha("dht", [this] { lume_guarda("dht", [this] { dht_thread(); }); });

        if (!meta_) {
            resolve_metadata();
            if (!meta_) {   // stopped while resolving
                join_all();
                phase_.store(SessionPhase::Stopped);
                running_.store(false);
                return;
            }
            // Metadata may have carried additional trackers.
            std::lock_guard<std::mutex> lk(tracker_mutex_);
            trackers_ = meta_->all_trackers();
        }

        open_storage();
        phase_.store(SessionPhase::Downloading);
        wake_cv_.notify_all();

        if (!pm_->is_complete()) run_peer_pool();

        if (pm_->is_complete()) {
            pm_->save_resume(resume_path());
            phase_.store(SessionPhase::Done);
            { std::lock_guard<std::mutex> lk(wake_mutex_); }   // no lost wakeup
            wake_cv_.notify_all();    // tracker thread sends "completed"
        }
    } catch (...) {
        join_all();
        if (pm_) pm_->save_resume(resume_path());
        phase_.store(SessionPhase::Failed);
        running_.store(false);
        throw;
    }

    // Normal exit (done / paused / fatal from a worker)
    bool complete = pm_ && pm_->is_complete();
    if (!complete) stop_requested_.store(true);
    wake_cv_.notify_all();
    if (t_tracker.joinable())  t_tracker.join();
    stop();
    if (t_dht.joinable())      t_dht.join();
    if (t_progress.joinable()) t_progress.join();

    if (pm_) pm_->save_resume(resume_path());

    // Final progress report (100% or paused state)
    std::string fatal;
    {
        std::lock_guard<std::mutex> lk(error_mutex_);
        fatal = fatal_error_;
    }
    if (!fatal.empty()) {
        phase_.store(SessionPhase::Failed);
        running_.store(false);
        throw std::runtime_error(fatal);
    }

    phase_.store(complete ? SessionPhase::Done : SessionPhase::Stopped);
    if (progress_cb_) progress_cb_(snapshot(0.0));
    running_.store(false);
}

void Session::remove_downloaded_files() {
    if (running_.load()) return;
    if (pm_) pm_->remove_files();
    ::unlink(resume_path().c_str());
    ::unlink(cache_torrent_path().c_str());
    ::rmdir(state_dir_.c_str());   // only if empty
}

} // namespace bt
