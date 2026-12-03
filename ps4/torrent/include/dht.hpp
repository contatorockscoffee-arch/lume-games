// =============================================================================
// dht.hpp — Mainline DHT client (BEP 5), read-only (BEP 43)
//
// The PS4 backend does not accept incoming connections, so this is a pure
// client: it performs iterative `get_peers` lookups to discover peers for an
// info-hash and never stores data for others. Every query carries "ro": 1 so
// well-behaved nodes do not add us to their routing tables.
//
// No background thread: each lookup opens its own UDP socket and runs until a
// deadline, enough peers, or convergence. Good nodes are remembered between
// lookups (and can be persisted) to speed up the next bootstrap.
// =============================================================================

#pragma once

#include "net_util.hpp"
#include "sha1.hpp"

#include <array>
#include <atomic>
#include <cstdint>
#include <mutex>
#include <string>
#include <utility>
#include <vector>

namespace bt {

/** Well-known public DHT bootstrap routers (host, port). */
std::vector<std::pair<std::string, uint16_t>> dht_default_bootstrap();

class Dht {
public:
    using NodeId = std::array<uint8_t, 20>;

    struct Options {
        // host, port — resolved at lookup time
        std::vector<std::pair<std::string, uint16_t>> bootstrap = dht_default_bootstrap();
        int    alpha              = 8;     // parallel queries
        size_t k                  = 8;     // closest nodes that must answer
        int    query_timeout_ms   = 2000;
        size_t max_candidates     = 512;
        bool   allow_loopback     = false; // tests only
    };

    Dht();
    explicit Dht(Options opts);

    /** Well-known public bootstrap routers. */
    static std::vector<std::pair<std::string, uint16_t>> default_bootstrap();

    /** Add a node we learned about (e.g. a peer's PORT message). Thread-safe. */
    void add_node(const PeerAddr& node);

    /**
     * Iterative get_peers lookup.
     * @param timeout_sec  hard deadline
     * @param want         stop early after this many distinct peers
     */
    std::vector<PeerAddr> get_peers(const SHA1::Digest& info_hash,
                                     const std::atomic<bool>& stop,
                                     int timeout_sec = 30,
                                     size_t want = 200);

    size_t known_nodes() const;

    /** Persist / restore known good nodes (compact 6-byte entries). */
    void save_nodes(const std::string& path) const;
    void load_nodes(const std::string& path);

    const NodeId& node_id() const noexcept { return id_; }

private:
    Options                 opts_;
    NodeId                  id_{};
    mutable std::mutex      mutex_;
    std::vector<PeerAddr>   seeds_;   // good nodes from earlier lookups / PORT messages
};

} // namespace bt
