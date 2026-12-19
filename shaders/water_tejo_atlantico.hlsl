// Shader de água para o Rio Tejo e Atlântico na Costa da Caparica (ondas + Fresnel).

#include "common/lighting_common.hlsli"

cbuffer WaterConstants : register(b1)
{
    float4x4 gWorld;
    float3   gDeepWaterColor;
    float    gWaveAmplitude;
    float3   gShallowWaterColor;
    float    gWaveFrequency;
};

struct VSInput
{
    float3 Position : POSITION;
    float2 TexCoord : TEXCOORD0;
};

struct PSInput
{
    float4 PositionCS : SV_POSITION;
    float3 PositionWS : TEXCOORD0;
    float3 NormalWS   : TEXCOORD1;
};

PSInput VSMain(VSInput input)
{
    PSInput output;
    float4 worldPos = mul(float4(input.Position, 1.0f), gWorld);

    float phaseX = worldPos.x * gWaveFrequency + gTimeSeconds * 1.6f;
    float phaseZ = worldPos.z * gWaveFrequency * 0.8f - gTimeSeconds * 1.2f;
    worldPos.y += (sin(phaseX) + cos(phaseZ)) * 0.5f * gWaveAmplitude;

    float dYdX = cos(phaseX) * gWaveFrequency * 0.5f * gWaveAmplitude;
    float dYdZ = -sin(phaseZ) * gWaveFrequency * 0.4f * gWaveAmplitude;

    output.PositionWS = worldPos.xyz;
    output.PositionCS = mul(worldPos, gViewProj);
    output.NormalWS = normalize(float3(-dYdX, 1.0f, -dYdZ));
    return output;
}

float4 PSMain(PSInput input) : SV_TARGET
{
    float3 N = normalize(input.NormalWS);
    float3 toCam = gCameraPos - input.PositionWS;
    float dist = length(toCam);
    float3 V = normalize(toCam);

    // Efeito Fresnel para misturar cor da água com reflexo do céu
    float fresnel = pow(1.0f - saturate(dot(N, V)), 4.0f);
    float3 waterBase = lerp(gShallowWaterColor, gDeepWaterColor, saturate(dist / 250.0f));
    float3 skyReflection = gFogColor * 1.15f;

    float3 lit = ComputeDirectionalLighting(N, V, waterBase, 0.12f);
    float3 color = lerp(lit, skyReflection, fresnel * 0.75f);
    color = ApplyAtmosphericFog(color, dist);

    return float4(color, 0.92f);
}
