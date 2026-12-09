// =============================================================================
// tracker.cpp — HTTP (BEP 3) and UDP (BEP 15) tracker clients
// =============================================================================

#include "tracker.hpp"
#include "bencode.hpp"

#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/types.h>
#include <unistd.h>

#include <algorithm>
#include <cstring>
#include <set>
#include <stdexcept>
#include <thread>

namespace bt {

std::string url_encode(std::string_view raw) {
    static constexpr char HEX[] = "0123456789ABCDEF";
    std::string result;
    result.reserve(raw.size() * 3);
    for (unsigned char c : raw) {
        bool unreserved =
            (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') ||
            (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == '~';
        if (unreserved) {
            result += static_cast<char>(c);
        } else {
            result += '%';
            result += HEX[c >> 4];
            result += HEX[c & 0x0F];
        }
    }
    return result;
}

bool tracker_url_supported(const std::string& url) noexcept {
    return url.rfind("http://", 0) == 0 || url.rfind("udp://", 0) == 0;
}

namespace {

constexpr int    TRACKER_TIMEOUT_SEC = 15;
constexpr size_t MAX_HTTP_RESPONSE   = 2 * 1024 * 1024;

struct ParsedUrl {
    std::string host;
    uint16_t    port = 0;
    std::string path;  // Includes leading '/'
};

ParsedUrl parse_url(const std::string& url, const std::string& scheme, uint16_t default_port) {
    if (url.rfind(scheme, 0) != 0)
        throw std::runtime_error("tracker: unsupported URL: " + url);

    std::string rest = url.substr(scheme.size());
    ParsedUrl result;
    auto slash = rest.find('/');
    std::string host_port = (slash != std::string::npos) ? rest.substr(0, slash) : rest;
    result.path = (slash != std::string::npos) ? rest.substr(slash) : "/";

    auto colon = host_port.rfind(':');
    if (colon != std::string::npos) {
        if (!net::split_host_port(host_port, result.host, result.port))
            throw std::runtime_error("tracker: bad host:port in " + url);
    } else {
        result.host = host_port;
        result.port = default_port;
    }
    if (result.host.empty())
        throw std::runtime_error("tracker: empty host in " + url);
    return result;
}

// -------------------------------------------------------------------------
// HTTP
// -------------------------------------------------------------------------

std::string build_query_string(const AnnounceRequest& req) {
    std::string ih_raw(reinterpret_cast<const char*>(req.info_hash.data()), 20);
    std::string pid_raw(req.peer_id.data(), std::min(req.peer_id.size(), size_t(20)));

    std::string qs;
    qs.reserve(256);
    qs += "info_hash=";   qs += url_encode(ih_raw);
    qs += "&peer_id=";    qs += url_encode(pid_raw);
    qs += "&port=";       qs += std::to_string(req.port);
    qs += "&uploaded=";   qs += std::to_string(req.uploaded);
    qs += "&downloaded="; qs += std::to_string(req.downloaded);
    qs += "&left=";       qs += std::to_string(std::max<int64_t>(0, req.left));
    qs += "&compact=1";
    qs += "&numwant=";    qs += std::to_string(req.numwant);
    if (!req.event.empty()) {
        qs += "&event=";
        qs += req.event;
    }
    return qs;
}

void send_all(int fd, const char* data, size_t len) {
    while (len > 0) {
        ssize_t sent = ::send(fd, data, len, 0);
        if (sent <= 0) throw std::runtime_error("tracker: send() failed");
        data += sent;
        len  -= static_cast<size_t>(sent);
    }
}

std::string http_get(const ParsedUrl& url, const std::string& qs) {
    std::string request;
    request.reserve(512);
    request += "GET ";
    request += url.path;
    request += (url.path.find('?') == std::string::npos) ? '?' : '&';
    request += qs;
    request += " HTTP/1.0\r\nHost: ";
    request += url.host;
    if (url.port != 80) {
        request += ':';
        request += std::to_string(url.port);
    }
    request += "\r\nUser-Agent: Lume/2.0\r\nAccept: */*\r\nConnection: close\r\n\r\n";

    std::vector<uint32_t> ips = net::resolve_ipv4(url.host);
    int fd = net::tcp_connect(ips.front(), url.port, TRACKER_TIMEOUT_SEC, TRACKER_TIMEOUT_SEC);

    std::string response;
    try {
        send_all(fd, request.data(), request.size());
        char buf[4096];
        ssize_t n;
        while ((n = ::recv(fd, buf, sizeof(buf), 0)) > 0) {
            response.append(buf, static_cast<size_t>(n));
            if (response.size() > MAX_HTTP_RESPONSE)
                throw std::runtime_error("tracker: HTTP response too large");
        }
    } catch (...) {
        ::close(fd);
        throw;
    }
    ::close(fd);
    return response;
}

std::string_view extract_body(std::string_view response) {
    // Status line check: anything but 2xx is a failure.
    if (response.rfind("HTTP/", 0) == 0) {
        auto sp = response.find(' ');
        if (sp != std::string_view::npos && sp + 1 < response.size() && response[sp + 1] != '2')
            throw std::runtime_error("tracker: HTTP status " +
                                     std::string(response.substr(sp + 1, 3)));
    }
    auto sep = response.find("\r\n\r\n");
    if (sep != std::string_view::npos) return response.substr(sep + 4);
    auto sep_lf = response.find("\n\n");
    if (sep_lf != std::string_view::npos) return response.substr(sep_lf + 2);
    throw std::runtime_error("tracker: invalid HTTP response (no header separator)");
}

std::vector<PeerAddr> parse_dict_peers(const BList& list) {
    std::vector<PeerAddr> peers;
    for (const BValue& item : list) {
        if (!item.is_dict()) continue;
        const BDict& pd = item.as_dict();
        auto ip_it   = pd.find("ip");
        auto port_it = pd.find("port");
        if (ip_it == pd.end() || !ip_it->second.is_string()) continue;
        if (port_it == pd.end() || !port_it->second.is_int()) continue;
        struct in_addr in{};
        if (inet_aton(ip_it->second.as_string().c_str(), &in) == 0) continue;
        int64_t port = port_it->second.as_int();
        if (in.s_addr == 0 || port <= 0 || port > 65535) continue;
        PeerAddr p;
        p.ip   = in.s_addr;
        p.port = static_cast<uint16_t>(port);
        peers.push_back(p);
    }
    return peers;
}

TrackerResponse announce_http(const std::string& announce_url, const AnnounceRequest& req) {
    ParsedUrl   url  = parse_url(announce_url, "http://", 80);
    std::string raw  = http_get(url, build_query_string(req));
    auto        body = extract_body(raw);

    BValue bv = decode(body);
    if (!bv.is_dict())
        throw std::runtime_error("tracker: response is not a bencode dictionary");

    const BDict& d = bv.as_dict();
    TrackerResponse tr{};

    auto fail_it = d.find("failure reason");
    if (fail_it != d.end() && fail_it->second.is_string()) {
        tr.failure = fail_it->second.as_string();
        return tr;
    }

    auto get_int = [&](const std::string& key, int32_t def) -> int32_t {
        auto it = d.find(key);
        return (it != d.end() && it->second.is_int())
                   ? static_cast<int32_t>(it->second.as_int())
                   : def;
    };

    tr.interval     = get_int("interval", 1800);
    tr.min_interval = get_int("min interval", 0);
    tr.complete     = get_int("complete", 0);
    tr.incomplete   = get_int("incomplete", 0);

    auto peers_it = d.find("peers");
    if (peers_it != d.end()) {
        if (peers_it->second.is_string())
            tr.peers = net::parse_compact_peers(peers_it->second.as_string());
        else if (peers_it->second.is_list())
            tr.peers = parse_dict_peers(peers_it->second.as_list());
    }
    return tr;
}

// -------------------------------------------------------------------------
// UDP (BEP 15)
// -------------------------------------------------------------------------

void put_u32(uint8_t* p, uint32_t v) {
    p[0] = static_cast<uint8_t>(v >> 24); p[1] = static_cast<uint8_t>(v >> 16);
    p[2] = static_cast<uint8_t>(v >> 8);  p[3] = static_cast<uint8_t>(v);
}
void put_u64(uint8_t* p, uint64_t v) {
    put_u32(p, static_cast<uint32_t>(v >> 32));
    put_u32(p + 4, static_cast<uint32_t>(v));
}
uint32_t get_u32(const uint8_t* p) {
    return (static_cast<uint32_t>(p[0]) << 24) | (static_cast<uint32_t>(p[1]) << 16) |
           (static_cast<uint32_t>(p[2]) << 8)  |  static_cast<uint32_t>(p[3]);
}
uint64_t get_u64(const uint8_t* p) {
    return (static_cast<uint64_t>(get_u32(p)) << 32) | get_u32(p + 4);
}

struct UdpSocket {
    int fd;
    UdpSocket() : fd(net::udp_socket()) {}
    ~UdpSocket() { net::close_fd(fd); }
};

// Send `req` and wait for a datagram from `to` whose transaction id matches.
// Retries with growing timeouts (shortened from BEP 15's 15·2^n for a console UI).
std::vector<uint8_t> udp_transact(int fd, const sockaddr_in& to,
                                  const uint8_t* req, size_t req_len, uint32_t tid) {
    static constexpr int TIMEOUTS_MS[] = {3000, 6000, 9000};
    uint8_t buf[2048];

    for (int timeout_ms : TIMEOUTS_MS) {
        if (::sendto(fd, req, req_len, 0, reinterpret_cast<const sockaddr*>(&to), sizeof(to)) < 0)
            throw std::runtime_error("tracker(udp): sendto() failed");

        int remaining = timeout_ms;
        while (remaining > 0) {
            int slice = std::min(remaining, 500);
            remaining -= slice;
            if (net::wait_readable(fd, slice) <= 0) continue;

            sockaddr_in from{};
            socklen_t   flen = sizeof(from);
            ssize_t n = ::recvfrom(fd, buf, sizeof(buf), 0,
                                   reinterpret_cast<sockaddr*>(&from), &flen);
            if (n < 8) continue;
            if (from.sin_addr.s_addr != to.sin_addr.s_addr || from.sin_port != to.sin_port) continue;
            if (get_u32(buf + 4) != tid) continue;
            return std::vector<uint8_t>(buf, buf + n);
        }
    }
    throw std::runtime_error("tracker(udp): no response");
}

TrackerResponse announce_udp(const std::string& announce_url, const AnnounceRequest& req) {
    ParsedUrl url = parse_url(announce_url, "udp://", 80);
    std::vector<uint32_t> ips = net::resolve_ipv4(url.host);

    sockaddr_in to{};
    to.sin_family      = AF_INET;
    to.sin_addr.s_addr = ips.front();
    to.sin_port        = htons(url.port);

    UdpSocket sock;

    // 1. connect
    uint32_t tid = 0;
    net::random_bytes(&tid, sizeof(tid));
    uint8_t creq[16];
    put_u64(creq, 0x41727101980ULL);   // protocol id
    put_u32(creq + 8, 0);              // action: connect
    put_u32(creq + 12, tid);
    std::vector<uint8_t> cres = udp_transact(sock.fd, to, creq, sizeof(creq), tid);
    uint32_t action = get_u32(cres.data());
    if (action == 3)
        throw std::runtime_error("tracker(udp): " +
                                 std::string(cres.begin() + 8, cres.end()));
    if (action != 0 || cres.size() < 16)
        throw std::runtime_error("tracker(udp): bad connect response");
    uint64_t connection_id = get_u64(cres.data() + 8);

    // 2. announce
    net::random_bytes(&tid, sizeof(tid));
    uint8_t areq[98]{};
    put_u64(areq, connection_id);
    put_u32(areq + 8, 1);              // action: announce
    put_u32(areq + 12, tid);
    std::memcpy(areq + 16, req.info_hash.data(), 20);
    std::memcpy(areq + 36, req.peer_id.data(), std::min(req.peer_id.size(), size_t(20)));
    put_u64(areq + 56, static_cast<uint64_t>(std::max<int64_t>(0, req.downloaded)));
    put_u64(areq + 64, static_cast<uint64_t>(std::max<int64_t>(0, req.left)));
    put_u64(areq + 72, static_cast<uint64_t>(std::max<int64_t>(0, req.uploaded)));
    uint32_t ev = 0;
    if (req.event == "completed")    ev = 1;
    else if (req.event == "started") ev = 2;
    else if (req.event == "stopped") ev = 3;
    put_u32(areq + 80, ev);
    put_u32(areq + 84, 0);             // IP: default
    uint32_t key = 0;
    net::random_bytes(&key, sizeof(key));
    put_u32(areq + 88, key);
    put_u32(areq + 92, static_cast<uint32_t>(req.numwant));
    areq[96] = static_cast<uint8_t>(req.port >> 8);
    areq[97] = static_cast<uint8_t>(req.port);

    std::vector<uint8_t> ares = udp_transact(sock.fd, to, areq, sizeof(areq), tid);
    action = get_u32(ares.data());
    TrackerResponse tr{};
    if (action == 3) {
        tr.failure = std::string(ares.begin() + 8, ares.end());
        return tr;
    }
    if (action != 1 || ares.size() < 20)
        throw std::runtime_error("tracker(udp): bad announce response");

    tr.interval   = static_cast<int32_t>(get_u32(ares.data() + 8));
    tr.incomplete = static_cast<int32_t>(get_u32(ares.data() + 12));
    tr.complete   = static_cast<int32_t>(get_u32(ares.data() + 16));
    tr.peers = net::parse_compact_peers(
        std::string(reinterpret_cast<const char*>(ares.data() + 20), ares.size() - 20));
    return tr;
}

} // anonymous namespace

TrackerResponse announce_one(const std::string& url, const AnnounceRequest& req) {
    if (url.rfind("http://", 0) == 0) return announce_http(url, req);
    if (url.rfind("udp://", 0) == 0)  return announce_udp(url, req);
    throw std::runtime_error("tracker: unsupported scheme: " + url);
}

TrackerResponse announce_all(const std::vector<std::string>& urls, const AnnounceRequest& req) {
    TrackerResponse merged{};
    std::set<uint64_t> seen;
    bool any_ok = false;
    std::string last_error = "no supported tracker (http:// or udp://)";
    int32_t best_interval = 0;

    // Query trackers concurrently (bounded) so a few dead UDP trackers do not
    // add up to minutes of waiting.
    static constexpr size_t MAX_PARALLEL = 12;
    std::vector<std::string> usable;
    for (const std::string& url : urls)
        if (tracker_url_supported(url) && usable.size() < 48) usable.push_back(url);

    struct Result {
        TrackerResponse tr;
        std::string     error;
    };
    std::vector<Result> results(usable.size());

    for (size_t base = 0; base < usable.size(); base += MAX_PARALLEL) {
        std::vector<std::thread> threads;
        size_t end = std::min(usable.size(), base + MAX_PARALLEL);
        threads.reserve(end - base);
        for (size_t i = base; i < end; ++i) {
          // PS4 2.6.5: sem linha livre, este tracker fica para a próxima vez (antes o erro fechava o Lume)
          try {
            threads.emplace_back([&, i]() {
                try {
                    results[i].tr = announce_one(usable[i], req);
                } catch (const std::exception& e) {
                    results[i].error = e.what();
                } catch (...) {
                    results[i].error = "unknown error";
                }
            });
          } catch (...) { results[i].error = "sem linha livre"; }
        }
        for (auto& t : threads) t.join();
    }

    for (const Result& r : results) {
        if (!r.error.empty()) {
            last_error = r.error;
            continue;
        }
        {
            const TrackerResponse& tr = r.tr;
            if (!tr.ok()) {
                last_error = tr.failure;
                continue;
            }
            any_ok = true;
            merged.complete   = std::max(merged.complete, tr.complete);
            merged.incomplete = std::max(merged.incomplete, tr.incomplete);
            if (tr.interval > 0 && (best_interval == 0 || tr.interval < best_interval))
                best_interval = tr.interval;
            for (const PeerAddr& p : tr.peers)
                if (seen.insert(p.key()).second) merged.peers.push_back(p);
        }
    }

    if (!any_ok) merged.failure = last_error;
    if (best_interval > 0) merged.interval = best_interval;
    return merged;
}

TrackerResponse tracker_announce(
    const Metainfo& metainfo, const std::string& peer_id, uint16_t port,
    int64_t uploaded, int64_t downloaded, int64_t left, const std::string& event)
{
    AnnounceRequest req;
    req.info_hash  = metainfo.info_hash;
    req.peer_id    = peer_id;
    req.port       = port;
    req.uploaded   = uploaded;
    req.downloaded = downloaded;
    req.left       = left;
    req.event      = event;

    TrackerResponse tr = announce_all(metainfo.all_trackers(), req);
    if (!tr.ok())
        throw std::runtime_error("tracker: all trackers failed (last error: " + tr.failure + ")");
    return tr;
}

} // namespace bt
