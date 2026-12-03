// =============================================================================
// piece_manager.hpp — Torrent piece manager
//
// Responsibilities:
//   - Track which pieces have been downloaded and verified
//   - Verify the integrity of each piece via SHA1
//   - Build the bitfield to announce to peers
//   - Select the next piece/block to request without duplicating in-flight blocks
//   - Lazily allocate piece buffers to avoid exhausting PS4 RAM on large torrents
//   - Write received blocks to the destination file
//
// Thread-safety:
//   All public methods are protected by an internal mutex.
//   Safe to call from multiple peer threads simultaneously.
// =============================================================================

#pragma once

#include "metainfo.hpp"
#include "sha1.hpp"

#include <atomic>
#include <cstdint>
#include <mutex>
#include <optional>
#include <string>
#include <vector>

namespace bt {

// =============================================================================
// Individual piece state
// =============================================================================

enum class PieceStatus : uint8_t {
    Missing    = 0,   // Not owned and not being downloaded
    Pending    = 1,   // Blocks currently being downloaded
    Complete   = 2,   // All blocks received and SHA1 verified
    HashFail   = 3,   // Received but SHA1 mismatch — will be re-downloaded
};

/**
 * Represents a piece being downloaded.
 * Each piece is divided into 16 KiB blocks (BLOCK_SIZE).
 * Buffer memory (`data`) is allocated lazily when the first block arrives
 * and freed immediately after flushing to disk.
 */
struct Piece {
    uint32_t              index;
    int64_t               piece_len;
    PieceStatus           status;
    std::vector<uint8_t>  data;              // Lazily allocated buffer accumulating blocks
    std::vector<bool>     blocks_received;   // Bitset: has block i arrived?
    std::vector<bool>     blocks_requested;  // Bitset: is block i currently in-flight?
    uint32_t              blocks_done;       // Counter to avoid verifying every loop

    explicit Piece(uint32_t idx, int64_t len, size_t num_blocks)
        : index(idx)
        , piece_len(len)
        , status(PieceStatus::Missing)
        , data()
        , blocks_received(num_blocks, false)
        , blocks_requested(num_blocks, false)
        , blocks_done(0)
    {}
};

// =============================================================================
// Block request — smallest download unit
// =============================================================================

struct BlockRequest {
    uint32_t piece_index;
    uint32_t begin;    // Byte offset within the piece
    uint32_t length;   // Block size (≤ 16 KiB)
};

// =============================================================================
// PieceManager
// =============================================================================

class PieceManager {
public:
    /**
     * @param meta      Torrent metainfo
     * @param save_dir  Directory where files will be written
     *                  (e.g. "/data/pkg/downloads" on a jailbroken PS4)
     */
    PieceManager(const Metainfo& meta, const std::string& save_dir);

    // -------------------------------------------------------------------------
    // Main interface (thread-safe)
    // -------------------------------------------------------------------------

    /**
     * Receive a data block from a peer.
     * If the piece completes, verify SHA1 and flush to disk.
     *
     * @return true   — piece complete and verified successfully
     * @return false  — block stored but piece still incomplete, or SHA1 failed
     */
    bool receive_block(uint32_t piece_index, uint32_t begin,
                       const std::vector<uint8_t>& data);

    /**
     * Select the next block to request for a specific peer and mark it in-flight.
     * Prioritizes unrequested blocks first; falls back to already-requested
     * unreceived blocks (endgame mode) if all missing blocks are in-flight.
     *
     * @param peer_bitfield   The peer's bitfield (which pieces it has)
     * @return BlockRequest   — block to request
     * @return std::nullopt   — nothing to request (download complete or peer has nothing useful)
     */
    std::optional<BlockRequest> next_request(const std::vector<uint8_t>& peer_bitfield);

    /**
     * Release in-flight block marks when a peer chokes us or disconnects.
     */
    void release_requests(const std::vector<BlockRequest>& requests);

    /**
     * Return our current bitfield (to send to the peer during handshake).
     * 1 bit per piece, MSB-first order.
     */
    std::vector<uint8_t> our_bitfield() const;

    // -------------------------------------------------------------------------
    // Progress
    // -------------------------------------------------------------------------

    size_t  pieces_total()    const noexcept { return pieces_.size(); }
    size_t  pieces_done()     const noexcept { return done_count_.load(); }
    bool    is_complete()     const noexcept { return done_count_.load() == pieces_.size(); }

    int64_t bytes_downloaded() const noexcept;
    int64_t bytes_total()      const noexcept { return meta_.total_length; }

    /** Percentage from 0.0 to 100.0 */
    float   progress_pct()     const noexcept;

    // -------------------------------------------------------------------------
    // Resume / cleanup
    // -------------------------------------------------------------------------

    /**
     * Load a resume file written by save_resume(). Every piece it marks as
     * complete is re-read from disk and SHA1-verified before being trusted.
     * @return number of pieces restored (0 if file missing/invalid)
     */
    size_t load_resume(const std::string& resume_path);

    /** Atomically write the completed-piece bitfield. */
    bool save_resume(const std::string& resume_path) const;

    /**
     * Verify every piece already on disk (slow; used only when the resume
     * file is missing but the files existed before this session).
     */
    size_t recheck_all();

    /** True if any target file already existed when the session opened. */
    bool files_preexisted() const noexcept { return files_preexisted_; }

    /** Full paths of every file of this torrent. */
    std::vector<std::string> file_paths() const;

    /** Delete downloaded files and now-empty directories (cancel). */
    void remove_files() const;

private:
    const Metainfo&           meta_;
    std::string               save_dir_;
    std::vector<Piece>        pieces_;
    std::atomic<size_t>       done_count_{0};
    std::atomic<int64_t>      bytes_done_{0};

    mutable std::mutex        mutex_;   // Protects pieces_
    bool                      files_preexisted_ = false;

    std::string path_for(const FileEntry& file) const;

    /** Read a piece back from disk. Returns false on short read. */
    bool read_piece(uint32_t piece_index, std::vector<uint8_t>& out) const;

    /** Verify the on-disk copy of a piece and mark it Complete. Mutex held. */
    bool verify_on_disk(Piece& p);

    // -------------------------------------------------------------------------
    // Internal helpers (called with mutex_ locked)
    // -------------------------------------------------------------------------

    /**
     * Verify SHA1 of a complete piece and, if OK, flush to disk.
     * On SHA1 failure, marks the piece as HashFail for re-download.
     */
    bool verify_and_flush(Piece& p);

    /**
     * Write the bytes of a piece to the correct files.
     * Handles pieces that cross file boundaries (multi-file mode).
     */
    void write_piece(uint32_t piece_index, const std::vector<uint8_t>& data);

    /**
     * Create the necessary directories and pre-allocate files.
     * Called from the constructor.
     */
    void allocate_files();

    /**
     * Check whether the peer has the piece at `index` based on its bitfield.
     */
    static bool peer_has_piece(const std::vector<uint8_t>& bitfield, uint32_t index) noexcept;
};

} // namespace bt
