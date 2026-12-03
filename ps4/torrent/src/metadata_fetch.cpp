// =============================================================================
// metadata_fetch.cpp — BEP 9 metadata exchange
// =============================================================================

#include "metadata_fetch.hpp"
#include "bencode.hpp"
#include "peer_wire.hpp"

#include <algorithm>
#include <chrono>
#include <stdexcept>
#include <vector>

namespace bt {

std::string build_extension_handshake(int64_t metadata_size) {
    BDict m;
    m["ut_metadata"] = BValue(static_cast<BInt>(LOCAL_UT_METADATA_ID));

    BDict hs;
    hs["m"] = BValue(std::move(m));
    hs["v"] = BValue(BString("Lume 2.0"));
    hs["reqq"] = BValue(static_cast<BInt>(250));
    if (metadata_size > 0) hs["metadata_size"] = BValue(static_cast<BInt>(metadata_size));
    return encode(BValue(std::move(hs)));
}

namespace {

std::string metadata_request(uint32_t piece) {
    BDict d;
    d["msg_type"] = BValue(static_cast<BInt>(0));
    d["piece"]    = BValue(static_cast<BInt>(piece));
    return encode(BValue(std::move(d)));
}

int64_t dict_int(const BDict& d, const char* key, int64_t def) {
    auto it = d.find(key);
    return (it != d.end() && it->second.is_int()) ? it->second.as_int() : def;
}

} // namespace

std::optional<std::string> fetch_metadata_from_peer(
    const PeerAddr&                      peer,
    const SHA1::Digest&                  info_hash,
    const std::string&                   our_peer_id,
    const std::atomic<bool>&             stop,
    const std::function<void(uint16_t)>& on_dht_port,
    net::SocketRegistry*                 sockets)
{
    using Clock = std::chrono::steady_clock;
    const auto deadline = Clock::now() + std::chrono::seconds(90);

    try {
        PeerConnection conn;
        conn.connect(peer.ip, peer.port);
        // Declared after `conn`: unregistered before the socket is closed.
        net::SocketGuard guard(sockets, conn.fd());

        if (!conn.handshake(info_hash, our_peer_id)) return std::nullopt;
        if (!conn.supports_extensions()) return std::nullopt;

        conn.send_extended(0, build_extension_handshake());

        uint8_t  peer_ut_id     = 0;
        int64_t  metadata_size  = -1;
        size_t   num_pieces     = 0;
        size_t   next_to_request = 0;
        size_t   received       = 0;
        std::string metadata;
        std::vector<bool> have;

        static constexpr size_t WINDOW = 16;
        size_t in_flight = 0;

        auto pump_requests = [&]() {
            while (in_flight < WINDOW && next_to_request < num_pieces) {
                conn.send_extended(peer_ut_id, metadata_request(static_cast<uint32_t>(next_to_request)));
                ++next_to_request;
                ++in_flight;
            }
        };

        while (!stop.load() && Clock::now() < deadline) {
            auto msg_opt = conn.read_message();
            if (!msg_opt) continue;  // keep-alive
            const PeerMessage& msg = *msg_opt;

            if (msg.type == MsgType::Port) {
                if (on_dht_port && msg.dht_port) on_dht_port(msg.dht_port);
                continue;
            }
            if (msg.type != MsgType::Extended) continue;

            if (msg.ext_id == 0) {
                // Extension handshake from the peer
                BValue hs = decode(msg.ext_payload);
                if (!hs.is_dict()) return std::nullopt;
                const BDict& d = hs.as_dict();
                auto m_it = d.find("m");
                if (m_it == d.end() || !m_it->second.is_dict()) return std::nullopt;
                int64_t id = dict_int(m_it->second.as_dict(), "ut_metadata", 0);
                metadata_size = dict_int(d, "metadata_size", -1);
                if (id <= 0 || id > 255) return std::nullopt;
                if (metadata_size <= 0 || metadata_size > MAX_METADATA_SIZE) return std::nullopt;

                peer_ut_id = static_cast<uint8_t>(id);
                num_pieces = static_cast<size_t>(
                    (metadata_size + static_cast<int64_t>(METADATA_PIECE_SIZE) - 1) /
                    static_cast<int64_t>(METADATA_PIECE_SIZE));
                metadata.assign(static_cast<size_t>(metadata_size), '\0');
                have.assign(num_pieces, false);
                pump_requests();
                continue;
            }

            if (msg.ext_id != LOCAL_UT_METADATA_ID || peer_ut_id == 0) continue;

            size_t dict_len = 0;
            BValue head = decode_prefix(msg.ext_payload, &dict_len);
            if (!head.is_dict()) return std::nullopt;
            const BDict& h = head.as_dict();
            int64_t type  = dict_int(h, "msg_type", -1);
            int64_t piece = dict_int(h, "piece", -1);

            if (type == 2) return std::nullopt;            // reject: peer lacks metadata
            if (type != 1) continue;
            if (piece < 0 || static_cast<size_t>(piece) >= num_pieces) return std::nullopt;

            size_t idx      = static_cast<size_t>(piece);
            size_t offset   = idx * METADATA_PIECE_SIZE;
            size_t expected = std::min(METADATA_PIECE_SIZE,
                                       static_cast<size_t>(metadata_size) - offset);
            size_t data_len = msg.ext_payload.size() - dict_len;
            if (data_len != expected) return std::nullopt;

            if (in_flight > 0) --in_flight;
            if (!have[idx]) {
                metadata.replace(offset, expected, msg.ext_payload, dict_len, expected);
                have[idx] = true;
                ++received;
            }

            if (received == num_pieces) {
                SHA1::Digest got = SHA1::hash(metadata.data(), metadata.size());
                if (!SHA1::equal(got, info_hash)) return std::nullopt;  // poisoned
                return metadata;
            }
            pump_requests();
        }
    } catch (const std::exception&) {
        // Unreachable / misbehaving peer — caller tries the next one.
    }
    return std::nullopt;
}

} // namespace bt
