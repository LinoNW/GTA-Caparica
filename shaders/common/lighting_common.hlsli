// Constantes e funções partilhadas entre shaders HLSL (Shader Model 5.0+).

#ifndef CAPARICA_LIGHTING_COMMON_HLSLI
#define CAPARICA_LIGHTING_COMMON_HLSLI

cbuffer FrameConstants : register(b0)
{
    float4x4 gViewProj;
    float3   gCameraPos;
    float    gTimeSeconds;
    float3   gSunDirection;
    float    gTimeOfDay;
    float3   gSunColor;
    float    gFogDensity;
    float3   gFogColor;
    float    gPadding;
};

float3 ComputeDirectionalLighting(float3 normalWS, float3 viewDirWS, float3 albedo, float roughness)
{
    float3 N = normalize(normalWS);
    float3 L = normalize(-gSunDirection);
    float3 V = normalize(viewDirWS);
    float3 H = normalize(L + V);

    float ndotl = saturate(dot(N, L));
    float specPower = lerp(64.0f, 8.0f, saturate(roughness));
    float spec = pow(saturate(dot(N, H)), specPower) * (1.0f - saturate(roughness));

    float3 ambient = albedo * float3(0.18f, 0.21f, 0.26f);
    float3 diffuse = albedo * gSunColor * ndotl;
    float3 specular = gSunColor * spec * 0.35f;

    return ambient + diffuse + specular;
}

float3 ApplyAtmosphericFog(float3 color, float distanceToCamera)
{
    float fogFactor = 1.0f - exp(-distanceToCamera * max(gFogDensity, 0.0001f));
    return lerp(color, gFogColor, saturate(fogFactor));
}

#endif
