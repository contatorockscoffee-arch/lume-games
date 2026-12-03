// =============================================================================
// metainfo.cpp — .torrent / info-dict parser implementation
// =============================================================================

#include "metainfo.hpp"

#include <algorithm>
#include <cstring>
#include <stdexcept>

namespace bt {

std::string FileEntry::path_str() const {
    std::string result;
    for (size_t i = 0; i < path.size(); ++i) {
        if (i > 0) result += '/';
        result += path[i];
    }
    return result;
}

bool is_safe_path_component(const std::string& c) noexcept {
    if (c.empty() || c.size() > 255) return false;
    if (c == "." || c == "..") return false;
    for (char ch : c) {
        unsigned char u = static_cast<unsigned char>(ch);
        if (u < 0x20 || ch == '/' || ch == '\\') return false;
    }
    return true;
}

namespace {

// Sanity limits so hostile metadata cannot make the PS4 allocate absurd
// amounts of RAM or create millions of files.
constexpr int64_t MAX_PIECE_LENGTH = 64LL * 1024 * 1024;
constexpr size_t  MAX_FILES        = 100000;
constexpr int     MAX_PATH_DEPTH   = 32;

const BString& require_string(const BDict& d, const std::string& key) {
    auto it = d.find(key);
    if (it == d.end())
        throw std::runtime_error("metainfo: required field missing: '" + key + "'");
    if (!it->second.is_string())
        throw std::runtime_error("metainfo: field '" + key + "' is not a string");
    return it->second.as_string();
}

int64_t require_int(const BDict& d, const std::string& key) {
    auto it = d.find(key);
    if (it == d.end())
        throw std::runtime_error("metainfo: required field missing: '" + key + "'");
    if (!it->second.is_int())
        throw std::runtime_error("metainfo: field '" + key + "' is not an integer");
    return it->second.as_int();
}

std::vector<SHA1::Digest> parse_piece_hashes(const std::string& pieces_raw) {
    if (pieces_raw.size() % 20 != 0)
        throw std::runtime_error(
            "metainfo: 'pieces' field has invalid length: " +
            std::to_string(pieces_raw.size()) + " (not a multiple of 20)");

    size_t count = pieces_raw.size() / 20;
    std::vector<SHA1::Digest> hashes(count);
    for (size_t i = 0; i < count; ++i)
        std::memcpy(hashes[i].data(), pieces_raw.data() + i * 20, 20);
    return hashes;
}

std::vector<FileEntry> parse_files(const BList& files_list) {
    if (files_list.empty())
        throw std::runtime_error("metainfo: empty file list");
    if (files_list.size() > MAX_FILES)
        throw std::runtime_error("metainfo: too many files");

    std::vector<FileEntry> result;
    result.reserve(files_list.size());
    int64_t offset = 0;

    for (const BValue& file_bv : files_list) {
        if (!file_bv.is_dict())
            throw std::runtime_error("metainfo: file entry is not a dict");

        const BDict& fd = file_bv.as_dict();
        FileEntry f;
        f.length = require_int(fd, "length");
        if (f.length < 0)
            throw std::runtime_error("metainfo: negative file length");
        f.offset = offset;
        offset  += f.length;

        auto path_it = fd.find("path.utf-8");
        if (path_it == fd.end() || !path_it->second.is_list())
            path_it = fd.find("path");
        if (path_it == fd.end() || !path_it->second.is_list())
            throw std::runtime_error("metainfo: file missing 'path'");

        const BList& comps = path_it->second.as_list();
        if (comps.empty() || comps.size() > static_cast<size_t>(MAX_PATH_DEPTH))
            throw std::runtime_error("metainfo: invalid path depth");

        for (const BValue& comp : comps) {
            if (!comp.is_string())
                throw std::runtime_error("metainfo: path component is not a string");
            if (!is_safe_path_component(comp.as_string()))
                throw std::runtime_error("metainfo: unsafe path component rejected");
            f.path.push_back(comp.as_string());
        }

        result.push_back(std::move(f));
    }
    return result;
}

// Fill name/pieces/files from an already-decoded info dict.
void parse_info_into(const BDict& info, Metainfo& m) {
    auto name_it = info.find("name.utf-8");
    if (name_it != info.end() && name_it->second.is_string())
        m.name = name_it->second.as_string();
    else
        m.name = require_string(info, "name");

    if (!is_safe_path_component(m.name))
        throw std::runtime_error("metainfo: unsafe torrent name rejected");

    m.piece_length = require_int(info, "piece length");
    if (m.piece_length <= 0 || m.piece_length > MAX_PIECE_LENGTH)
        throw std::runtime_error("metainfo: invalid piece length");

    m.piece_hashes = parse_piece_hashes(require_string(info, "pieces"));

    auto length_it = info.find("length");
    auto files_it  = info.find("files");

    if (length_it != info.end() && length_it->second.is_int()) {
        FileEntry f;
        f.length = length_it->second.as_int();
        if (f.length < 0)
            throw std::runtime_error("metainfo: negative length");
        m.total_length = f.length;
        m.files.clear();
        m.files.push_back(std::move(f));
    } else if (files_it != info.end() && files_it->second.is_list()) {
        m.files = parse_files(files_it->second.as_list());
        m.total_length = 0;
        for (const FileEntry& f : m.files) m.total_length += f.length;
    } else {
        throw std::runtime_error(
            "metainfo: info dict has neither 'length' (single-file) nor 'files' (multi-file)");
    }

    size_t expected_pieces =
        static_cast<size_t>((m.total_length + m.piece_length - 1) / m.piece_length);
    if (m.piece_hashes.size() != expected_pieces) {
        throw std::runtime_error(
            "metainfo: inconsistent piece count: expected " +
            std::to_string(expected_pieces) + ", got " +
            std::to_string(m.piece_hashes.size()));
    }
}

} // anonymous namespace

std::vector<std::string> Metainfo::all_trackers() const {
    std::vector<std::string> out;
    auto add = [&](const std::string& u) {
        if (!u.empty() && std::find(out.begin(), out.end(), u) == out.end()) out.push_back(u);
    };
    add(announce);
    for (const auto& tier : announce_list)
        for (const auto& u : tier) add(u);
    return out;
}

void Metainfo::add_trackers(const std::vector<std::string>& urls) {
    std::vector<std::string> known = all_trackers();
    for (const std::string& u : urls) {
        if (u.empty() || std::find(known.begin(), known.end(), u) != known.end()) continue;
        known.push_back(u);
        if (announce.empty()) announce = u;
        announce_list.push_back({u});
    }
}

std::string Metainfo::to_torrent_file() const {
    if (raw_info.empty())
        throw std::runtime_error("metainfo: no raw info dict to serialize");

    // Keys must be emitted in sorted order: announce < announce-list < info
    std::string out = "d";
    if (!announce.empty()) {
        out += "8:announce";
        encode_into(BValue(announce), out);
    }
    if (!announce_list.empty()) {
        BList tiers;
        for (const auto& tier : announce_list) {
            BList t;
            for (const auto& u : tier) t.emplace_back(BString(u));
            tiers.emplace_back(std::move(t));
        }
        out += "13:announce-list";
        encode_into(BValue(std::move(tiers)), out);
    }
    out += "4:info";
    out += raw_info;
    out += 'e';
    return out;
}

Metainfo Metainfo::parse(const std::string& raw) {
    BValue root = decode(raw);
    if (!root.is_dict())
        throw std::runtime_error("metainfo: root is not a dictionary");

    const BDict& top = root.as_dict();
    Metainfo m;

    auto ann_it = top.find("announce");
    if (ann_it != top.end() && ann_it->second.is_string())
        m.announce = ann_it->second.as_string();

    auto al_it = top.find("announce-list");
    if (al_it != top.end() && al_it->second.is_list()) {
        for (const BValue& tier_bv : al_it->second.as_list()) {
            if (!tier_bv.is_list()) continue;
            std::vector<std::string> tier;
            for (const BValue& url_bv : tier_bv.as_list())
                if (url_bv.is_string()) tier.push_back(url_bv.as_string());
            if (!tier.empty()) m.announce_list.push_back(std::move(tier));
        }
    }

    if (m.announce.empty() && !m.announce_list.empty() && !m.announce_list[0].empty())
        m.announce = m.announce_list[0][0];
    // No tracker at all is allowed: peers then come from DHT / x.pe.

    std::string_view raw_info = raw_dict_value(raw, "info");
    if (raw_info.empty())
        throw std::runtime_error("metainfo: 'info' key not found");
    m.raw_info.assign(raw_info.data(), raw_info.size());
    m.info_hash = SHA1::hash(m.raw_info.data(), m.raw_info.size());

    auto info_it = top.find("info");
    if (info_it == top.end() || !info_it->second.is_dict())
        throw std::runtime_error("metainfo: 'info' missing or invalid");

    parse_info_into(info_it->second.as_dict(), m);
    return m;
}

Metainfo Metainfo::from_info_dict(const std::string& raw_info,
                                  const SHA1::Digest& expected,
                                  const std::vector<std::string>& trackers) {
    SHA1::Digest actual = SHA1::hash(raw_info.data(), raw_info.size());
    if (!SHA1::equal(actual, expected))
        throw std::runtime_error("metainfo: metadata does not match the magnet info-hash");

    size_t used = 0;
    BValue info = decode_prefix(raw_info, &used);
    if (!info.is_dict() || used != raw_info.size())
        throw std::runtime_error("metainfo: metadata is not a single bencoded dictionary");

    Metainfo m;
    m.raw_info  = raw_info;
    m.info_hash = actual;
    parse_info_into(info.as_dict(), m);
    m.add_trackers(trackers);
    return m;
}

} // namespace bt
