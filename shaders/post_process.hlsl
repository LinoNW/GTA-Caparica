// Pós-processamento em ecrã inteiro (tone mapping ACES aproximado + vinheta subtil).

Texture2D    gSceneTexture : register(t0);
SamplerState gLinearClamp  : register(s0);

struct PSInput
{
    float4 PositionCS : SV_POSITION;
    float2 TexCoord   : TEXCOORD0;
};

float3 ToneMapACES(float3 x)
{
    const float a = 2.51f;
    const float b = 0.03f;
    const float c = 2.43f;
    const float d = 0.59f;
    const float e = 0.14f;
    return saturate((x * (a * x + b)) / (x * (c * x + d) + e));
}

float4 PSMain(PSInput input) : SV_TARGET
{
    float3 hdrColor = gSceneTexture.Sample(gLinearClamp, input.TexCoord).rgb;
    float3 mapped = ToneMapACES(hdrColor);

    float2 centered = input.TexCoord - float2(0.5f, 0.5f);
    float vignette = 1.0f - dot(centered, centered) * 0.35f;
    float3 finalColor = mapped * saturate(vignette);

    return float4(finalColor, 1.0f);
}
