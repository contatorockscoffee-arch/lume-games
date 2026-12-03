// =============================================================================
// magnet.cpp — Magnet URI parser
// =============================================================================

#include "magnet.hpp"

#include <algorithm>
#include <cctype>
#include <stdexcept>

namespace bt {

namespace {

int hex_val(char c) noexcept {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

bool decode_hex_hash(const std::string& s, SHA1::Digest& out) {
    if (s.size() != 40) return false;
    for (size_t i = 0; i < 20; ++i) {
        int hi = hex_val(s[i * 2]);
        int lo = hex_val(s[i * 2 + 1]);
        if (hi < 0 || lo < 0) return false;
        out[i] = static_cast<uint8_t>((hi << 4) | lo);
    }
    return true;
}

// RFC 4648 base32 (A-Z, 2-7), 32 chars -> 20 bytes.
bool decode_base32_hash(const std::string& s, SHA1::Digest& out) {
    if (s.size() != 32) return false;
    uint64_t buffer = 0;
    int      bits   = 0;
    size_t   pos    = 0;
    for (char raw : s) {
        char c = static_cast<char>(std::toupper(static_cast<unsigned char>(raw)));
        int v;
        if (c >= 'A' && c <= 'Z')      v = c - 'A';
        else if (c >= '2' && c <= '7') v = c - '2' + 26;
        else return false;
        buffer = (buffer << 5) | static_cast<uint64_t>(v);
        bits  += 5;
        if (bits >= 8) {
            bits -= 8;
            if (pos >= out.size()) return false;
            out[pos++] = static_cast<uint8_t>((buffer >> bits) & 0xFF);
        }
    }
    return pos == out.size();
}

std::string lower(std::string s) {
    for (char& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    return s;
}

// "tr.1" -> "tr", "x.pe" stays "x.pe"
std::string base_key(const std::string& key) {
    auto dot = key.rfind('.');
    if (dot != std::string::npos && dot + 1 < key.size()) {
        bool numeric = std::all_of(key.begin() + static_cast<long>(dot) + 1, key.end(),
                                   [](char c) { return c >= '0' && c <= '9'; });
        if (numeric) return key.substr(0, dot);
    }
    return key;
}

void push_unique(std::vector<std::string>& v, const std::string& s) {
    if (!s.empty() && std::find(v.begin(), v.end(), s) == v.end()) v.push_back(s);
}

} // namespace

std::string percent_decode(const std::string& in, bool plus_is_space) {
    std::string out;
    out.reserve(in.size());
    for (size_t i = 0; i < in.size(); ++i) {
        char c = in[i];
        if (c == '%' && i + 2 < in.size()) {
            int hi = hex_val(in[i + 1]);
            int lo = hex_val(in[i + 2]);
            if (hi >= 0 && lo >= 0) {
                out += static_cast<char>((hi << 4) | lo);
                i += 2;
                continue;
            }
        }
        out += (plus_is_space && c == '+') ? ' ' : c;
    }
    return out;
}

bool MagnetLink::looks_like_magnet(const std::string& s) noexcept {
    return s.size() > 8 && lower(s.substr(0, 8)) == "magnet:?";
}

MagnetLink MagnetLink::parse(const std::string& uri) {
    if (!looks_like_magnet(uri))
        throw std::runtime_error("magnet: URI must start with 'magnet:?'");

    MagnetLink m;
    bool have_hash   = false;
    bool saw_v2_only = false;

    std::string query = uri.substr(8);
    size_t start = 0;
    while (start <= query.size()) {
        size_t amp = query.find('&', start);
        if (amp == std::string::npos) amp = query.size();
        std::string pair = query.substr(start, amp - start);
        start = amp + 1;
        if (pair.empty()) continue;

        size_t eq = pair.find('=');
        if (eq == std::string::npos) continue;
        std::string key   = base_key(lower(pair.substr(0, eq)));
        std::string value = pair.substr(eq + 1);

        if (key == "xt") {
            std::string v = percent_decode(value, false);
            std::string lv = lower(v);
            if (lv.rfind("urn:btih:", 0) == 0) {
                std::string h = v.substr(9);
                SHA1::Digest d{};
                if (decode_hex_hash(h, d) || decode_base32_hash(h, d)) {
                    if (!have_hash) {
                        m.info_hash = d;
                        have_hash   = true;
                    }
                } else {
                    throw std::runtime_error("magnet: invalid btih info-hash");
                }
            } else if (lv.rfind("urn:btmh:", 0) == 0) {
                saw_v2_only = true;
            }
        } else if (key == "dn") {
            if (m.display_name.empty()) m.display_name = percent_decode(value, true);
        } else if (key == "tr") {
            push_unique(m.trackers, percent_decode(value, false));
        } else if (key == "x.pe") {
            push_unique(m.peer_hints, percent_decode(value, false));
        } else if (key == "xl") {
            std::string v = percent_decode(value, false);
            if (!v.empty() && v.size() < 19 &&
                std::all_of(v.begin(), v.end(), [](char c) { return c >= '0' && c <= '9'; })) {
                m.exact_length = std::stoll(v);
            }
        }
        if (amp == query.size()) break;
    }

    if (!have_hash) {
        if (saw_v2_only)
            throw std::runtime_error("magnet: BitTorrent v2-only magnet (btmh) is not supported");
        throw std::runtime_error("magnet: missing xt=urn:btih:<info-hash>");
    }
    return m;
}

} // namespace bt
