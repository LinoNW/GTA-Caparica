-- Missão base de exemplo: atravessar a Ponte 25 de Abril até ao Monte da Caparica.

local Mission = {
    id = "m01_chegada_caparica",
    title = "Chegada à Caparica",
    rewardMoney = 2500,
    stages = {
        {
            objective = "Entra no carro estacionado em Alcântara.",
            waypoint = { label = "Alcântara", x = -120.0, z = 40.0 },
        },
        {
            objective = "Atravessa a Ponte 25 de Abril e entra no IC20.",
            waypoint = { label = "Portagens Almada", x = 350.0, z = -420.0 },
        },
        {
            objective = "Chega ao ponto de encontro no Monte da Caparica.",
            waypoint = { label = "Monte da Caparica", x = 820.0, z = -980.0 },
        },
    },
}

function Mission.onStart(Natives)
    Natives.SpawnVehicle("infernus_pt", -120.0, 1.0, 40.0, 180.0)
    local firstStage = Mission.stages[1]
    Natives.ShowSubtitle(firstStage.objective, 4500)
    Natives.SetWaypoint(firstStage.waypoint.label, firstStage.waypoint.x, firstStage.waypoint.z)
end

return Mission
