#pragma once

#include "audio/AudioEngine.hpp"
#include "core/MemoryArena.hpp"
#include "physics/PhysicsWorld.hpp"
#include "renderer/Renderer.hpp"
#include "scripting/ScriptVM.hpp"

#include <cstddef>
#include <string>

namespace caparica {

struct EngineConfig {
    std::string windowTitle = "GTA Caparica Engine";
    int targetFps = 60;
    std::size_t worldMemoryArenaBytes = 16 * 1024 * 1024;
};

// Núcleo principal do motor (inspirado no RAGE), responsável pelo ciclo de vida e subsistemas.
class Engine {
public:
    explicit Engine(const EngineConfig& config);

    bool initialize();
    void runFrames(int frameCount);
    void shutdown();

    Renderer& renderer() noexcept { return renderer_; }
    PhysicsWorld& physics() noexcept { return physics_; }
    AudioEngine& audio() noexcept { return audio_; }
    ScriptVM& scriptVM() noexcept { return scriptVM_; }
    MemoryArena& worldArena() noexcept { return worldArena_; }

private:
    EngineConfig config_;
    MemoryArena worldArena_;
    PhysicsWorld physics_;
    Renderer renderer_;
    AudioEngine audio_;
    ScriptVM scriptVM_;
    bool running_ = false;
};

} // namespace caparica
