#include "physics/PhysicsWorld.hpp"

#include <iostream>

namespace caparica {

bool PhysicsWorld::initialize() {
    initialized_ = true;
    std::cout << "[Physics] Mundo fisico inicializado.\n";
    return true;
}

void PhysicsWorld::step(float deltaTime) {
    if (!initialized_ || deltaTime <= 0.0f) {
        return;
    }
    constexpr float kGravity = -9.81f;
    for (auto& body : bodies_) {
        if (body.posY > 0.0f) {
            body.posY += kGravity * deltaTime * deltaTime;
            if (body.posY < 0.0f) {
                body.posY = 0.0f;
            }
        }
    }
}

std::size_t PhysicsWorld::registerRigidBody(const RigidBodyDesc& desc) {
    bodies_.push_back(desc);
    return bodies_.size() - 1;
}

std::size_t PhysicsWorld::activeBodyCount() const noexcept {
    return bodies_.size();
}

} // namespace caparica
