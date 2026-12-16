// Shader PBR base para edifícios, estradas e veículos de mundo aberto (HLSL).

#include "common/lighting_common.hlsli"

cbuffer ObjectConstants : register(b1)
{
    float4x4 gWorld;
    float4   gBaseColor;
    float    gRoughness;
    float    gMetallic;
    float2   gObjectPadding;
};

Texture2D    gAlbedoTex : register(t0);
SamplerState gLinearWrap : register(s0);

struct VSInput
{
    float3 Position : POSITION;
    float3 Normal   : NORMAL;
    float2 TexCoord : TEXCOORD0;
};

struct PSInput
{
    float4 PositionCS : SV_POSITION;
    float3 PositionWS : TEXCOORD0;
    float3 NormalWS   : TEXCOORD1;
    float2 TexCoord   : TEXCOORD2;
};

PSInput VSMain(VSInput input)
{
    PSInput output;
    float4 worldPos = mul(float4(input.Position, 1.0f), gWorld);
    output.PositionWS = worldPos.xyz;
    output.PositionCS = mul(worldPos, gViewProj);
    output.NormalWS = normalize(mul((float3x3)gWorld, input.Normal));
    output.TexCoord = input.TexCoord;
    return output;
}

float4 PSMain(PSInput input) : SV_TARGET
{
    float3 texColor = gAlbedoTex.Sample(gLinearWrap, input.TexCoord).rgb;
    float3 albedo = texColor * gBaseColor.rgb;
    float3 viewDir = gCameraPos - input.PositionWS;
    float dist = length(viewDir);

    float3 litColor = ComputeDirectionalLighting(input.NormalWS, viewDir, albedo, gRoughness);
    float3 finalColor = ApplyAtmosphericFog(litColor, dist);
    return float4(finalColor, gBaseColor.a);
}
