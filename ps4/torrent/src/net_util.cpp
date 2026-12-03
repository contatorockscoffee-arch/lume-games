// =============================================================================
// net_util.cpp — BSD socket helpers
// =============================================================================

#include "net_util.hpp"

#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <sys/types.h>
#include <unistd.h>

#include <atomic>
#include <chrono>
#include <cstring>
#include <ctime>
#include <mutex>
#include <stdexcept>

namespace bt {

std::string PeerAddr::ip_str() const {
    const uint8_t* b = reinterpret_cast<const uint8_t*>(&ip);
    return std::to_string(b[0]) + "." + std::to_string(b[1]) + "." +
           std::to_string(b[2]) + "." + std::to_string(b[3]);
}

std::string PeerAddr::str() const {
    return ip_str() + ":" + std::to_string(port);
}

namespace net {

namespace {

// xorshift64* seeded from wall clock, monotonic clock and an address.
// Used for node ids, peer ids and transaction ids — not for cryptography.
std::mutex g_rng_mutex;
uint64_t   g_rng_state = 0;

uint64_t next_random() {
    std::lock_guard<std::mutex> lk(g_rng_mutex);
    if (g_rng_state == 0) {
        uint64_t seed = static_cast<uint64_t>(std::time(nullptr));
        seed ^= static_cast<uint64_t>(
            std::chrono::steady_clock::now().time_since_epoch().count()) * 0x9E3779B97F4A7C15ull;
        seed ^= reinterpret_cast<uintptr_t>(&seed);
        int fd = ::open("/dev/urandom", O_RDONLY);
        if (fd >= 0) {
            uint64_t extra = 0;
            if (::read(fd, &extra, sizeof(extra)) == static_cast<ssize_t>(sizeof(extra)))
                seed ^= extra;
            ::close(fd);
        }
        g_rng_state = seed ? seed : 0x2545F4914F6CDD1Dull;
    }
    uint64_t x = g_rng_state;
    x ^= x >> 12;
    x ^= x << 25;
    x ^= x >> 27;
    g_rng_state = x;
    return x * 0x2545F4914F6CDD1Dull;
}

} // namespace

void random_bytes(void* out, size_t len) {
    uint8_t* p = static_cast<uint8_t*>(out);
    while (len > 0) {
        uint64_t r = next_random();
        size_t n = len < sizeof(r) ? len : sizeof(r);
        std::memcpy(p, &r, n);
        p   += n;
        len -= n;
    }
}

std::vector<uint32_t> resolve_ipv4(const std::string& host) {
    std::vector<uint32_t> out;

    struct in_addr literal{};
    if (inet_aton(host.c_str(), &literal) != 0) {
        out.push_back(literal.s_addr);
        return out;
    }

    struct addrinfo hints{};
    hints.ai_family = AF_INET;
    struct addrinfo* res = nullptr;
    if (getaddrinfo(host.c_str(), nullptr, &hints, &res) != 0 || !res)
        throw std::runtime_error("net: DNS failure for " + host);

    for (struct addrinfo* it = res; it; it = it->ai_next) {
        if (it->ai_family != AF_INET || !it->ai_addr) continue;
        auto* sin = reinterpret_cast<struct sockaddr_in*>(it->ai_addr);
        out.push_back(sin->sin_addr.s_addr);
    }
    freeaddrinfo(res);

    if (out.empty())
        throw std::runtime_error("net: no IPv4 address for " + host);
    return out;
}

bool split_host_port(const std::string& s, std::string& host, uint16_t& port) {
    auto colon = s.rfind(':');
    if (colon == std::string::npos || colon == 0 || colon + 1 >= s.size()) return false;
    host = s.substr(0, colon);
    unsigned long v = 0;
    for (size_t i = colon + 1; i < s.size(); ++i) {
        char c = s[i];
        if (c < '0' || c > '9') return false;
        v = v * 10 + static_cast<unsigned long>(c - '0');
        if (v > 65535) return false;
    }
    if (v == 0) return false;
    port = static_cast<uint16_t>(v);
    return true;
}

static void set_io_timeouts(int fd, int sec) {
    struct timeval tv{};
    tv.tv_sec  = sec;
    tv.tv_usec = 0;
    ::setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    ::setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
}

int tcp_connect(uint32_t ip_be, uint16_t port, int connect_timeout_sec, int io_timeout_sec) {
    int fd = ::socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (fd < 0) throw std::runtime_error("net: socket() failed");

    int flags = ::fcntl(fd, F_GETFL, 0);
    if (flags >= 0) ::fcntl(fd, F_SETFL, flags | O_NONBLOCK);

    struct sockaddr_in addr{};
    addr.sin_family      = AF_INET;
    addr.sin_addr.s_addr = ip_be;
    addr.sin_port        = htons(port);

    int rc = ::connect(fd, reinterpret_cast<struct sockaddr*>(&addr), sizeof(addr));
    if (rc < 0 && errno != EINPROGRESS) {
        ::close(fd);
        throw std::runtime_error("net: connect() failed");
    }

    if (rc < 0) {
        fd_set wfds;
        FD_ZERO(&wfds);
        FD_SET(fd, &wfds);
        struct timeval tv{};
        tv.tv_sec = connect_timeout_sec;
        int sel = ::select(fd + 1, nullptr, &wfds, nullptr, &tv);
        if (sel <= 0) {
            ::close(fd);
            throw std::runtime_error("net: connect() timed out");
        }
        int err = 0;
        socklen_t len = sizeof(err);
        if (::getsockopt(fd, SOL_SOCKET, SO_ERROR, &err, &len) < 0 || err != 0) {
            ::close(fd);
            throw std::runtime_error("net: connect() refused");
        }
    }

    if (flags >= 0) ::fcntl(fd, F_SETFL, flags & ~O_NONBLOCK);
    set_io_timeouts(fd, io_timeout_sec);
    return fd;
}

int udp_socket() {
    int fd = ::socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (fd < 0) throw std::runtime_error("net: udp socket() failed");

    struct sockaddr_in local{};
    local.sin_family      = AF_INET;
    local.sin_addr.s_addr = htonl(INADDR_ANY);
    local.sin_port        = 0;
    if (::bind(fd, reinterpret_cast<struct sockaddr*>(&local), sizeof(local)) < 0) {
        ::close(fd);
        throw std::runtime_error("net: udp bind() failed");
    }
    return fd;
}

int wait_readable(int fd, int timeout_ms) {
    fd_set rfds;
    FD_ZERO(&rfds);
    FD_SET(fd, &rfds);
    struct timeval tv{};
    tv.tv_sec  = timeout_ms / 1000;
    tv.tv_usec = (timeout_ms % 1000) * 1000;
    return ::select(fd + 1, &rfds, nullptr, nullptr, &tv);
}

std::vector<PeerAddr> parse_compact_peers(const std::string& data) {
    std::vector<PeerAddr> peers;
    peers.reserve(data.size() / 6);
    for (size_t i = 0; i + 6 <= data.size(); i += 6) {
        PeerAddr p;
        std::memcpy(&p.ip, data.data() + i, 4);
        p.port = static_cast<uint16_t>(
            (static_cast<uint8_t>(data[i + 4]) << 8) | static_cast<uint8_t>(data[i + 5]));
        if (p.ip != 0 && p.port != 0) peers.push_back(p);
    }
    return peers;
}

std::string compact_peer(const PeerAddr& p) {
    std::string out(6, '\0');
    std::memcpy(&out[0], &p.ip, 4);
    out[4] = static_cast<char>((p.port >> 8) & 0xFF);
    out[5] = static_cast<char>(p.port & 0xFF);
    return out;
}

void close_fd(int fd) noexcept {
    if (fd >= 0) ::close(fd);
}

void SocketRegistry::add(int fd) {
    if (fd < 0) return;
    std::lock_guard<std::mutex> lk(mutex_);
    if (closed_) {
        ::shutdown(fd, SHUT_RDWR);
        return;
    }
    fds_.insert(fd);
}

void SocketRegistry::remove(int fd) {
    std::lock_guard<std::mutex> lk(mutex_);
    fds_.erase(fd);
}

void SocketRegistry::shutdown_all() {
    std::lock_guard<std::mutex> lk(mutex_);
    closed_ = true;
    for (int fd : fds_) ::shutdown(fd, SHUT_RDWR);
}

void SocketRegistry::reset() {
    std::lock_guard<std::mutex> lk(mutex_);
    closed_ = false;
    fds_.clear();
}

} // namespace net
} // namespace bt
