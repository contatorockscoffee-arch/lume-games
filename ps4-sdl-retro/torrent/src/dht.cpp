// =============================================================================
// dht.cpp — Mainline DHT get_peers client (BEP 5 / BEP 43)
// =============================================================================

#include "dht.hpp"
#include "bencode.hpp"

#include <arpa/inet.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#include <algorithm>
#include <cstdio>
#include <chrono>
#include <cstring>
#include <map>
#include <set>

namespace bt {

namespace {

using Clock  = std::chrono::steady_clock;
using NodeId = Dht::NodeId;

NodeId xor_distance(const NodeId& a, const uint8_t* b) {
    NodeId d{};
    for (size_t i = 0; i < d.size(); ++i) d[i] = a[i] ^ b[i];
    return d;
}

struct Candidate {
    PeerAddr addr;
    NodeId   distance{};
    bool     has_id    = false;
    bool     queried   = false;
    bool     responded = false;
};

// Ordering: nodes with a known id by XOR distance; unknown-id (bootstrap)
// nodes after them.
bool closer(const Candidate& a, const Candidate& b) {
    if (a.has_id != b.has_id) return a.has_id;
    return a.distance < b.distance;
}

struct Outstanding {
    PeerAddr          addr;
    Clock::time_point sent;
};

std::string make_get_peers(const NodeId& our_id, const SHA1::Digest& ih, const std::string& tid) {
    BDict a;
    a["id"]        = BValue(BString(reinterpret_cast<const char*>(our_id.data()), our_id.size()));
    a["info_hash"] = BValue(BString(reinterpret_cast<const char*>(ih.data()), ih.size()));

    BDict q;
    q["a"]  = BValue(std::move(a));
    q["q"]  = BValue(BString("get_peers"));
    q["t"]  = BValue(BString(tid));
    q["y"]  = BValue(BString("q"));
    q["ro"] = BValue(static_cast<BInt>(1));
    return encode(BValue(std::move(q)));
}

bool usable_addr(const PeerAddr& p, bool allow_loopback) {
    if (p.ip == 0 || p.port == 0) return false;
    const uint8_t* b = reinterpret_cast<const uint8_t*>(&p.ip);
    if (b[0] == 0 || b[0] >= 224) return false;      // this-net, multicast
    if (b[0] == 127 && !allow_loopback) return false;
    return true;
}

} // namespace

Dht::Dht() : Dht(Options{}) {}

Dht::Dht(Options opts) : opts_(std::move(opts)) {
    net::random_bytes(id_.data(), id_.size());
}

std::vector<std::pair<std::string, uint16_t>> Dht::default_bootstrap() {
    return dht_default_bootstrap();
}

std::vector<std::pair<std::string, uint16_t>> dht_default_bootstrap() {
    return {
        {"router.bittorrent.com", 6881},
        {"router.utorrent.com",   6881},
        {"dht.transmissionbt.com", 6881},
        {"dht.libtorrent.org",    25401},
    };
}

void Dht::add_node(const PeerAddr& node) {
    if (!usable_addr(node, opts_.allow_loopback)) return;
    std::lock_guard<std::mutex> lk(mutex_);
    for (const PeerAddr& p : seeds_)
        if (p == node) return;
    seeds_.push_back(node);
    if (seeds_.size() > 300) seeds_.erase(seeds_.begin());
}

size_t Dht::known_nodes() const {
    std::lock_guard<std::mutex> lk(mutex_);
    return seeds_.size();
}

void Dht::save_nodes(const std::string& path) const {
    std::string blob;
    {
        std::lock_guard<std::mutex> lk(mutex_);
        for (const PeerAddr& p : seeds_) blob += net::compact_peer(p);
    }
    if (blob.empty()) return;
    std::string tmp = path + ".tmp";
    int fd = ::open(tmp.c_str(), O_CREAT | O_WRONLY | O_TRUNC, 0644);
    if (fd < 0) return;
    ssize_t w = ::write(fd, blob.data(), blob.size());
    ::close(fd);
    if (w == static_cast<ssize_t>(blob.size())) ::rename(tmp.c_str(), path.c_str());
    else ::unlink(tmp.c_str());
}

void Dht::load_nodes(const std::string& path) {
    int fd = ::open(path.c_str(), O_RDONLY);
    if (fd < 0) return;
    std::string blob;
    char buf[4096];
    ssize_t n;
    while ((n = ::read(fd, buf, sizeof(buf))) > 0 && blob.size() < 64 * 1024)
        blob.append(buf, static_cast<size_t>(n));
    ::close(fd);
    for (const PeerAddr& p : net::parse_compact_peers(blob)) add_node(p);
}

std::vector<PeerAddr> Dht::get_peers(const SHA1::Digest& info_hash,
                                     const std::atomic<bool>& stop,
                                     int timeout_sec,
                                     size_t want)
{
    const auto deadline = Clock::now() + std::chrono::seconds(timeout_sec);
    const NodeId target = info_hash;

    std::vector<Candidate> cands;
    std::set<uint64_t>     seen_nodes;
    std::vector<PeerAddr>  peers;
    std::set<uint64_t>     seen_peers;

    auto add_candidate = [&](const PeerAddr& addr, const uint8_t* id) {
        if (!usable_addr(addr, opts_.allow_loopback)) return;
        if (!seen_nodes.insert(addr.key()).second) {
            if (id) {
                for (Candidate& c : cands) {
                    if (c.addr == addr && !c.has_id) {
                        c.distance = xor_distance(target, id);
                        c.has_id   = true;
                    }
                }
            }
            return;
        }
        Candidate c;
        c.addr = addr;
        if (id) {
            c.distance = xor_distance(target, id);
            c.has_id   = true;
        }
        cands.push_back(c);
    };

    // Seeds: remembered nodes first, then bootstrap routers.
    {
        std::lock_guard<std::mutex> lk(mutex_);
        for (const PeerAddr& p : seeds_) add_candidate(p, nullptr);
    }
    for (const auto& [host, port] : opts_.bootstrap) {
        try {
            for (uint32_t ip : net::resolve_ipv4(host)) {
                PeerAddr p;
                p.ip   = ip;
                p.port = port;
                add_candidate(p, nullptr);
            }
        } catch (...) {
            // Router unreachable / DNS failure: other seeds may still work.
        }
    }
    if (cands.empty()) return peers;

    int fd = net::udp_socket();
    struct FdCloser { int fd; ~FdCloser() { net::close_fd(fd); } } closer_guard{fd};

    std::map<std::string, Outstanding> outstanding;
    uint16_t next_tid = 0;
    net::random_bytes(&next_tid, sizeof(next_tid));

    auto send_query = [&](Candidate& c) {
        c.queried = true;
        std::string tid(2, '\0');
        tid[0] = static_cast<char>(next_tid >> 8);
        tid[1] = static_cast<char>(next_tid & 0xFF);
        ++next_tid;
        std::string msg = make_get_peers(id_, info_hash, tid);

        sockaddr_in to{};
        to.sin_family      = AF_INET;
        to.sin_addr.s_addr = c.addr.ip;
        to.sin_port        = htons(c.addr.port);
        if (::sendto(fd, msg.data(), msg.size(), 0,
                     reinterpret_cast<sockaddr*>(&to), sizeof(to)) >= 0) {
            outstanding[tid] = Outstanding{c.addr, Clock::now()};
        }
    };

    auto handle_datagram = [&](const char* data, size_t len, const PeerAddr& from) {
        BValue msg;
        try {
            msg = decode(std::string_view(data, len));
        } catch (...) {
            return;
        }
        if (!msg.is_dict()) return;
        const BDict& d = msg.as_dict();

        auto t_it = d.find("t");
        if (t_it == d.end() || !t_it->second.is_string()) return;
        auto o_it = outstanding.find(t_it->second.as_string());
        if (o_it == outstanding.end() || !(o_it->second.addr == from)) return;
        outstanding.erase(o_it);

        auto y_it = d.find("y");
        if (y_it == d.end() || !y_it->second.is_string() || y_it->second.as_string() != "r") return;
        auto r_it = d.find("r");
        if (r_it == d.end() || !r_it->second.is_dict()) return;
        const BDict& r = r_it->second.as_dict();

        auto id_it = r.find("id");
        if (id_it != r.end() && id_it->second.is_string() && id_it->second.as_string().size() == 20) {
            const uint8_t* id = reinterpret_cast<const uint8_t*>(id_it->second.as_string().data());
            add_candidate(from, id);
            for (Candidate& c : cands)
                if (c.addr == from) c.responded = true;
        }

        auto v_it = r.find("values");
        if (v_it != r.end() && v_it->second.is_list()) {
            for (const BValue& v : v_it->second.as_list()) {
                if (!v.is_string() || v.as_string().size() != 6) continue;
                for (const PeerAddr& p : net::parse_compact_peers(v.as_string()))
                    if (usable_addr(p, opts_.allow_loopback) && seen_peers.insert(p.key()).second) peers.push_back(p);
            }
        }

        auto n_it = r.find("nodes");
        if (n_it != r.end() && n_it->second.is_string()) {
            const std::string& nodes = n_it->second.as_string();
            for (size_t i = 0; i + 26 <= nodes.size(); i += 26) {
                PeerAddr p;
                std::memcpy(&p.ip, nodes.data() + i + 20, 4);
                p.port = static_cast<uint16_t>(
                    (static_cast<uint8_t>(nodes[i + 24]) << 8) | static_cast<uint8_t>(nodes[i + 25]));
                add_candidate(p, reinterpret_cast<const uint8_t*>(nodes.data() + i));
            }
        }
    };

    char buf[4096];
    while (!stop.load() && Clock::now() < deadline && peers.size() < want) {
        // Keep the candidate list sorted and bounded.
        std::sort(cands.begin(), cands.end(), closer);
        if (cands.size() > opts_.max_candidates) cands.resize(opts_.max_candidates);

        // Expire unanswered queries.
        auto now = Clock::now();
        for (auto it = outstanding.begin(); it != outstanding.end();) {
            if (now - it->second.sent > std::chrono::milliseconds(opts_.query_timeout_ms))
                it = outstanding.erase(it);
            else
                ++it;
        }

        // Convergence: the k closest id-known nodes have all been queried and
        // nothing is in flight.
        size_t checked = 0;
        bool   closest_done = true;
        for (const Candidate& c : cands) {
            if (!c.has_id) break;
            if (!c.queried) { closest_done = false; break; }
            if (++checked >= opts_.k) break;
        }
        bool any_unqueried = std::any_of(cands.begin(), cands.end(),
                                         [](const Candidate& c) { return !c.queried; });
        if (outstanding.empty() && (!any_unqueried || (checked >= opts_.k && closest_done)))
            break;

        // Fill the query window with the closest unqueried candidates.
        for (Candidate& c : cands) {
            if (static_cast<int>(outstanding.size()) >= opts_.alpha) break;
            if (!c.queried) send_query(c);
        }

        if (net::wait_readable(fd, 200) <= 0) continue;

        // Drain everything that is ready.
        for (;;) {
            sockaddr_in from{};
            socklen_t flen = sizeof(from);
            ssize_t n = ::recvfrom(fd, buf, sizeof(buf), MSG_DONTWAIT,
                                   reinterpret_cast<sockaddr*>(&from), &flen);
            if (n <= 0) break;
            PeerAddr src;
            src.ip   = from.sin_addr.s_addr;
            src.port = ntohs(from.sin_port);
            handle_datagram(buf, static_cast<size_t>(n), src);
        }
    }

    // Remember responsive nodes close to this target for the next lookup.
    {
        std::lock_guard<std::mutex> lk(mutex_);
        size_t added = 0;
        for (const Candidate& c : cands) {
            if (!c.responded) continue;
            bool known = false;
            for (const PeerAddr& p : seeds_) if (p == c.addr) { known = true; break; }
            if (!known) seeds_.push_back(c.addr);
            if (++added >= 64) break;
        }
        if (seeds_.size() > 300) seeds_.erase(seeds_.begin(), seeds_.begin() + static_cast<long>(seeds_.size() - 300));
    }

    return peers;
}

} // namespace bt
