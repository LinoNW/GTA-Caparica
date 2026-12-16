CXX ?= clang++
CXXFLAGS ?= -std=c++20 -Wall -Wextra -Wpedantic -O2 -Iengine/include
TARGET := build/caparica_engine

SRCS := \
	engine/src/main.cpp \
	engine/src/core/Engine.cpp \
	engine/src/physics/PhysicsWorld.cpp \
	engine/src/renderer/Renderer.cpp \
	engine/src/audio/AudioEngine.cpp \
	engine/src/scripting/ScriptVM.cpp

.PHONY: all clean run

all: $(TARGET)

$(TARGET): $(SRCS)
	@mkdir -p build
	$(CXX) $(CXXFLAGS) $(SRCS) -o $(TARGET)

run: $(TARGET)
	./$(TARGET)

clean:
	rm -rf build
