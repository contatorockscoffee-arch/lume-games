// =============================================================================
// metainfo.hpp — .torrent / info-dict parser (BEP 3 + BEP 12 + BEP 9)
//
// Supports:
//   - Single-file and multi-file torrents
//   - announce and announce-list (multi-tracker), or no tracker at all (DHT)
//   - Building the metainfo from a bare info dict obtained via BEP 9
//   - Automatic info_hash calculation (SHA1 of the raw info dict)
//   - Rejecting unsafe names/paths ("..", "/", empty) from untrusted metadata
// =============================================================================

#pragma once

#include "bencode.hpp"
#include "sha1.hpp"

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace bt {

struct FileEntry {
    std::vector<std::string> path;    // Path components (no separator)
    int64_t                  length = 0;
    int64_t                  offset = 0;  // Offset from the start of the torrent

    std::string path_str() const;
};

struct Metainfo {
    std::string announce;                                 // May be empty (DHT-only)
    std::vector<std::vector<std::string>> announce_list;  // BEP 12

    std::string name;
    int64_t     piece_length = 0;
    int64_t     total_length = 0;

    std::vector<SHA1::Digest> piece_hashes;
    std::vector<FileEntry>    files;

    SHA1::Digest info_hash{};

    // Exact bytes of the bencoded info dict (needed to serve/cache metadata)
    std::string raw_info;

    bool is_single_file() const noexcept {
        return files.size() == 1 && files[0].path.empty();
    }

    size_t num_pieces() const noexcept { return piece_hashes.size(); }

    int64_t piece_size(size_t index) const noexcept {
        if (index + 1 < num_pieces()) return piece_length;
        return total_length - static_cast<int64_t>(index) * piece_length;
    }

    size_t num_blocks_in_piece(size_t index) const noexcept {
        static constexpr int64_t BLOCK_SIZE = 16 * 1024;
        int64_t ps = piece_size(index);
        return static_cast<size_t>((ps + BLOCK_SIZE - 1) / BLOCK_SIZE);
    }

    /** All tracker URLs (announce + announce-list), deduplicated, in order. */
    std::vector<std::string> all_trackers() const;

    /** Add trackers (e.g. magnet tr=) that are not yet known. */
    void add_trackers(const std::vector<std::string>& urls);

    /** Serialize as a .torrent file (announce/announce-list + raw info). */
    std::string to_torrent_file() const;

    /** Parse a complete .torrent file. */
    static Metainfo parse(const std::string& raw);

    /**
     * Build from a raw info dict received through BEP 9.
     * @param expected  The info-hash from the magnet; checked against SHA1(raw_info).
     */
    static Metainfo from_info_dict(const std::string& raw_info,
                                   const SHA1::Digest& expected,
                                   const std::vector<std::string>& trackers);
};

/** True if `component` is safe as a single path element on disk. */
bool is_safe_path_component(const std::string& component) noexcept;

} // namespace bt
