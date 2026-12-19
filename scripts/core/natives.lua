-- Ponte de funções nativas expostas pelo motor C++ (ScriptVM) à camada Lua.
-- Em execução real no motor, estas funções são sobrescritas pelos bindings C++.

local Natives = {}

function Natives.SpawnVehicle(modelName, x, y, z, heading)
    print(string.format("[Native] SpawnVehicle(%s, %.1f, %.1f, %.1f, %.1f)",
        tostring(modelName), x or 0, y or 0, z or 0, heading or 0))
    return 1
end

function Natives.SetWantedLevel(stars)
    local clamped = math.max(0, math.min(5, math.floor(stars or 0)))
    print(string.format("[Native] SetWantedLevel(%d)", clamped))
    return clamped
end

function Natives.ShowSubtitle(text, durationMs)
    print(string.format("[Subtitle %dms] %s", durationMs or 3000, tostring(text)))
end

function Natives.GivePlayerMoney(amount)
    print(string.format("[Native] GivePlayerMoney(+%d EUR)", math.floor(amount or 0)))
end

function Natives.SetWaypoint(label, x, z)
    print(string.format("[Native] SetWaypoint(%s -> %.1f, %.1f)", tostring(label), x or 0, z or 0))
end

function Natives.GetPlayerPosition()
    return { x = 0.0, y = 0.0, z = 0.0 }
end

return Natives
