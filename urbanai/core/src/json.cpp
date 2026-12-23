#include "urbanai/json.hpp"

#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <sstream>

namespace urbanai {

namespace {
const std::string kEmptyStr;
const JsonValue::Array kEmptyArr;
const JsonValue::Object kEmptyObj;
const JsonValue kNullVal;

void append_escaped(std::string& out, const std::string& s) {
    out.push_back('"');
    for (unsigned char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out.push_back(static_cast<char>(c));
                }
        }
    }
    out.push_back('"');
}

void dump_impl(std::string& out, const JsonValue& v, bool pretty, int indent_step, int depth) {
    switch (v.type()) {
        case JsonValue::Type::Null:
            out += "null";
            break;
        case JsonValue::Type::Bool:
            out += v.as_bool() ? "true" : "false";
            break;
        case JsonValue::Type::Number: {
            double d = v.as_double();
            if (!std::isfinite(d)) { out += "0"; break; }
            double ip = 0.0;
            if (std::modf(d, &ip) == 0.0 && d >= -9e15 && d <= 9e15) {
                char buf[48];
                std::snprintf(buf, sizeof(buf), "%.0f", d);
                out += buf;
            } else {
                char buf[64];
                std::snprintf(buf, sizeof(buf), "%.17g", d);
                out += buf;
            }
            break;
        }
        case JsonValue::Type::String:
            append_escaped(out, v.as_string());
            break;
        case JsonValue::Type::Array: {
            const auto& arr = v.as_array();
            if (arr.empty()) { out += "[]"; break; }
            out.push_back('[');
            for (size_t i = 0; i < arr.size(); ++i) {
                if (i > 0) out.push_back(',');
                if (pretty) {
                    out.push_back('\n');
                    out.append(static_cast<size_t>((depth + 1) * indent_step), ' ');
                }
                dump_impl(out, arr[i], pretty, indent_step, depth + 1);
            }
            if (pretty) {
                out.push_back('\n');
                out.append(static_cast<size_t>(depth * indent_step), ' ');
            }
            out.push_back(']');
            break;
        }
        case JsonValue::Type::Object: {
            const auto& obj = v.as_object();
            if (obj.empty()) { out += "{}"; break; }
            out.push_back('{');
            size_t idx = 0;
            for (const auto& [k, val] : obj) {
                if (idx++ > 0) out.push_back(',');
                if (pretty) {
                    out.push_back('\n');
                    out.append(static_cast<size_t>((depth + 1) * indent_step), ' ');
                }
                append_escaped(out, k);
                out += pretty ? ": " : ":";
                dump_impl(out, val, pretty, indent_step, depth + 1);
            }
            if (pretty) {
                out.push_back('\n');
                out.append(static_cast<size_t>(depth * indent_step), ' ');
            }
            out.push_back('}');
            break;
        }
    }
}

class Parser {
public:
    explicit Parser(const std::string& src) : s_(src) {}

    bool parse_root(JsonValue& out, std::string& err) {
        skip_ws();
        if (!parse_value(out, err, 0)) return false;
        skip_ws();
        if (pos_ != s_.size()) {
            err = "Unexpected trailing characters at pos " + std::to_string(pos_);
            return false;
        }
        return true;
    }

private:
    const std::string& s_;
    size_t pos_ = 0;

    void skip_ws() {
        while (pos_ < s_.size() && (s_[pos_] == ' ' || s_[pos_] == '\t' || s_[pos_] == '\n' || s_[pos_] == '\r'))
            ++pos_;
    }

    bool parse_hex4(uint32_t& cp) {
        if (pos_ + 4 > s_.size()) return false;
        cp = 0;
        for (int i = 0; i < 4; ++i) {
            char c = s_[pos_++];
            cp <<= 4;
            if (c >= '0' && c <= '9') cp |= static_cast<uint32_t>(c - '0');
            else if (c >= 'a' && c <= 'f') cp |= static_cast<uint32_t>(c - 'a' + 10);
            else if (c >= 'A' && c <= 'F') cp |= static_cast<uint32_t>(c - 'A' + 10);
            else return false;
        }
        return true;
    }

