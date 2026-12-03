// =============================================================================
// session.hpp — BitTorrent download session orchestrator
//
// A Session downloads one torrent, started either from a .torrent file or a
// magnet URI:
//
//   1. Resolving   (magnet only) peers come from trackers (HTTP/UDP), DHT and
//                  x.pe hints; the info dict is fetched with BEP 9 and verified
//                  against the info-hash. It is cached as <state>/<hash>.torrent
//                  so a resumed magnet does not need to fetch it again.
//   2. Checking    pieces listed in <state>/<hash>.resume are re-verified.
//   3. Downloading peer workers request blocks; PieceManager verifies SHA1 and
//                  writes straight into save_dir.
//   4. Done / Stopped / Failed
//
// stop() is "pause": files and resume data are kept. After start() returns,
// remove_downloaded_files() implements "cancel".
// =============================================================================

#pragma once

#include "dht.hpp"
#include "magnet.hpp"
#include "metainfo.hpp"
#include "net_util.hpp"
#include "piece_manager.hpp"
#include "tracker.hpp"

#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <set>
#include <string>
#include <thread>
#include <utility>
#include <vector>

namespace bt {

enum class SessionPhase : int {
    Idle        = 0,
    Resolving   = 1,   // fetching metadata for a magnet
    Checking    = 2,   // verifying data from a previous run
    Downloading = 3,
    Done        = 4,
    Stopped     = 5,
    Failed      = 6,
};

struct ProgressInfo {
    float        pct          = 0;   // 0.0 – 100.0
    int64_t      bytes_done   = 0;   // Verified bytes
    int64_t      bytes_total  = 0;   // 0 while metadata is unknown
    int          peers_active = 0;   // Connected peer workers
    int          peers_known  = 0;   // Distinct peers discovered so far
    int          seeders      = 0;   // From last tracker announce
    int          leechers     = 0;
    double       speed_bps    = 0;
    SessionPhase phase        = SessionPhase::Idle;
};

using ProgressCallback = std::function<void(const ProgressInfo&)>;

struct SessionOptions {
    /** Where .torrent cache, .resume and DHT nodes are kept.
     *  Empty → "<save_dir>/.lume-torrent". */
    std::string state_dir;

    int  max_peers            = 30;
    bool enable_dht           = true;
    int  metadata_timeout_sec = 600;   // magnet: give up after this (0 = never)

    /** DHT bootstrap override (empty → public routers). */
    std::vector<std::pair<std::string, uint16_t>> dht_bootstrap;
    bool dht_allow_loopback = false;   // tests only
};

class Session {
public:
    static constexpr uint16_t LOCAL_PORT = 0;   // leech only: no listening socket

    /** From a .torrent file on disk. */
    Session(const std::string& torrent_path, const std::string& save_dir,
            SessionOptions opts = SessionOptions());

    /** From a magnet link (metadata is resolved inside start()). */
    Session(const MagnetLink& magnet, const std::string& save_dir,
            SessionOptions opts = SessionOptions());

    ~Session();

    Session(const Session&)            = delete;
    Session& operator=(const Session&) = delete;

    void set_progress_callback(ProgressCallback cb);

    /**
     * Run the session. Blocks until completion, stop(), or a fatal error.
     * @throws std::runtime_error on unrecoverable failure (message is
     *         suitable for the UI).
     */
    void start();

    /** Pause: thread-safe, returns immediately; start() unwinds quickly. */
    void stop() noexcept;

    /** Cancel helper: delete data, resume and cached metadata. Call after start() returned. */
    void remove_downloaded_files();

    bool         is_complete() const noexcept;
    bool         is_running()  const noexcept { return running_.load(); }
    SessionPhase phase()       const noexcept { return phase_.load(); }
    bool         has_metadata() const noexcept { return pm_ptr_.load() != nullptr; }

    const SHA1::Digest& info_hash() const noexcept { return info_hash_; }
    std::string info_hash_hex() const { return SHA1::to_hex(info_hash_); }

    /** Torrent name once known, otherwise the magnet's dn (may be empty). */
    std::string display_name() const;

    /** Only valid when has_metadata(). */
    const Metainfo& metainfo() const { return *meta_; }

private:
    struct PeerRecord {
        PeerAddr                              addr;
        std::chrono::steady_clock::time_point last_attempt{};
        int                                   failures = 0;
        bool                                  tried    = false;
    };

    SessionOptions                 opts_;
    std::string                    save_dir_;
    std::string                    state_dir_;
    std::string                    peer_id_;
    SHA1::Digest                   info_hash_{};
    std::string                    magnet_name_;
    int64_t                        magnet_length_ = -1;

    std::unique_ptr<Metainfo>      meta_;
    std::unique_ptr<PieceManager>  pm_;
    std::atomic<PieceManager*>     pm_ptr_{nullptr};
    std::unique_ptr<Dht>           dht_;

    ProgressCallback               progress_cb_;

    std::atomic<bool>              running_{false};
    std::atomic<bool>              stop_requested_{false};
    std::atomic<SessionPhase>      phase_{SessionPhase::Idle};

    // Wakes sleeping helper threads on stop()
    std::mutex                     wake_mutex_;
    std::condition_variable        wake_cv_;

    net::SocketRegistry            sockets_;

    // Trackers (+ last stats)
    mutable std::mutex             tracker_mutex_;
    std::vector<std::string>       trackers_;
    int32_t                        last_interval_ = 0;
    int32_t                        seeders_  = 0;
    int32_t                        leechers_ = 0;

    // Peer pool
    mutable std::mutex             peers_mutex_;
    std::map<uint64_t, PeerRecord> known_peers_;
    std::set<uint64_t>             active_peers_;
    std::atomic<int>               peers_active_{0};

    // Fatal error raised from a worker thread (e.g. disk full)
    std::mutex                     error_mutex_;
    std::string                    fatal_error_;

    // ---- helpers ----
    static std::string generate_peer_id();
    static std::string read_file(const std::string& path);
    static bool        write_file_atomic(const std::string& path, const std::string& data);

    void init_common();
    bool sleep_or_stop(int seconds);     // false if stop requested
    bool should_run() const noexcept;    // !stop && !complete
    void set_fatal(const std::string& msg);

    std::string cache_torrent_path() const;
    std::string resume_path() const;
    std::string dht_nodes_path() const;

    // Peer pool
    void add_peers(const std::vector<PeerAddr>& peers);
    std::optional<PeerAddr> next_peer();
    void release_peer(const PeerAddr& addr, bool success);
    int  peers_known() const;

    // Phases
    bool try_load_cached_metadata();
    void resolve_metadata();
    void open_storage();
    void run_peer_pool();

    // Threads
    void tracker_thread();
    void dht_thread();
    void progress_thread();
    void peer_worker(PeerAddr addr);

    AnnounceRequest make_announce(const std::string& event) const;
    ProgressInfo    snapshot(double speed) const;
};

} // namespace bt
