#include "renderer/Renderer.hpp"

#include <filesystem>
#include <iostream>

namespace caparica {

bool Renderer::initialize(const std::string& windowTitle) {
    windowTitle_ = windowTitle;
    initialized_ = true;
    std::cout << "[Renderer] Pipeline grafico inicializado (" << windowTitle_ << ").\n";
    return true;
}

bool Renderer::loadShader(const std::string& path) {
    if (!initialized_ || path.empty()) {
        return false;
    }
    const bool existsOnDisk = std::filesystem::exists(path);
    loadedShaders_.push_back(path);
    std::cout << "[Renderer] Shader registado: " << path
              << (existsOnDisk ? " [encontrado]" : " [referencia pendente]") << "\n";
    return true;
}

void Renderer::beginFrame() {
    if (!initialized_) {
        return;
    }
    ++frameIndex_;
}

void Renderer::renderWorld() {
    if (!initialized_) {
        return;
    }
}

void Renderer::endFrame() {
    if (!initialized_) {
        return;
    }
}

std::size_t Renderer::loadedShaderCount() const noexcept {
    return loadedShaders_.size();
}

} // namespace caparica
