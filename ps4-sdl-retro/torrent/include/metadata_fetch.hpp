// =============================================================================
// metadata_fetch.hpp — BEP 9 metadata exchange over BEP 10 extended messages
//
// Given only an info-hash (from a magnet), download the bencoded `info`
// dictionary from a peer, piece by piece (16 KiB each), and verify that
// SHA1(info) == info-hash before anything else trusts it.
// =============================================================================

#pragma once

#include "net_util.hpp"
#include "sha1.hpp"

#include <atomic>
#include <cstdint>
#include <functional>
#include <optional>
#include <string>

namespace bt {

/** Local id we assign to ut_metadata in our extension handshake. */
constexpr uint8_t LOCAL_UT_METADATA_ID = 3;

/** Metadata block size fixed by BEP 9. */
constexpr size_t METADATA_PIECE_SIZE = 16 * 1024;

/** Refuse metadata larger than this (hostile peers / RAM on PS4). */
constexpr int64_t MAX_METADATA_SIZE = 32LL * 1024 * 1024;

/** Our BEP 10 extension handshake payload (also used by tests). */
std::string build_extension_handshake(int64_t metadata_size = -1);

/**
 * Connect to `peer` and try to obtain the metadata.
 *
 * @param stop         Checked between messages; set it to abort quickly.
 * @param on_dht_port  Optional: called if the peer announces its DHT port.
 * @return the raw info dict, already verified against `info_hash`, or
 *         std::nullopt if this peer cannot provide it.
 */
std::optional<std::string> fetch_metadata_from_peer(
    const PeerAddr&                       peer,
    const SHA1::Digest&                   info_hash,
    const std::string&                    our_peer_id,
    const std::atomic<bool>&              stop,
    const std::function<void(uint16_t)>&  on_dht_port = {},
    net::SocketRegistry*                  sockets     = nullptr);

} // namespace bt
