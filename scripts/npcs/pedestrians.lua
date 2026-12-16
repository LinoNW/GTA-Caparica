-- Máquina de estados base para NPCs peões (caminhar, dialogar e fugir de perigo).

local Pedestrians = {
    STATE = {
        WANDER = "WANDER",
        TALK = "TALK",
        FLEE = "FLEE",
    },
}

function Pedestrians.createNpc(id, x, z)
    return {
        id = id,
        x = x or 0.0,
        z = z or 0.0,
        state = Pedestrians.STATE.WANDER,
        panicTimer = 0.0,
    }
end

function Pedestrians.onDangerNearby(npc, dangerRadius, distance)
    if distance <= dangerRadius then
        npc.state = Pedestrians.STATE.FLEE
        npc.panicTimer = 8.0
    end
end

function Pedestrians.update(npc, deltaTime)
    if npc.state == Pedestrians.STATE.FLEE then
        npc.panicTimer = math.max(0.0, npc.panicTimer - (deltaTime or 0.0))
        if npc.panicTimer == 0.0 then
            npc.state = Pedestrians.STATE.WANDER
        end
    end
end

return Pedestrians
