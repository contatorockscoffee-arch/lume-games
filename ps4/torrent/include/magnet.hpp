// =============================================================================
// magnet.hpp — Magnet URI parser (BEP 9 §Magnet URI format)
//
//   magnet:?xt=urn:btih:<info-hash>&dn=<name>&tr=<tracker>&x.pe=<host:port>
//
// <info-hash> is accepted as 40 hex characters or 32 base32 characters.
// BitTorrent v2-only magnets (urn:btmh) are rejected with a clear error.
// =============================================================================

#pragma once

#include "net_util.hpp"
#include "sha1.hpp"

#include <cstdint>
#include <string>
#include <vector>

namespace bt {

struct MagnetLink {
    SHA1::Digest             info_hash{};
    std::string              display_name;   // dn (may be empty)
    std::vector<std::string> trackers;       // tr (deduplicated, order kept)
    std::vector<std::string> peer_hints;     // x.pe "host:port" (unresolved)
    int64_t                  exact_length = -1; // xl (-1 when absent)

    std::string info_hash_hex() const { return SHA1::to_hex(info_hash); }

    /**
     * Parse a magnet URI.
     * @throws std::runtime_error with a human-readable reason on bad input.
     */
    static MagnetLink parse(const std::string& uri);

    static bool looks_like_magnet(const std::string& s) noexcept;
};

/** Percent-decode (RFC 3986). When plus_is_space, '+' becomes ' '. */
std::string percent_decode(const std::string& in, bool plus_is_space);

} // namespace bt
