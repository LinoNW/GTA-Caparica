#pragma once

#include <cstddef>
#include <cstdint>
#include <vector>

namespace caparica {

// Alocador linear/arena para gestão direta de memória contígua sem fragmentação,
// adequado para streaming de mundo aberto e dados de frame.
class MemoryArena {
public:
    explicit MemoryArena(std::size_t capacityBytes)
        : buffer_(capacityBytes), offset_(0) {}

    void* allocate(std::size_t bytes, std::size_t alignment = 8) {
        if (alignment == 0) {
            alignment = 1;
        }
        const std::size_t alignedOffset =
            (offset_ + (alignment - 1)) & ~(alignment - 1);

        if (alignedOffset + bytes > buffer_.size()) {
            return nullptr;
        }

        void* ptr = buffer_.data() + alignedOffset;
        offset_ = alignedOffset + bytes;
        return ptr;
    }

    void reset() noexcept {
        offset_ = 0;
    }

    std::size_t usedBytes() const noexcept {
        return offset_;
    }

    std::size_t capacityBytes() const noexcept {
        return buffer_.size();
    }

private:
    std::vector<std::byte> buffer_;
    std::size_t offset_;
};

} // namespace caparica
