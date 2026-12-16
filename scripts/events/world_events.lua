-- Eventos dinâmicos de mundo aberto e controlo de densidade de trânsito por hora do dia.

local WorldEvents = {
    activeEvent = nil,
}

function WorldEvents.computeTrafficDensity(hourOfDay)
    local h = (hourOfDay or 12) % 24
    -- Hora de ponta na Ponte 25 de Abril e IC20
    if (h >= 7 and h <= 10) or (h >= 17 and h <= 20) then
        return 1.0
    elseif h >= 23 or h <= 5 then
        return 0.25
    end
    return 0.65
end

function WorldEvents.triggerRandomEvent(zoneName)
    WorldEvents.activeEvent = {
        zone = zoneName or "Costa da Caparica",
        type = "street_race_challenge",
        active = true,
    }
    return WorldEvents.activeEvent
end

return WorldEvents
