#include "audio/AudioEngine.hpp"

#include <iostream>

namespace caparica {

bool AudioEngine::initialize() {
    initialized_ = true;
    std::cout << "[Audio] Motor de audio 3D inicializado.\n";
    return true;
}

void AudioEngine::update(float deltaTime) {
    if (!initialized_ || deltaTime <= 0.0f) {
        return;
    }
    playbackSeconds_ += deltaTime;
}

void AudioEngine::playRadioTrack(const std::string& station) {
    if (!initialized_ || station.empty()) {
        return;
    }
    currentStation_ = station;
    std::cout << "[Audio] Radio sintonizada: " << currentStation_ << "\n";
}

const std::string& AudioEngine::currentStation() const noexcept {
    return currentStation_;
}

} // namespace caparica
