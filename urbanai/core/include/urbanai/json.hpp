#pragma once

#include <cstdint>
#include <map>
#include <string>
#include <variant>
#include <vector>

namespace urbanai {

// Self-contained RFC-8259 JSON Value using ordered std::map for deterministic serialization.
class JsonValue {
public:
    using Array = std::vector<JsonValue>;
    using Object = std::map<std::string, JsonValue>;

    enum class Type : uint8_t { Null, Bool, Number, String, Array, Object };

    JsonValue() : data_(std::monostate{}) {}
    JsonValue(std::nullptr_t) : data_(std::monostate{}) {}
    JsonValue(bool b) : data_(b) {}
    JsonValue(int v) : data_(static_cast<double>(v)) {}
    JsonValue(uint32_t v) : data_(static_cast<double>(v)) {}
    JsonValue(int64_t v) : data_(static_cast<double>(v)) {}
    JsonValue(uint64_t v) : data_(static_cast<double>(v)) {}
    JsonValue(float v) : data_(static_cast<double>(v)) {}
    JsonValue(double v) : data_(v) {}
    JsonValue(const char* s) : data_(std::string(s)) {}
    JsonValue(std::string s) : data_(std::move(s)) {}
    JsonValue(Array a) : data_(std::move(a)) {}
    JsonValue(Object o) : data_(std::move(o)) {}

    static JsonValue make_array() { return JsonValue(Array{}); }
    static JsonValue make_object() { return JsonValue(Object{}); }

    Type type() const;
    bool is_null() const { return type() == Type::Null; }
    bool is_bool() const { return type() == Type::Bool; }
    bool is_number() const { return type() == Type::Number; }
    bool is_string() const { return type() == Type::String; }
    bool is_array() const { return type() == Type::Array; }
    bool is_object() const { return type() == Type::Object; }

    bool as_bool(bool def = false) const;
    double as_double(double def = 0.0) const;
    float as_float(float def = 0.0f) const { return static_cast<float>(as_double(def)); }
    int64_t as_int(int64_t def = 0) const { return static_cast<int64_t>(as_double(static_cast<double>(def))); }
    uint32_t as_u32(uint32_t def = 0) const { return static_cast<uint32_t>(as_double(static_cast<double>(def))); }
    uint64_t as_u64(uint64_t def = 0) const { return static_cast<uint64_t>(as_double(static_cast<double>(def))); }
    const std::string& as_string() const;

    const Array& as_array() const;
    Array& as_array_mut();
    const Object& as_object() const;
    Object& as_object_mut();

    bool contains(const std::string& key) const;
    const JsonValue& at(const std::string& key) const;
    JsonValue& operator[](const std::string& key);

    double get_double(const std::string& key, double def = 0.0) const;
    float get_float(const std::string& key, float def = 0.0f) const { return static_cast<float>(get_double(key, def)); }
    int64_t get_int(const std::string& key, int64_t def = 0) const;
    uint32_t get_u32(const std::string& key, uint32_t def = 0) const { return static_cast<uint32_t>(get_int(key, def)); }
    uint64_t get_u64(const std::string& key, uint64_t def = 0) const { return static_cast<uint64_t>(get_int(key, def)); }
    bool get_bool(const std::string& key, bool def = false) const;
    std::string get_string(const std::string& key, const std::string& def = "") const;

    void push_back(JsonValue v) { as_array_mut().push_back(std::move(v)); }

    std::string dump(bool pretty = false, int indent_step = 2) const;

    static bool parse(const std::string& text, JsonValue& out, std::string& err);
    static bool load_file(const std::string& path, JsonValue& out, std::string& err);
    static bool save_file(const std::string& path, const JsonValue& val, bool pretty, std::string& err);

private:
    std::variant<std::monostate, bool, double, std::string, Array, Object> data_;
};

} // namespace urbanai
