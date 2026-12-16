# GTA Caparica

Projeto colaborativo de um jogo de mundo aberto inspirado na série **Grand Theft Auto**, ambientado entre Lisboa, a Ponte 25 de Abril, Almada e a Costa da Caparica.

---

## Arquitetura e Linguagens do Projeto

Um jogo de mundo aberto de grande porte como o **GTA V** (construído sobre o motor **RAGE — Rockstar Advanced Game Engine**) é desenvolvido principalmente em **C++**, mas na prática combina várias linguagens, cada uma responsável pela camada onde oferece o melhor equilíbrio entre desempenho e rapidez de desenvolvimento:

1. **Motor de Jogo e Núcleo (`engine/` — C++20)**
   - Responsável pelo loop principal, gestão direta de memória (arena/streaming), simulação física, áudio 3D e pipeline de renderização.
   - O **C++** é o padrão da indústria AAA porque permite controlar a memória diretamente e extrair o máximo desempenho do CPU e da GPU, essencial para renderizar um mundo aberto sem quebras de fluidez.

2. **Lógica de Missões e Eventos (`scripts/` — Lua)**
   - Responsável por missões, comportamentos de NPCs (peões e PSP/nível de procurado), diálogos e eventos dinâmicos do mundo.
   - Usar uma camada de **scripting (Lua)** evita recompilar o motor C++ inteiro a cada pequeno ajuste de gameplay, acelerando a iteração da equipa.

3. **Gráficos e Efeitos Visuais (`shaders/` — HLSL)**
   - Programas executados diretamente na placa gráfica (**GPU**) para iluminação direcional/PBR, sombras, texturas, reflexos e ondulação na água (Rio Tejo e Atlântico) e pós-processamento.

4. **Ferramentas Internas e Modo Online (`tools/` e `online/` — C#, Python, SQL)**
   - **Ferramentas internas (`tools/`):** editor/validador de zonas e spawns de mapa em **C#** e pipeline de inventário/empacotamento de assets em **Python**.
   - **Modo Online (`online/`):** gestão de sessões multijogador e inventários em **C#**, serviço de matchmaking em **Python** e persistência de contas, personagens, garagens e sessões em **SQL**.

---

## Estrutura de Pastas

```text
GTA-Caparica/
├── CMakeLists.txt            # Configuração de build CMake para o motor C++20
├── Makefile                  # Atalho de compilação direta com clang++ / g++
├── AGENTS.md                 # Regras de colaboração da equipa e fluxo Git/PR
├── engine/                   # Núcleo do motor de jogo (C++20: core, physics, renderer, audio, scripting)
├── scripts/                  # Lógica de missões, peões, polícia e eventos (Lua)
├── shaders/                  # Efeitos gráficos executados na GPU (HLSL)
├── tools/                    # Ferramentas internas (map_editor em C#, asset_pipeline em Python)
├── online/                   # Backend multijogador (session_server em C#, matchmaking em Python, schema SQL)
└── web-prototype/            # Protótipo funcional original em HTML5 / Three.js (preservado)
```

---

## Como Compilar e Testar a Base

### 1. Motor de Jogo (C++20)
```bash
make && ./build/caparica_engine --smoke-test
```
*(Para limpar os ficheiros de compilação: `make clean`.)*

### 2. Ferramentas e Matchmaking (Python 3)
```bash
python3 tools/asset_pipeline/pack_assets.py --dry-run
python3 online/matchmaking_api/matchmaking_service.py --self-test
```

### 3. Esquema da Base de Dados Online (SQL)
```bash
sqlite3 :memory: "PRAGMA foreign_keys = ON;" ".read online/database/schema.sql" ".tables"
```

### 4. Protótipo Web Original (HTML5 / Three.js)
```bash
python3 -m http.server -d web-prototype 8000
```
Depois abre `http://localhost:8000` no browser.
