#pragma once

#include <cstddef>
#include <string>
#include <vector>

namespace caparica {

// Abstração do pipeline gráfico, streaming de mundo aberto e gestão de shaders HLSL.
class Renderer {
public:
    bool initialize(const std::string& windowTitle);
    bool loadShader(const std::string& path);
    void beginFrame();
    void renderWorld();
    void endFrame();
    std::size_t loadedShaderCount() const noexcept;

private:
    bool initialized_ = false;
    std::string windowTitle_;
    std::vector<std::string> loadedShaders_;
    std::size_t frameIndex_ = 0;
};

} // namespace caparica
