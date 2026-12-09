#include "lume_torrent_bridge.hpp"
#include "magnet.hpp"
#include "session.hpp"

#include <atomic>
#include <cstdio>
#include <cstring>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <thread>

namespace {

std::mutex                   g_mutex;      // protects everything below
std::unique_ptr<bt::Session> g_session;
std::thread                  g_thread;
std::atomic<bool>            g_finished{true};
LumeTorrentStatus            g_status{};

void set_note(const char* text) {
    std::snprintf(g_status.note, sizeof(g_status.note), "%s", text);
}

int state_for(bt::SessionPhase p) {
    switch (p) {
    case bt::SessionPhase::Resolving:   return LUME_TORRENT_RESOLVING;
    case bt::SessionPhase::Checking:    return LUME_TORRENT_CHECKING;
    case bt::SessionPhase::Downloading: return LUME_TORRENT_DOWNLOADING;
    case bt::SessionPhase::Done:        return LUME_TORRENT_DONE;
    case bt::SessionPhase::Stopped:     return LUME_TORRENT_PAUSED;
    case bt::SessionPhase::Failed:      return LUME_TORRENT_FAILED;
    default:                            return LUME_TORRENT_RESOLVING;
    }
}

const char* note_for(int state) {
    switch (state) {
    case LUME_TORRENT_RESOLVING:   return "Procurando peers e metadados";
    case LUME_TORRENT_CHECKING:    return "Verificando partes já baixadas";
    case LUME_TORRENT_DOWNLOADING: return "Baixando";
    case LUME_TORRENT_DONE:        return "Torrent concluído";
    case LUME_TORRENT_PAUSED:      return "Pausado";
    default:                       return "";
    }
}

// Join a finished worker thread (and drop its session) so a new one can start.
// Caller holds g_mutex.
void reap_finished_locked() {
    if (g_thread.joinable() && g_finished.load()) {
        g_thread.join();
        g_session.reset();
    }
}

// Stop the active session and wait for its thread. Caller must NOT hold g_mutex.
std::unique_ptr<bt::Session> stop_and_join() {
    std::thread t;
    {
        std::lock_guard<std::mutex> lock(g_mutex);
        if (g_session) g_session->stop();
        t = std::move(g_thread);
    }
    if (t.joinable()) t.join();
    std::lock_guard<std::mutex> lock(g_mutex);
    return std::move(g_session);
}

} // namespace

