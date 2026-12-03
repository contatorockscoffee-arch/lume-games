// =============================================================================
// bencode.cpp — Bencode parser and encoder implementation
// =============================================================================

#include "bencode.hpp"

#include <charconv>   // std::from_chars — zero-allocation, safe on PS4/musl
#include <cstring>
#include <stdexcept>

namespace bt {

// =============================================================================
// Internal parser — parsing state encapsulated in a struct
// =============================================================================

namespace {

struct Parser {
    const char* begin;
    const char* end;
    const char* cur;
    int         depth = 0;

    // Untrusted input (peers, DHT, trackers) must not be able to exhaust the
    // stack with deeply nested lists/dicts.
    static constexpr int MAX_DEPTH = 64;

    explicit Parser(std::string_view sv)
        : begin(sv.data()), end(sv.data() + sv.size()), cur(sv.data()) {}

    // -------------------------------------------------------------------------
    // Navigation primitives
    // -------------------------------------------------------------------------

    bool at_end() const noexcept { return cur >= end; }

    char peek() const {
        if (at_end())
            throw std::runtime_error("bencode: unexpected end of input");
        return *cur;
    }

    char consume() {
        char c = peek();
        ++cur;
        return c;
    }

    void expect(char c) {
        char got = consume();
        if (got != c) {
            throw std::runtime_error(
                std::string("bencode: expected '") + c + "', got '" + got + "'");
        }
    }

    // -------------------------------------------------------------------------
    // Per-type parsers
    // -------------------------------------------------------------------------

    BValue parse();

    BValue parse_integer() {
        expect('i');

        const char* num_start = cur;
        while (!at_end() && *cur != 'e') ++cur;
        const char* num_end = cur;
        expect('e');

        BInt result = 0;
        auto [ptr, ec] = std::from_chars(num_start, num_end, result);
        if (ec != std::errc{} || ptr != num_end)
            throw std::runtime_error("bencode: invalid integer");

        return BValue(result);
    }

    BString parse_string() {
        // Read the decimal length prefix
        const char* len_start = cur;
        while (!at_end() && *cur != ':') ++cur;
        const char* len_end = cur;
        expect(':');

        size_t len = 0;
        auto [ptr, ec] = std::from_chars(len_start, len_end, len);
        if (ec != std::errc{})
            throw std::runtime_error("bencode: invalid string length");

        if (static_cast<size_t>(end - cur) < len)
            throw std::runtime_error("bencode: string exceeds buffer");

        BString s(cur, len);
        cur += len;
        return s;
    }

    BList parse_list() {
        expect('l');
        BList result;
        while (peek() != 'e') {
            result.push_back(parse());
        }
        expect('e');
        return result;
    }

    BDict parse_dict() {
        expect('d');
        BDict result;
        while (peek() != 'e') {
            // Keys are always strings in bencode
            BString key = parse_string();
            BValue  val = parse();
            result.emplace(std::move(key), std::move(val));
        }
        expect('e');
        return result;
    }
};

BValue Parser::parse() {
    char c = peek();

    if (c == 'i')                    return parse_integer();
    if (c == 'l' || c == 'd') {
        if (++depth > MAX_DEPTH)
            throw std::runtime_error("bencode: nesting too deep");
        BValue v = (c == 'l') ? BValue(parse_list()) : BValue(parse_dict());
        --depth;
        return v;
    }
    if (c >= '0' && c <= '9')        return BValue(parse_string());

    throw std::runtime_error(
        std::string("bencode: unexpected character '") + c + "' at position " +
        std::to_string(cur - begin));
}

} // anonymous namespace

// =============================================================================
// Public API
// =============================================================================

BValue decode(std::string_view data) {
    Parser p(data);
    BValue result = p.parse();
    return result;
}

BValue decode_prefix(std::string_view data, size_t* consumed) {
    Parser p(data);
    BValue result = p.parse();
    if (consumed) *consumed = static_cast<size_t>(p.cur - p.begin);
    return result;
}

std::string_view raw_dict_value(std::string_view dict, std::string_view key) {
    Parser p(dict);
    p.expect('d');
    while (p.peek() != 'e') {
        BString k = p.parse_string();
        const char* value_start = p.cur;
        p.parse();
        if (k == key)
            return std::string_view(value_start, static_cast<size_t>(p.cur - value_start));
    }
    return {};
}

void encode_into(const BValue& val, std::string& out) {
    if (val.is_int()) {
        out += 'i';
        out += std::to_string(val.as_int());
        out += 'e';
        return;
    }

    if (val.is_string()) {
        const BString& s = val.as_string();
        out += std::to_string(s.size());
        out += ':';
        out += s;
        return;
    }

    if (val.is_list()) {
        out += 'l';
        for (const BValue& item : val.as_list()) encode_into(item, out);
        out += 'e';
        return;
    }

    if (val.is_dict()) {
        out += 'd';
        // std::map iterates in lexicographic order — correct for bencode
        for (const auto& [k, v] : val.as_dict()) {
            out += std::to_string(k.size());
            out += ':';
            out += k;
            encode_into(v, out);
        }
        out += 'e';
        return;
    }

    throw std::runtime_error("bencode: unknown value type");
}

std::string encode(const BValue& val) {
    std::string out;
    out.reserve(64);
    encode_into(val, out);
    return out;
}

} // namespace bt
