-- Lógica de nível de procurado (0 a 5 estrelas da PSP), fuga e despacho de patrulhas.

local Natives = require("scripts.core.natives")

local PoliceWanted = {
    maxStars = 5,
    currentStars = 0,
    cooldownSeconds = 0.0,
    lineOfSight = false,
}

function PoliceWanted.reportCrime(severity)
    local nextLevel = math.min(PoliceWanted.maxStars, PoliceWanted.currentStars + (severity or 1))
    PoliceWanted.currentStars = Natives.SetWantedLevel(nextLevel)
    PoliceWanted.lineOfSight = true
    PoliceWanted.cooldownSeconds = 12.0 + (PoliceWanted.currentStars * 4.0)
end

function PoliceWanted.getActivePatrolTargetCount()
    if PoliceWanted.currentStars == 0 then
        return 0
    end
    return math.min(10, PoliceWanted.currentStars * 2)
end

function PoliceWanted.update(deltaTime, playerVisible)
    if PoliceWanted.currentStars == 0 then
        return
    end
    PoliceWanted.lineOfSight = playerVisible and true or false
    if not PoliceWanted.lineOfSight then
        PoliceWanted.cooldownSeconds = PoliceWanted.cooldownSeconds - (deltaTime or 0.0)
        if PoliceWanted.cooldownSeconds <= 0.0 then
            PoliceWanted.currentStars = Natives.SetWantedLevel(0)
            Natives.ShowSubtitle("PSP despistada!", 3000)
        end
    end
end

return PoliceWanted
