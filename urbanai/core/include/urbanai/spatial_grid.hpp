#pragma once

#include "urbanai/types.hpp"

#include <algorithm>
#include <cmath>
#include <vector>

namespace urbanai {

// Deterministic O(1) uniform spatial hash grid for fast perception, RVO & proximity queries.
// Uses flat CSR-style cell buckets rebuilt once per tick in ascending index order.
class SpatialGrid {
public:
    explicit SpatialGrid(float cell_size = 32.0f, float min_x = -64.0f, float min_y = -64.0f,
                         float max_x = 1088.0f, float max_y = 1088.0f) {
        configure(cell_size, min_x, min_y, max_x, max_y);
    }

    void configure(float cell_size, float min_x, float min_y, float max_x, float max_y) {
        cell_size_ = std::max(4.0f, cell_size);
        inv_cell_ = 1.0f / cell_size_;
        min_x_ = min_x;
        min_y_ = min_y;
        cols_ = std::max(1, static_cast<int>(std::ceil((max_x - min_x) * inv_cell_)));
        rows_ = std::max(1, static_cast<int>(std::ceil((max_y - min_y) * inv_cell_)));
        cells_.assign(static_cast<size_t>(cols_ * rows_), {});
    }

    void clear() {
        for (auto& c : cells_) c.clear();
    }

    void insert(uint32_t index, Vec2 pos) {
        int cx = clamp_col(pos.x);
        int cy = clamp_row(pos.y);
        cells_[static_cast<size_t>(cy * cols_ + cx)].push_back(index);
    }

    void query_radius(Vec2 center, float radius, std::vector<uint32_t>& out) const {
        out.clear();
        int x0 = clamp_col(center.x - radius);
        int x1 = clamp_col(center.x + radius);
        int y0 = clamp_row(center.y - radius);
        int y1 = clamp_row(center.y + radius);
        for (int cy = y0; cy <= y1; ++cy) {
            size_t row_off = static_cast<size_t>(cy * cols_);
            for (int cx = x0; cx <= x1; ++cx) {
                const auto& bucket = cells_[row_off + static_cast<size_t>(cx)];
                out.insert(out.end(), bucket.begin(), bucket.end());
            }
        }
    }

    template <typename Callback>
    void for_each_in_radius(Vec2 center, float radius, Callback&& cb) const {
        int x0 = clamp_col(center.x - radius);
        int x1 = clamp_col(center.x + radius);
        int y0 = clamp_row(center.y - radius);
        int y1 = clamp_row(center.y + radius);
        for (int cy = y0; cy <= y1; ++cy) {
            size_t row_off = static_cast<size_t>(cy * cols_);
            for (int cx = x0; cx <= x1; ++cx) {
                const auto& bucket = cells_[row_off + static_cast<size_t>(cx)];
                for (uint32_t idx : bucket) cb(idx);
            }
        }
    }

    size_t memory_bytes() const {
        size_t total = sizeof(*this) + cells_.capacity() * sizeof(std::vector<uint32_t>);
        for (const auto& c : cells_) total += c.capacity() * sizeof(uint32_t);
        return total;
    }

private:
    float cell_size_ = 32.0f;
    float inv_cell_ = 1.0f / 32.0f;
    float min_x_ = 0.0f;
    float min_y_ = 0.0f;
    int cols_ = 1;
    int rows_ = 1;
    std::vector<std::vector<uint32_t>> cells_;

    int clamp_col(float x) const {
        int c = static_cast<int>(std::floor((x - min_x_) * inv_cell_));
        return std::clamp(c, 0, cols_ - 1);
    }
    int clamp_row(float y) const {
        int r = static_cast<int>(std::floor((y - min_y_) * inv_cell_));
        return std::clamp(r, 0, rows_ - 1);
    }
};

} // namespace urbanai
