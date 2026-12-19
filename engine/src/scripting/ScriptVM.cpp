#include "scripting/ScriptVM.hpp"

#include <filesystem>
#include <iostream>

namespace caparica {

bool ScriptVM::initialize() {
    initialized_ = true;
    std::cout << "[ScriptVM] Camada de scripting (Lua bridge) inicializada.\n";
    return true;
}

void ScriptVM::registerNative(const std::string& name) {
    if (!name.empty()) {
        natives_.push_back(name);
    }
}

bool ScriptVM::loadScript(const std::string& path) {
    if (!initialized_ || path.empty()) {
        return false;
    }
    const bool existsOnDisk = std::filesystem::exists(path);
    scripts_.push_back(path);
    std::cout << "[ScriptVM] Script registado: " << path
              << (existsOnDisk ? " [encontrado]" : " [referencia pendente]") << "\n";
    return true;
}

void ScriptVM::tick(float deltaTime) {
    if (!initialized_ || deltaTime <= 0.0f) {
        return;
    }
    elapsedTime_ += deltaTime;
}

std::size_t ScriptVM::loadedScriptCount() const noexcept {
    return scripts_.size();
}

} // namespace caparica