    static void append_utf8(std::string& out, uint32_t cp) {
        if (cp <= 0x7F) {
            out.push_back(static_cast<char>(cp));
        } else if (cp <= 0x7FF) {
            out.push_back(static_cast<char>(0xC0 | (cp >> 6)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else if (cp <= 0xFFFF) {
            out.push_back(static_cast<char>(0xE0 | (cp >> 12)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else if (cp <= 0x10FFFF) {
            out.push_back(static_cast<char>(0xF0 | (cp >> 18)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        }
    }

    bool parse_string(std::string& out, std::string& err) {
        if (pos_ >= s_.size() || s_[pos_] != '"') { err = "Expected '\"'"; return false; }
        ++pos_;
        out.clear();
        while (pos_ < s_.size()) {
            char c = s_[pos_++];
            if (c == '"') return true;
            if (c == '\\') {
                if (pos_ >= s_.size()) { err = "Truncated escape"; return false; }
                char e = s_[pos_++];
                switch (e) {
                    case '"': out.push_back('"'); break;
                    case '\\': out.push_back('\\'); break;
                    case '/': out.push_back('/'); break;
                    case 'b': out.push_back('\b'); break;
                    case 'f': out.push_back('\f'); break;
                    case 'n': out.push_back('\n'); break;
                    case 'r': out.push_back('\r'); break;
                    case 't': out.push_back('\t'); break;
                    case 'u': {
                        uint32_t cp = 0;
                        if (!parse_hex4(cp)) { err = "Invalid \\u escape"; return false; }
                        if (cp >= 0xD800 && cp <= 0xDBFF && pos_ + 2 <= s_.size() && s_[pos_] == '\\' && s_[pos_ + 1] == 'u') {
                            pos_ += 2;
                            uint32_t low = 0;
                            if (!parse_hex4(low)) { err = "Invalid surrogate pair"; return false; }
                            cp = 0x10000 + (((cp - 0xD800) << 10) | (low - 0xDC00));
                        }
                        append_utf8(out, cp);
                        break;
                    }
                    default: err = "Unknown escape sequence"; return false;
                }
            } else {
                out.push_back(c);
            }
        }
        err = "Unterminated string";
        return false;
    }

    bool parse_number(JsonValue& out, std::string& err) {
        const char* start = s_.c_str() + pos_;
        char* end = nullptr;
        double d = std::strtod(start, &end);
        if (end == start) { err = "Invalid number at pos " + std::to_string(pos_); return false; }
        pos_ = static_cast<size_t>(end - s_.c_str());
        out = JsonValue(d);
        return true;
    }

    bool parse_value(JsonValue& out, std::string& err, int depth) {
        if (depth > 128) { err = "JSON nesting too deep"; return false; }
        skip_ws();
        if (pos_ >= s_.size()) { err = "Unexpected EOF"; return false; }
        char c = s_[pos_];
        if (c == 'n' && s_.compare(pos_, 4, "null") == 0) { pos_ += 4; out = JsonValue(nullptr); return true; }
        if (c == 't' && s_.compare(pos_, 4, "true") == 0) { pos_ += 4; out = JsonValue(true); return true; }
        if (c == 'f' && s_.compare(pos_, 5, "false") == 0) { pos_ += 5; out = JsonValue(false); return true; }
        if (c == '"') {
            std::string str;
            if (!parse_string(str, err)) return false;
            out = JsonValue(std::move(str));
            return true;
        }
        if (c == '[') {
            ++pos_;
            JsonValue::Array arr;
            skip_ws();
            if (pos_ < s_.size() && s_[pos_] == ']') { ++pos_; out = JsonValue(std::move(arr)); return true; }
            while (pos_ < s_.size()) {
                JsonValue elem;
                if (!parse_value(elem, err, depth + 1)) return false;
                arr.push_back(std::move(elem));
                skip_ws();
                if (pos_ < s_.size() && s_[pos_] == ',') { ++pos_; continue; }
                if (pos_ < s_.size() && s_[pos_] == ']') { ++pos_; out = JsonValue(std::move(arr)); return true; }
                err = "Expected ',' or ']' at pos " + std::to_string(pos_);
                return false;
            }
            err = "Unterminated array";
            return false;
        }
        if (c == '{') {
            ++pos_;
            JsonValue::Object obj;
            skip_ws();
            if (pos_ < s_.size() && s_[pos_] == '}') { ++pos_; out = JsonValue(std::move(obj)); return true; }
            while (pos_ < s_.size()) {
                skip_ws();
                std::string key;
                if (!parse_string(key, err)) return false;
                skip_ws();
                if (pos_ >= s_.size() || s_[pos_] != ':') { err = "Expected ':'"; return false; }
                ++pos_;
                JsonValue val;
                if (!parse_value(val, err, depth + 1)) return false;
                obj[std::move(key)] = std::move(val);
                skip_ws();
                if (pos_ < s_.size() && s_[pos_] == ',') { ++pos_; continue; }
                if (pos_ < s_.size() && s_[pos_] == '}') { ++pos_; out = JsonValue(std::move(obj)); return true; }
                err = "Expected ',' or '}' at pos " + std::to_string(pos_);
                return false;
            }
            err = "Unterminated object";
            return false;
        }
        if (c == '-' || std::isdigit(static_cast<unsigned char>(c))) {
            return parse_number(out, err);
        }
        err = std::string("Unexpected character '") + c + "' at pos " + std::to_string(pos_);
        return false;
    }
};
} // namespace

JsonValue::Type JsonValue::type() const {
    if (std::holds_alternative<std::monostate>(data_)) return Type::Null;
    if (std::holds_alternative<bool>(data_)) return Type::Bool;
    if (std::holds_alternative<double>(data_)) return Type::Number;
    if (std::holds_alternative<std::string>(data_)) return Type::String;
    if (std::holds_alternative<Array>(data_)) return Type::Array;
    return Type::Object;
}

bool JsonValue::as_bool(bool def) const {
    return std::holds_alternative<bool>(data_) ? std::get<bool>(data_) : def;
}

double JsonValue::as_double(double def) const {
    return std::holds_alternative<double>(data_) ? std::get<double>(data_) : def;
}

const std::string& JsonValue::as_string() const {
    return std::holds_alternative<std::string>(data_) ? std::get<std::string>(data_) : kEmptyStr;
}

const JsonValue::Array& JsonValue::as_array() const {
    return std::holds_alternative<Array>(data_) ? std::get<Array>(data_) : kEmptyArr;
}

JsonValue::Array& JsonValue::as_array_mut() {
    if (!std::holds_alternative<Array>(data_)) data_ = Array{};
    return std::get<Array>(data_);
}

const JsonValue::Object& JsonValue::as_object() const {
    return std::holds_alternative<Object>(data_) ? std::get<Object>(data_) : kEmptyObj;
}

JsonValue::Object& JsonValue::as_object_mut() {
    if (!std::holds_alternative<Object>(data_)) data_ = Object{};
    return std::get<Object>(data_);
}

bool JsonValue::contains(const std::string& key) const {
    if (!std::holds_alternative<Object>(data_)) return false;
    return std::get<Object>(data_).count(key) > 0;
}

const JsonValue& JsonValue::at(const std::string& key) const {
    if (!std::holds_alternative<Object>(data_)) return kNullVal;
    const auto& obj = std::get<Object>(data_);
    auto it = obj.find(key);
    return it != obj.end() ? it->second : kNullVal;
}

JsonValue& JsonValue::operator[](const std::string& key) {
    return as_object_mut()[key];
}

double JsonValue::get_double(const std::string& key, double def) const {
    const auto& v = at(key);
    return v.is_number() ? v.as_double() : def;
}

int64_t JsonValue::get_int(const std::string& key, int64_t def) const {
    const auto& v = at(key);
    return v.is_number() ? v.as_int() : def;
}

bool JsonValue::get_bool(const std::string& key, bool def) const {
    const auto& v = at(key);
    return v.is_bool() ? v.as_bool() : def;
}

std::string JsonValue::get_string(const std::string& key, const std::string& def) const {
    const auto& v = at(key);
    return v.is_string() ? v.as_string() : def;
}

std::string JsonValue::dump(bool pretty, int indent_step) const {
    std::string out;
    out.reserve(256);
    dump_impl(out, *this, pretty, indent_step, 0);
    return out;
}

bool JsonValue::parse(const std::string& text, JsonValue& out, std::string& err) {
    Parser p(text);
    return p.parse_root(out, err);
}

bool JsonValue::load_file(const std::string& path, JsonValue& out, std::string& err) {
    std::ifstream ifs(path);
    if (!ifs.is_open()) {
        err = "Failed to open file: " + path;
        return false;
    }
    std::ostringstream oss;
    oss << ifs.rdbuf();
    return parse(oss.str(), out, err);
}

bool JsonValue::save_file(const std::string& path, const JsonValue& val, bool pretty, std::string& err) {
    std::ofstream ofs(path);
    if (!ofs.is_open()) {
        err = "Failed to open file for writing: " + path;
        return false;
    }
    ofs << val.dump(pretty);
    if (!ofs.good()) {
        err = "Failed to write file: " + path;
        return false;
    }
    return true;
}

} // namespace urbanai
