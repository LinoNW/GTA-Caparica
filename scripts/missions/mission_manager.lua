-- Gestor de estado de missões (início, objetivos, conclusão e recompensas).

local Natives = require("scripts.core.natives")

local MissionManager = {
    STATE = {
        IDLE = "IDLE",
        ACTIVE = "ACTIVE",
        COMPLETED = "COMPLETED",
        FAILED = "FAILED",
    },
    registry = {},
    activeMission = nil,
    state = "IDLE",
    currentStage = 0,
}

function MissionManager.register(mission)
    assert(mission and mission.id, "Missão inválida: campo 'id' obrigatório")
    MissionManager.registry[mission.id] = mission
end

function MissionManager.start(missionId)
    local mission = MissionManager.registry[missionId]
    if not mission then
        return false, "Missão não encontrada: " .. tostring(missionId)
    end
    MissionManager.activeMission = mission
    MissionManager.state = MissionManager.STATE.ACTIVE
    MissionManager.currentStage = 1

    if mission.onStart then
        mission.onStart(Natives)
    end
    return true
end

function MissionManager.advanceStage()
    local mission = MissionManager.activeMission
    if not mission or MissionManager.state ~= MissionManager.STATE.ACTIVE then
        return
    end

    MissionManager.currentStage = MissionManager.currentStage + 1
    if MissionManager.currentStage > #mission.stages then
        MissionManager.complete()
    else
        local stage = mission.stages[MissionManager.currentStage]
        Natives.ShowSubtitle(stage.objective, 4000)
        if stage.waypoint then
            Natives.SetWaypoint(stage.waypoint.label, stage.waypoint.x, stage.waypoint.z)
        end
    end
end

function MissionManager.complete()
    local mission = MissionManager.activeMission
    if not mission then
        return
    end
    MissionManager.state = MissionManager.STATE.COMPLETED
    Natives.GivePlayerMoney(mission.rewardMoney or 0)
    Natives.ShowSubtitle("MISSÃO CONCLUÍDA: " .. mission.title, 5000)
    MissionManager.activeMission = nil
end

function MissionManager.fail(reason)
    if MissionManager.state ~= MissionManager.STATE.ACTIVE then
        return
    end
    MissionManager.state = MissionManager.STATE.FAILED
    Natives.ShowSubtitle("MISSÃO FALHADA: " .. tostring(reason or "Objetivo perdido"), 4000)
    MissionManager.activeMission = nil
end

return MissionManager
