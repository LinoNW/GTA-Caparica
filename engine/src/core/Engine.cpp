#include "core/Engine.hpp"

#include <iostream>

namespace caparica {

Engine::Engine(const EngineConfig& config)
    : config_(config),
      worldArena_(config.worldMemoryArenaBytes) {}

bool Engine::initialize() {
    std::cout << "[Engine] Inicializando " << config_.windowTitle
              << " (Arena: " << (worldArena_.capacityBytes() / (1024 * 1024))
              << " MB, Target FPS: " << config_.targetFps << ")\n";

    if (!physics_.initialize()) {
        return false;
    }
    if (!renderer_.initialize(config_.windowTitle)) {
        return false;
    }
    if (!audio_.initialize()) {
        return false;
    }
    if (!scriptVM_.initialize()) {
        return false;
    }

    // Regista funções nativas essenciais expostas à camada de scripting Lua.
    scriptVM_.registerNative("SpawnVehicle");
    scriptVM_.registerNative("SetWantedLevel");
    scriptVM_.registerNative("ShowSubtitle");
    scriptVM_.registerNative("GivePlayerMoney");
    scriptVM_.registerNative("SetWaypoint");

    // Reserva um bloco inicial na arena para o setor do mundo ativo.
    void* sectorBlock = worldArena_.allocate(4096, 64);
    if (sectorBlock == nullptr) {
        return false;
    }

    running_ = true;
    return true;
}

void Engine::runFrames(int frameCount) {
    if (!running_ || frameCount <= 0) {
        return;
    }

    const float fixedDelta = 1.0f / static_cast<float>(config_.targetFps > 0 ? config_.targetFps : 60);

    for (int i = 0; i < frameCount; ++i) {
        physics_.step(fixedDelta);
        scriptVM_.tick(fixedDelta);
        audio_.update(fixedDelta);

        renderer_.beginFrame();
        renderer_.renderWorld();
        renderer_.endFrame();
    }

    std::cout << "[Engine] Executados " << frameCount << " frames (corpos fisicos: "
              << physics_.activeBodyCount() << ", shaders: "
              << renderer_.loadedShaderCount() << ", scripts: "
              << scriptVM_.loadedScriptCount() << ", memoria arena usada: "
              << worldArena_.usedBytes() << " bytes)\n";
}

void Engine::shutdown() {
    if (!running_) {
        return;
    }
    worldArena_.reset();
    running_ = false;
    std::cout << "[Engine] Encerramento limpo concluido.\n";
}

} // namespace caparica
