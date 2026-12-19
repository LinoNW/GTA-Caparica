#pragma once

#include <cstddef>
#include <string>
#include <vector>

namespace caparica {

// Ponte C++ <-> Lua que expõe funções nativas do motor aos scripts de missões e NPCs.
class ScriptVM {
public:
    bool initialize();
    void registerNative(const std::string& name);
    bool loadScript(const std::string& path);
    void tick(float deltaTime);
    std::size_t loadedScriptCount() const noexcept;

private:
    bool initialized_ = false;
    std::vector<std::string> natives_;
    std::vector<std::string> scripts_;
    float elapsedTime_ = 0.0f;
};

} // namespace caparica
