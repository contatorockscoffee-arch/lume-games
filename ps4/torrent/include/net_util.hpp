// =============================================================================
// net_util.hpp — Small BSD-socket helpers shared by trackers, DHT and BEP 9
//
// Only POSIX/BSD APIs available in OpenOrbis (musl + libkernel) are used.
// =============================================================================

#pragma once

#include <cstdint>
#include <mutex>
#include <set>
#include <string>
#include <vector>

namespace bt {

/** IPv4 endpoint. `ip` is in network byte order, `port` in host order. */
struct PeerAddr {
    uint32_t ip   = 0;
    uint16_t port = 0;

    std::string ip_str() const;
    std::string str() const;   // "a.b.c.d:port"

    uint64_t key() const noexcept {
        return (static_cast<uint64_t>(ip) << 16) | port;
    }
    bool operator==(const PeerAddr& o) const noexcept { return ip == o.ip && port == o.port; }
};

namespace net {

/** Fill `len` bytes with non-cryptographic random data (ids, transaction ids). */
void random_bytes(void* out, size_t len);

/** Resolve an IPv4 host name (or dotted quad). Throws on failure. */
std::vector<uint32_t> resolve_ipv4(const std::string& host);

/** Parse "a.b.c.d:port" / "host:port". Returns false on bad syntax. */
bool split_host_port(const std::string& s, std::string& host, uint16_t& port);

/**
 * TCP connect with a hard timeout (non-blocking connect + select), then
 * restore blocking mode with SO_RCVTIMEO/SO_SNDTIMEO = io_timeout_sec.
 * Returns the fd or throws std::runtime_error.
 */
int tcp_connect(uint32_t ip_be, uint16_t port, int connect_timeout_sec, int io_timeout_sec);

/** Create an unbound/ephemeral UDP socket. Throws on failure. */
int udp_socket();

/** Wait until `fd` is readable. Returns >0 readable, 0 timeout, <0 error. */
int wait_readable(int fd, int timeout_ms);

/** Decode 6-byte compact peers (BEP 23). Invalid entries are skipped. */
std::vector<PeerAddr> parse_compact_peers(const std::string& data);

/** Encode a peer as 6 compact bytes. */
std::string compact_peer(const PeerAddr& p);

void close_fd(int fd) noexcept;

/**
 * Set of live sockets owned by one session. stop() calls shutdown_all() so
 * threads blocked in recv() wake up immediately instead of waiting for the
 * I/O timeout. Sockets registered after shutdown_all() are shut down at once.
 */
class SocketRegistry {
public:
    void add(int fd);
    void remove(int fd);
    void shutdown_all();
    void reset();   // allow new sockets again (session restart)
private:
    std::mutex    mutex_;
    std::set<int> fds_;
    bool          closed_ = false;
};

/** RAII: registers a socket for the lifetime of the guard. */
class SocketGuard {
public:
    SocketGuard(SocketRegistry* reg, int fd) : reg_(reg), fd_(fd) { if (reg_) reg_->add(fd_); }
    ~SocketGuard() { if (reg_) reg_->remove(fd_); }
    SocketGuard(const SocketGuard&) = delete;
    SocketGuard& operator=(const SocketGuard&) = delete;
private:
    SocketRegistry* reg_;
    int             fd_;
};

} // namespace net
} // namespace bt
