#pragma once

#include <cstdint>

namespace urbanai {

// Deterministic SplitMix64 PRNG and pure stateless hash helpers
// Guarantees bit-exact identical randomness across single-thread and multi-thread runs.
class SplitMix64 {
public:
    explicit constexpr SplitMix64(uint64_t seed = 0x9E3779B97F4A7C15ull) : state_(seed) {}

    constexpr uint64_t next_u64() {
        uint64_t z = (state_ += 0x9E3779B97F4A7C15ull);
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
        return z ^ (z >> 31);
    }

    constexpr uint32_t next_u32() { return static_cast<uint32_t>(next_u64() >> 32); }

    // Uniform float in [0, 1)
    float next_float() {
        return static_cast<float>((next_u64() >> 40) * (1.0 / 16777216.0));
    }

    float range(float lo, float hi) { return lo + (hi - lo) * next_float(); }

    uint32_t range_u32(uint32_t lo, uint32_t hi_inclusive) {
        if (hi_inclusive <= lo) return lo;
        uint32_t span = hi_inclusive - lo + 1u;
        return lo + (next_u32() % span);
    }

    static constexpr uint64_t hash_combine(uint64_t a, uint64_t b) {
        SplitMix64 r(a ^ (b + 0x9E3779B97F4A7C15ull + (a << 6) + (a >> 2)));
        return r.next_u64();
    }

    static SplitMix64 for_agent_tick(uint64_t world_seed, uint32_t agent_id, uint64_t tick, uint64_t salt = 0) {
        uint64_t h = hash_combine(world_seed, agent_id);
        h = hash_combine(h, tick);
        h = hash_combine(h, salt);
        return SplitMix64(h);
    }

private:
    uint64_t state_;
};

// Canonical FNV-1a 64-bit state hasher for determinism & save/load verification
class StateHasher {
public:
    void mix_u64(uint64_t v) {
        for (int i = 0; i < 8; ++i) {
            hash_ ^= static_cast<uint8_t>((v >> (i * 8)) & 0xFFu);
            hash_ *= 1099511628211ull;
        }
    }
    void mix_u32(uint32_t v) { mix_u64(v); }
    void mix_i32(int32_t v) { mix_u64(static_cast<uint32_t>(v)); }
    void mix_qfloat(float v, float scale = 1000.0f) {
        int64_t q = static_cast<int64_t>(v * scale + (v >= 0.0f ? 0.5f : -0.5f));
        mix_u64(static_cast<uint64_t>(q));
    }
    void mix_double(double v, double scale = 1000.0) {
        int64_t q = static_cast<int64_t>(v * scale + (v >= 0.0 ? 0.5 : -0.5));
        mix_u64(static_cast<uint64_t>(q));
    }
    uint64_t digest() const { return hash_; }

private:
    uint64_t hash_ = 14695981039346656037ull;
};

} // namespace urbanai
