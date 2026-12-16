#pragma once

#include <string>

namespace caparica {

// Subsistema de áudio 3D (motores, ambiente urbano e rádio de veículos).
class AudioEngine {
public:
    bool initialize();
    void update(float deltaTime);
    void playRadioTrack(const std::string& station);
    const std::string& currentStation() const noexcept;

private:
    bool initialized_ = false;
    std::string currentStation_ = "OFF";
    float playbackSeconds_ = 0.0f;
};

} // namespace caparica
