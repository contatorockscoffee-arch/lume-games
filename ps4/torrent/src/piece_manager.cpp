// =============================================================================
// piece_manager.cpp — Piece manager implementation
// =============================================================================

#include "piece_manager.hpp"

#include <dirent.h>     // opendir, mkdir
#include <fcntl.h>      // open, O_CREAT, O_WRONLY
#include <sys/stat.h>   // stat, mkdir
#include <unistd.h>     // write, close, lseek

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <stdexcept>

namespace bt {

// =============================================================================
// Constants
// =============================================================================

static constexpr uint32_t BLOCK_SIZE = 16 * 1024; // 16 KiB

// =============================================================================
// Constructor
// =============================================================================

PieceManager::PieceManager(const Metainfo& meta, const std::string& save_dir)
    : meta_(meta)
    , save_dir_(save_dir)
{
    // Pre-allocate metadata structure for each piece (buffers are allocated lazily)
    pieces_.reserve(meta.num_pieces());

    for (size_t i = 0; i < meta.num_pieces(); ++i) {
        int64_t  ps         = meta.piece_size(i);
        size_t   num_blocks = meta.num_blocks_in_piece(i);
        pieces_.emplace_back(static_cast<uint32_t>(i), ps, num_blocks);
    }

    // Create directories and pre-allocate files on the filesystem
    allocate_files();
}

// =============================================================================
// receive_block
// =============================================================================

bool PieceManager::receive_block(
    uint32_t piece_index,
    uint32_t begin,
    const std::vector<uint8_t>& data)
{
    std::lock_guard<std::mutex> lock(mutex_);

    if (piece_index >= pieces_.size())
        return false;

    Piece& p = pieces_[piece_index];

    // Ignore blocks for pieces already complete
    if (p.status == PieceStatus::Complete) return false;

    // Validate offset and size against piece length
    if (static_cast<int64_t>(begin) + static_cast<int64_t>(data.size()) > p.piece_len)
        return false;

    // Determine the block index; only whole, aligned blocks are accepted so a
    // misbehaving peer cannot mark a block received with partial data.
    if (begin % BLOCK_SIZE != 0)
        return false;
    uint32_t block_idx = begin / BLOCK_SIZE;
    if (block_idx >= p.blocks_received.size())
        return false;
    int64_t expected_len = std::min<int64_t>(BLOCK_SIZE, p.piece_len - static_cast<int64_t>(begin));
    if (static_cast<int64_t>(data.size()) != expected_len)
        return false;

    // Lazily allocate the piece buffer on the first received block
    if (p.data.empty()) {
        p.data.resize(static_cast<size_t>(p.piece_len), 0);
    }

    // Copy the block into the piece buffer
    std::memcpy(p.data.data() + begin, data.data(), data.size());

    // Mark the block as received (only count once)
    if (!p.blocks_received[block_idx]) {
        p.blocks_received[block_idx]  = true;
        p.blocks_requested[block_idx] = true;
        ++p.blocks_done;
        p.status = PieceStatus::Pending;
    }

    // Check if all blocks have arrived
    if (p.blocks_done == p.blocks_received.size()) {
        return verify_and_flush(p);
    }

    return false;
}

// =============================================================================
// verify_and_flush
// =============================================================================

bool PieceManager::verify_and_flush(Piece& p) {
    // Compute SHA1 of the accumulated data
    SHA1::Digest actual = SHA1::hash(p.data.data(), p.data.size());

    if (!SHA1::equal(actual, meta_.piece_hashes[p.index])) {
        // Hash mismatch — reset the piece for re-download and free buffer
        p.status      = PieceStatus::HashFail;
        p.blocks_done = 0;
        std::fill(p.blocks_received.begin(),  p.blocks_received.end(),  false);
        std::fill(p.blocks_requested.begin(), p.blocks_requested.end(), false);
        p.data.clear();
        p.data.shrink_to_fit();
        return false;
    }

    // Write to disk
    write_piece(p.index, p.data);

    // Free the buffer memory (data no longer needed)
    p.data.clear();
    p.data.shrink_to_fit();
    p.status = PieceStatus::Complete;

    done_count_.fetch_add(1, std::memory_order_relaxed);
    bytes_done_.fetch_add(p.piece_len, std::memory_order_relaxed);
    return true;
}

// =============================================================================
// write_piece — write a piece to the correct files (single or multi-file)
// =============================================================================

void PieceManager::write_piece(uint32_t piece_index, const std::vector<uint8_t>& data) {
    // Global offset of this piece in the concatenated byte stream
    int64_t piece_global_begin = static_cast<int64_t>(piece_index) * meta_.piece_length;
    int64_t piece_global_end   = piece_global_begin + static_cast<int64_t>(data.size());

    // Iterate over files that overlap with this piece's range
    for (const FileEntry& file : meta_.files) {
        int64_t file_begin = file.offset;
        int64_t file_end   = file.offset + file.length;

        // No overlap with this piece?
        if (file_end <= piece_global_begin) continue;
        if (file_begin >= piece_global_end) break;  // Files are sorted by offset

        // Overlap interval in global coordinates
        int64_t overlap_begin = std::max(piece_global_begin, file_begin);
        int64_t overlap_end   = std::min(piece_global_end,   file_end);

        // Offset within the piece buffer
        int64_t piece_offset = overlap_begin - piece_global_begin;
        // Offset within the file
        int64_t file_offset  = overlap_begin - file_begin;
        // Number of bytes to write
        int64_t write_len    = overlap_end - overlap_begin;

        std::string path = path_for(file);

        // Open the file for writing (must already exist after allocate_files)
        int fd = ::open(path.c_str(), O_WRONLY);
        if (fd < 0)
            throw std::runtime_error("piece_manager: failed to open for writing: " + path);

        // Seek to the correct offset
        if (::lseek(fd, static_cast<off_t>(file_offset), SEEK_SET) < 0) {
            ::close(fd);
            throw std::runtime_error("piece_manager: lseek() failed on: " + path);
        }

        // Write with loop to handle partial writes
        const uint8_t* src = data.data() + piece_offset;
        size_t         rem = static_cast<size_t>(write_len);
        while (rem > 0) {
            ssize_t written = ::write(fd, src, rem);
            if (written <= 0) {
                ::close(fd);
                throw std::runtime_error("piece_manager: write() failed on: " + path);
            }
            src += written;
            rem -= static_cast<size_t>(written);
        }

        ::close(fd);
    }
}

// =============================================================================
// allocate_files — create directories and sparse files
// =============================================================================

// Helper: create a directory and all parents (mkdir -p)
static void mkdir_p(const std::string& path) {
    for (size_t i = 1; i <= path.size(); ++i) {
        if (i == path.size() || path[i] == '/') {
            std::string sub = path.substr(0, i);
            ::mkdir(sub.c_str(), 0755); // Ignore error if already exists
        }
    }
}

std::string PieceManager::path_for(const FileEntry& file) const {
    if (meta_.is_single_file()) return save_dir_ + '/' + meta_.name;
    return save_dir_ + '/' + meta_.name + '/' + file.path_str();
}

std::vector<std::string> PieceManager::file_paths() const {
    std::vector<std::string> out;
    out.reserve(meta_.files.size());
    for (const FileEntry& f : meta_.files) out.push_back(path_for(f));
    return out;
}

void PieceManager::allocate_files() {
    // Never truncate or overwrite existing data: a previous session's pieces
    // are kept so they can be verified and resumed. Files are only extended
    // (sparse) to their final size when they are shorter.
    for (const FileEntry& file : meta_.files) {
        std::string path = path_for(file);
        auto slash = path.rfind('/');
        if (slash != std::string::npos && slash > 0) mkdir_p(path.substr(0, slash));

        struct stat st{};
        bool existed = (::stat(path.c_str(), &st) == 0);
        if (existed) files_preexisted_ = true;

        int fd = ::open(path.c_str(), O_CREAT | O_WRONLY, 0644);
        if (fd < 0)
            throw std::runtime_error("piece_manager: could not create: " + path);

        if (file.length > 0 && (!existed || st.st_size < file.length)) {
            if (::lseek(fd, static_cast<off_t>(file.length - 1), SEEK_SET) < 0) {
                ::close(fd);
                throw std::runtime_error("piece_manager: lseek() failed on: " + path);
            }
            uint8_t zero = 0;
            if (::write(fd, &zero, 1) != 1) {
                ::close(fd);
                throw std::runtime_error("piece_manager: not enough space for: " + path);
            }
        }
        ::close(fd);
    }
}

// =============================================================================
// Resume support
// =============================================================================

namespace {
constexpr char RESUME_MAGIC[8] = {'L', 'U', 'M', 'E', 'R', 'E', 'S', '1'};
}

bool PieceManager::read_piece(uint32_t piece_index, std::vector<uint8_t>& out) const {
    int64_t piece_begin = static_cast<int64_t>(piece_index) * meta_.piece_length;
    int64_t piece_len   = meta_.piece_size(piece_index);
    int64_t piece_end   = piece_begin + piece_len;
    out.assign(static_cast<size_t>(piece_len), 0);

    for (const FileEntry& file : meta_.files) {
        int64_t file_begin = file.offset;
        int64_t file_end   = file.offset + file.length;
        if (file_end <= piece_begin) continue;
        if (file_begin >= piece_end) break;

        int64_t ob = std::max(piece_begin, file_begin);
        int64_t oe = std::min(piece_end, file_end);

        std::string path = path_for(file);
        int fd = ::open(path.c_str(), O_RDONLY);
        if (fd < 0) return false;
        if (::lseek(fd, static_cast<off_t>(ob - file_begin), SEEK_SET) < 0) {
            ::close(fd);
            return false;
        }
        uint8_t* dst = out.data() + (ob - piece_begin);
        size_t   rem = static_cast<size_t>(oe - ob);
        while (rem > 0) {
            ssize_t got = ::read(fd, dst, rem);
            if (got <= 0) {
                ::close(fd);
                return false;
            }
            dst += got;
            rem -= static_cast<size_t>(got);
        }
        ::close(fd);
    }
    return true;
}

bool PieceManager::verify_on_disk(Piece& p) {
    if (p.status == PieceStatus::Complete) return true;
    std::vector<uint8_t> buf;
    if (!read_piece(p.index, buf)) return false;
    if (!SHA1::equal(SHA1::hash(buf.data(), buf.size()), meta_.piece_hashes[p.index]))
        return false;

    p.status      = PieceStatus::Complete;
    p.blocks_done = static_cast<uint32_t>(p.blocks_received.size());
    std::fill(p.blocks_received.begin(),  p.blocks_received.end(),  true);
    std::fill(p.blocks_requested.begin(), p.blocks_requested.end(), true);
    p.data.clear();
    p.data.shrink_to_fit();
    done_count_.fetch_add(1, std::memory_order_relaxed);
    bytes_done_.fetch_add(p.piece_len, std::memory_order_relaxed);
    return true;
}

size_t PieceManager::load_resume(const std::string& resume_path) {
    int fd = ::open(resume_path.c_str(), O_RDONLY);
    if (fd < 0) return 0;

    size_t bf_len = (pieces_.size() + 7) / 8;
    std::vector<uint8_t> blob(sizeof(RESUME_MAGIC) + 20 + bf_len);
    ssize_t got = ::read(fd, blob.data(), blob.size());
    ::close(fd);
    if (got != static_cast<ssize_t>(blob.size())) return 0;
    if (std::memcmp(blob.data(), RESUME_MAGIC, sizeof(RESUME_MAGIC)) != 0) return 0;
    if (std::memcmp(blob.data() + sizeof(RESUME_MAGIC), meta_.info_hash.data(), 20) != 0) return 0;

    const uint8_t* bf = blob.data() + sizeof(RESUME_MAGIC) + 20;
    std::lock_guard<std::mutex> lock(mutex_);
    size_t restored = 0;
    for (Piece& p : pieces_) {
        if (!(bf[p.index / 8] & (0x80 >> (p.index % 8)))) continue;
        if (verify_on_disk(p)) ++restored;
    }
    return restored;
}

bool PieceManager::save_resume(const std::string& resume_path) const {
    std::vector<uint8_t> bf = our_bitfield();
    std::string tmp = resume_path + ".tmp";
    int fd = ::open(tmp.c_str(), O_CREAT | O_WRONLY | O_TRUNC, 0644);
    if (fd < 0) return false;
    bool ok = ::write(fd, RESUME_MAGIC, sizeof(RESUME_MAGIC)) == static_cast<ssize_t>(sizeof(RESUME_MAGIC)) &&
              ::write(fd, meta_.info_hash.data(), 20) == 20 &&
              ::write(fd, bf.data(), bf.size()) == static_cast<ssize_t>(bf.size());
    ::close(fd);
    if (!ok || ::rename(tmp.c_str(), resume_path.c_str()) != 0) {
        ::unlink(tmp.c_str());
        return false;
    }
    return true;
}

size_t PieceManager::recheck_all() {
    std::lock_guard<std::mutex> lock(mutex_);
    size_t restored = 0;
    for (Piece& p : pieces_)
        if (p.status != PieceStatus::Complete && verify_on_disk(p)) ++restored;
    return restored;
}

void PieceManager::remove_files() const {
    for (const FileEntry& f : meta_.files) ::unlink(path_for(f).c_str());
    if (meta_.is_single_file()) return;

    // Remove now-empty directories, deepest first (rmdir fails on non-empty).
    std::vector<std::string> dirs;
    for (const FileEntry& f : meta_.files) {
        std::string d = save_dir_ + '/' + meta_.name;
        dirs.push_back(d);
        for (size_t i = 0; i + 1 < f.path.size(); ++i) {
            d += '/' + f.path[i];
            dirs.push_back(d);
        }
    }
    std::sort(dirs.begin(), dirs.end(),
              [](const std::string& a, const std::string& b) { return a.size() > b.size(); });
    dirs.erase(std::unique(dirs.begin(), dirs.end()), dirs.end());
    for (const std::string& d : dirs) ::rmdir(d.c_str());
}

// =============================================================================
// next_request — select the next block to request
// =============================================================================

std::optional<BlockRequest> PieceManager::next_request(
    const std::vector<uint8_t>& peer_bitfield)
{
    std::lock_guard<std::mutex> lock(mutex_);

    // 2.4.5: cada peça em andamento guarda a peça INTEIRA na memória (p.data) até
    // completar. Em torrents de 20–30 GB as peças têm 8–16 MB; com 30 peers
    // abrindo peças diferentes o app passava de centenas de MB, o PS4 fechava o
    // app e, ao reabrir, a barra voltava a 0% enquanto conferia o que já tinha.
    // Agora: primeiro completa as peças já abertas; só abre peça nova enquanto o
    // total aberto estiver abaixo de kMaxOpenBytes (mínimo 2 peças, para peças
    // maiores que o limite).
    constexpr int64_t kMaxOpenBytes = 96LL * 1024 * 1024;
    // "Aberta" = já recebeu ou já pediu algum bloco (Pending é marcado no primeiro pedido).
    // Peça completa já foi para o disco e não conta: contando, todo torrent parava ao chegar a kMaxOpenBytes.
    // Checagem O(1) por peça: torrents de 30 GB têm milhares de peças e isto roda a cada bloco pedido.
    auto is_open = [](const Piece& p) {
        return p.status != PieceStatus::Complete &&
               (p.status == PieceStatus::Pending || p.blocks_done > 0 || !p.data.empty());
    };
    auto request_block = [](Piece& p, size_t bi) {
        p.blocks_requested[bi] = true;
        p.status = PieceStatus::Pending;
        uint32_t begin = static_cast<uint32_t>(bi) * BLOCK_SIZE;
        int64_t  remaining = p.piece_len - static_cast<int64_t>(begin);
        uint32_t block_len = static_cast<uint32_t>(
            std::min(remaining, static_cast<int64_t>(BLOCK_SIZE)));
        return BlockRequest{p.index, begin, block_len};
    };

    int64_t open_bytes = 0; int open_count = 0;
    for (const Piece& p : pieces_) if (is_open(p)) { open_bytes += p.piece_len; ++open_count; }

    // Pass 1a: a block nobody asked for yet, in a piece that is already open
    for (Piece& p : pieces_) {
        if (!is_open(p) || !peer_has_piece(peer_bitfield, p.index)) continue;
        for (size_t bi = 0; bi < p.blocks_received.size(); ++bi)
            if (!p.blocks_received[bi] && !p.blocks_requested[bi]) return request_block(p, bi);
    }

    // Pass 1b: open a new piece, only while the memory budget allows it
    if (open_bytes < kMaxOpenBytes || open_count < 2) {
        for (Piece& p : pieces_) {
            if (p.status == PieceStatus::Complete || is_open(p)) continue;
            if (!peer_has_piece(peer_bitfield, p.index)) continue;
            for (size_t bi = 0; bi < p.blocks_received.size(); ++bi)
                if (!p.blocks_received[bi] && !p.blocks_requested[bi]) return request_block(p, bi);
        }
    }

    // Pass 2 (Endgame fallback): if all missing blocks are already requested,
    // allow requesting an unreceived block so slow peers don't stall completion.
    // Só peças já abertas (não abre peça nova por aqui, para respeitar o limite).
    for (Piece& p : pieces_) {
        if (!is_open(p)) continue;
        if (!peer_has_piece(peer_bitfield, p.index)) continue;

        for (size_t bi = 0; bi < p.blocks_received.size(); ++bi) {
            if (p.blocks_received[bi]) continue;

            uint32_t begin = static_cast<uint32_t>(bi) * BLOCK_SIZE;
            int64_t  remaining = p.piece_len - static_cast<int64_t>(begin);
            uint32_t block_len = static_cast<uint32_t>(
                std::min(remaining, static_cast<int64_t>(BLOCK_SIZE)));

            return BlockRequest{p.index, begin, block_len};
        }
    }

    return std::nullopt; // Nothing to request
}

// =============================================================================
// release_requests — unmark blocks that were in-flight on a choked/dropped peer
// =============================================================================

void PieceManager::release_requests(const std::vector<BlockRequest>& requests) {
    std::lock_guard<std::mutex> lock(mutex_);

    for (const BlockRequest& req : requests) {
        if (req.piece_index >= pieces_.size()) continue;
        Piece& p = pieces_[req.piece_index];
        if (p.status == PieceStatus::Complete) continue;

        uint32_t bi = req.begin / BLOCK_SIZE;
        if (bi < p.blocks_requested.size() && !p.blocks_received[bi]) {
            p.blocks_requested[bi] = false;
        }
    }
}

// =============================================================================
// our_bitfield
// =============================================================================

std::vector<uint8_t> PieceManager::our_bitfield() const {
    std::lock_guard<std::mutex> lock(mutex_);

    // 1 bit per piece, rounded up to bytes
    size_t num_bytes = (pieces_.size() + 7) / 8;
    std::vector<uint8_t> bf(num_bytes, 0);

    for (size_t i = 0; i < pieces_.size(); ++i) {
        if (pieces_[i].status == PieceStatus::Complete) {
            // Bit at position i: byte = i/8, bit = 7 - (i%8) (MSB first)
            bf[i / 8] |= static_cast<uint8_t>(0x80 >> (i % 8));
        }
    }

    return bf;
}

// =============================================================================
// Progress
// =============================================================================

int64_t PieceManager::bytes_downloaded() const noexcept {
    return bytes_done_.load(std::memory_order_relaxed);
}

float PieceManager::progress_pct() const noexcept {
    if (meta_.total_length == 0) return 100.0f;
    float ratio = static_cast<float>(bytes_downloaded()) /
                  static_cast<float>(meta_.total_length);
    return std::min(100.0f, ratio * 100.0f);
}

// =============================================================================
// peer_has_piece
// =============================================================================

bool PieceManager::peer_has_piece(
    const std::vector<uint8_t>& bitfield, uint32_t index) noexcept
{
    size_t byte_idx = index / 8;
    if (byte_idx >= bitfield.size()) return false;
    return (bitfield[byte_idx] & (0x80 >> (index % 8))) != 0;
}

} // namespace bt
