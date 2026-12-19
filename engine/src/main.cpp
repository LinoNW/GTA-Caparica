#include "core/Engine.hpp"

#include <iostream>
#include <string>

int main(int argc, char* argv[]) {
    bool smokeTest = false;
    for (int i = 1; i < argc; ++i) {
        if (std::string(argv[i]) == "--smoke-test") {
            smokeTest = true;
        }
    }

    caparica::EngineConfig config;
    config.windowTitle = "GTA Caparica — Core Engine (C++20)";
    config.targetFps = 60;
    config.worldMemoryArenaBytes = 16 * 1024 * 1024;

    caparica::Engine engine(config);
    if (!engine.initialize()) {
        std::cerr << "[Main] Falha ao inicializar o motor.\n";
        return 1;
    }

    engine.physics().registerRigidBody({"player_vehicle_infernus", 1450.0f, 0.0f, 1.0f, 0.0f});
    engine.renderer().loadShader("shaders/world_pbr.hlsl");
    engine.renderer().loadShader("shaders/water_tejo_atlantico.hlsl");
    engine.scriptVM().loadScript("scripts/missions/mission_manager.lua");
    engine.scriptVM().loadScript("scripts/missions/m01_chegada_caparica.lua");
    engine.audio().playRadioTrack("Radio Margem Sul FM");

    engine.runFrames(smokeTest ? 3 : 1);
    engine.shutdown();

    return 0;
}
