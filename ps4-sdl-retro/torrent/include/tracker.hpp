// =============================================================================
// tracker.hpp — BitTorrent tracker clients
//
//   - HTTP trackers (BEP 3, compact BEP 23 and dictionary peers)
//   - UDP trackers  (BEP 15)
//
// Implemented over BSD sockets (no libcurl) for OpenOrbis. HTTPS trackers are
// skipped (no TLS in this backend); they simply count as "unsupported".
// =============================================================================

#pragma once

#include "metainfo.hpp"
#include "net_util.hpp"

#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace bt {

struct TrackerResponse {
    int32_t               interval     = 1800;
    int32_t               min_interval = 0;
    int32_t               complete     = 0;   // Seeders
    int32_t               incomplete   = 0;   // Leechers
    std::vector<PeerAddr> peers;

    std::string failure;  // Non-empty on tracker error

    bool ok() const noexcept { return failure.empty(); }
};

/** Everything a tracker needs; independent of whether metadata is known. */
struct AnnounceRequest {
    SHA1::Digest info_hash{};
    std::string  peer_id;         // 20 bytes
    uint16_t     port       = 0;
    int64_t      uploaded   = 0;
    int64_t      downloaded = 0;
    int64_t      left       = 0;  // Use a large value when size is unknown (magnet)
    std::string  event;           // "started" | "stopped" | "completed" | ""
    int          numwant    = 80;
};

/** True for http:// and udp:// URLs (the schemes this backend can talk to). */
bool tracker_url_supported(const std::string& url) noexcept;

/** Announce to one tracker URL (http:// or udp://). Throws on failure. */
TrackerResponse announce_one(const std::string& url, const AnnounceRequest& req);

/**
 * Announce to every supported URL and merge the peers (deduplicated).
 * Never throws; `failure` is set only when no tracker answered.
 */
TrackerResponse announce_all(const std::vector<std::string>& urls, const AnnounceRequest& req);

/** Compatibility wrapper used by the original .torrent-only code path. */
TrackerResponse tracker_announce(
    const Metainfo&    metainfo,
    const std::string& peer_id,
    uint16_t           port,
    int64_t            uploaded,
    int64_t            downloaded,
    int64_t            left,
    const std::string& event = "started");

std::string url_encode(std::string_view raw);

} // namespace bt
