#pragma once

// Small C ABI used by the Lume UI/download queue. The BitTorrent engine is
// kept out of main.cpp so the existing HTTP/FTP/install paths stay unchanged.
//
// One torrent runs at a time (the Lume queue serialises downloads). Call the
// bridge from a single thread (the UI/queue thread). All calls
// are thread-safe and never block the render loop for long:
//   - start/pause/cancel return quickly (pause/cancel wait for workers, which
//     are interrupted by closing their sockets).
//   - get_status is a cheap copy, safe to call every frame.

#ifdef __cplusplus
extern "C" {
#endif

#define LUME_TORRENT_DEFAULT_DIR "/data/lume2/downloads"

enum {
    LUME_TORRENT_IDLE        = 0,
    LUME_TORRENT_RESOLVING   = 1,  // magnet: looking for peers / metadata (BEP 9)
    LUME_TORRENT_DOWNLOADING = 2,
    LUME_TORRENT_DONE        = 3,
    LUME_TORRENT_FAILED      = 4,
    LUME_TORRENT_PAUSED      = 5,  // files + resume data kept
    LUME_TORRENT_CHECKING    = 6,  // verifying pieces from a previous run
    LUME_TORRENT_CANCELLED   = 7,  // stopped and files removed
};

typedef struct LumeTorrentStatus {
    int state;             // LUME_TORRENT_*
    float progress;        // 0..1
    long long bytes_done;
    long long bytes_total; // 0 while a magnet's size is unknown
    int peers;             // connected peers
    int seeders;
    int leechers;
    double speed_bps;
    char name[256];
    char note[256];        // human-readable status / error (pt-BR)
    // ---- added with magnet/DHT support ----
    int peers_known;       // distinct peers discovered (trackers + DHT + x.pe)
    int has_metadata;      // 1 once name/size/files are known
    char info_hash[41];    // lowercase hex
} LumeTorrentStatus;

// Starts one session. `source` is either a magnet URI ("magnet:?xt=urn:btih:")
// or a path to a .torrent file. `save_dir` NULL/"" → LUME_TORRENT_DEFAULT_DIR.
// Starting the same source again after a pause resumes it.
// Returns 0 on success, -1 bad args, -2 a session is already active,
// -3 invalid source (see status.note).
int lume_torrent_start(const char* source, const char* save_dir);

// Pause: stop transferring, keep files and resume data.
void lume_torrent_pause(void);

// Cancel: stop; when delete_files != 0 also delete the downloaded files,
// resume data and cached metadata.
void lume_torrent_cancel(int delete_files);

// Backwards-compatible alias of lume_torrent_pause().
void lume_torrent_stop(void);

void lume_torrent_get_status(LumeTorrentStatus* out);

// UI helper: 1 if `uri` is a magnet this backend can handle, else 0 and a
// reason in `err` (pt-BR) when err != NULL.
int lume_torrent_check_magnet(const char* uri, char* err, int err_len);

#ifdef __cplusplus
}
#endif
