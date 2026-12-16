cmake_minimum_required(VERSION 3.16)
project(CaparicaEngine VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_executable(caparica_engine
    engine/src/main.cpp
    engine/src/core/Engine.cpp
    engine/src/physics/PhysicsWorld.cpp
    engine/src/renderer/Renderer.cpp
    engine/src/audio/AudioEngine.cpp
    engine/src/scripting/ScriptVM.cpp
)

target_include_directories(caparica_engine PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/engine/include
)

if (MSVC)
    target_compile_options(caparica_engine PRIVATE /W4)
else()
    target_compile_options(caparica_engine PRIVATE -Wall -Wextra -Wpedantic)
endif()
