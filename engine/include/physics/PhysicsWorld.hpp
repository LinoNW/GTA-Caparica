#pragma once

#include <cstddef>
#include <string>
#include <vector>

namespace caparica {

struct RigidBodyDesc {
    std::string tag;
    float massKg = 1000.0f;
    float posX = 0.0f;
    float posY = 0.0f;
    float posZ = 0.0f;
};

// Subsistema de física, colisões e dinâmica de veículos em C++.
class PhysicsWorld {
public:
    bool initialize();
    void step(float deltaTime);
    std::size_t registerRigidBody(const RigidBodyDesc& desc);
    std::size_t activeBodyCount() const noexcept;

private:
    bool initialized_ = false;
    std::vector<RigidBodyDesc> bodies_;
};

} // namespace caparica