extern "C" int lume_torrent_start(const char* source, const char* save_dir) {
    if (!source || !source[0]) return -1;
    std::string dir = (save_dir && save_dir[0]) ? save_dir : LUME_TORRENT_DEFAULT_DIR;
    std::string src = source;

    std::lock_guard<std::mutex> lock(g_mutex);
    reap_finished_locked();
    if (g_thread.joinable()) return -2;

    std::memset(&g_status, 0, sizeof(g_status));
    try {
        if (bt::MagnetLink::looks_like_magnet(src)) {
            bt::MagnetLink magnet = bt::MagnetLink::parse(src);
            g_session = std::make_unique<bt::Session>(magnet, dir);
            g_status.state = LUME_TORRENT_RESOLVING;
        } else {
            g_session = std::make_unique<bt::Session>(src, dir);
            g_status.state = LUME_TORRENT_CHECKING;
        }
    } catch (const std::exception& e) {
        g_session.reset();
        g_status.state = LUME_TORRENT_FAILED;
        set_note(e.what());
        return -3;
    }

    std::snprintf(g_status.name, sizeof(g_status.name), "%s", g_session->display_name().c_str());
    std::snprintf(g_status.info_hash, sizeof(g_status.info_hash), "%s",
                  g_session->info_hash_hex().c_str());
    set_note(note_for(g_status.state));

    bt::Session* session = g_session.get();
    session->set_progress_callback([session](const bt::ProgressInfo& p) {
        std::lock_guard<std::mutex> lk(g_mutex);
        g_status.state       = state_for(p.phase);
        g_status.progress    = p.pct / 100.0f;
        g_status.bytes_done  = p.bytes_done;
        g_status.bytes_total = p.bytes_total;
        g_status.peers       = p.peers_active;
        g_status.peers_known = p.peers_known;
        g_status.seeders     = p.seeders;
        g_status.leechers    = p.leechers;
        g_status.speed_bps   = p.speed_bps;
        g_status.has_metadata = session->has_metadata() ? 1 : 0;
        if (g_status.has_metadata)
            std::snprintf(g_status.name, sizeof(g_status.name), "%s", session->display_name().c_str());
        set_note(note_for(g_status.state));
    });

    g_finished.store(false);
    try {   // PS4 2.6.5: sem linha livre, o download falha com aviso (antes o erro fechava o Lume)
    g_thread = std::thread([session]() {
        int         final_state;
        std::string error;
        try {
            session->start();
            final_state = session->is_complete() ? LUME_TORRENT_DONE : LUME_TORRENT_PAUSED;
        } catch (const std::exception& e) {
            final_state = LUME_TORRENT_FAILED;
            error = e.what();
        } catch (...) {   // 2.6.4: qualquer outro erro também só falha o download (antes fechava o Lume)
            final_state = LUME_TORRENT_FAILED;
            error = "erro desconhecido no torrent";
        }
        {
            std::lock_guard<std::mutex> lk(g_mutex);
            g_status.state = final_state;
            g_status.peers = 0;
            g_status.speed_bps = 0;
            if (final_state == LUME_TORRENT_DONE) {
                g_status.progress   = 1.0f;
                g_status.bytes_done = g_status.bytes_total;
            }
            if (!error.empty()) set_note(error.c_str());
            else set_note(note_for(final_state));
        }
        g_finished.store(true);
    });
    } catch (...) {   // g_mutex já está trancado por lume_torrent_start
        g_status.state = LUME_TORRENT_FAILED;
        set_note("O PS4 está sem memória para o torrent agora. Feche e abra o Lume e tente de novo.");
        g_finished.store(true);
    }
    return 0;
}

extern "C" void lume_torrent_pause(void) {
    std::unique_ptr<bt::Session> s = stop_and_join();
    std::lock_guard<std::mutex> lock(g_mutex);
    // Keep the (finished) session so a later cancel(1) can still delete its
    // files; the next lume_torrent_start() replaces it.
    if (s && !g_session) g_session = std::move(s);
    if (g_status.state != LUME_TORRENT_DONE && g_status.state != LUME_TORRENT_FAILED &&
        g_status.state != LUME_TORRENT_IDLE && g_status.state != LUME_TORRENT_CANCELLED) {
        g_status.state = LUME_TORRENT_PAUSED;
        g_status.peers = 0;
        g_status.speed_bps = 0;
        set_note(note_for(LUME_TORRENT_PAUSED));
    }
}

extern "C" void lume_torrent_stop(void) {
    lume_torrent_pause();
}

extern "C" void lume_torrent_cancel(int delete_files) {
    std::unique_ptr<bt::Session> s = stop_and_join();
    if (s && delete_files) s->remove_downloaded_files();
    std::lock_guard<std::mutex> lock(g_mutex);
    g_status.state     = LUME_TORRENT_CANCELLED;
    g_status.peers     = 0;
    g_status.speed_bps = 0;
    set_note(delete_files ? "Cancelado — arquivos removidos" : "Cancelado");
}

extern "C" void lume_torrent_get_status(LumeTorrentStatus* out) {
    if (!out) return;
    std::lock_guard<std::mutex> lock(g_mutex);
    *out = g_status;
}

extern "C" int lume_torrent_check_magnet(const char* uri, char* err, int err_len) {
    try {
        if (!uri) throw std::runtime_error("magnet vazio");
        bt::MagnetLink::parse(uri);
        if (err && err_len > 0) err[0] = 0;
        return 1;
    } catch (const std::exception& e) {
        if (err && err_len > 0) std::snprintf(err, static_cast<size_t>(err_len), "%s", e.what());
        return 0;
    }
}
