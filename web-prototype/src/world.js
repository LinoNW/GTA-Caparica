import * as THREE from '../libs/three.module.js';

// ============================================================================
// UTILITÁRIOS GEOMÉTRICOS 2D & GRAFO PLANAR URBANO (ESTILO GTA)
// ============================================================================
function createSeededRandom(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleQuadBezier(p0, p1, p2, segments = 4) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const mt = 1 - t;
    pts.push({
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      z: mt * mt * p0.z + 2 * mt * t * p1.z + t * t * p2.z
    });
  }
  return pts;
}

function segIntersect2D(a, b, c, d) {
  const rX = b.x - a.x;
  const rZ = b.z - a.z;
  const sX = d.x - c.x;
  const sZ = d.z - c.z;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-8) return null;
  const qpX = c.x - a.x;
  const qpZ = c.z - a.z;
  const t = (qpX * sZ - qpZ * sX) / denom;
  const u = (qpX * rZ - qpZ * rX) / denom;
  if (t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999) {
    return { x: a.x + t * rX, z: a.z + t * rZ, t, u };
  }
  return null;
}

function polySignedArea(pts) {
  if (!pts || pts.length < 3) return 0;
  let a2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    a2 += p1.x * p2.z - p2.x * p1.z;
  }
  return a2 * 0.5;
}

function polyCentroid(pts) {
  let cx = 0;
  let cz = 0;
  if (!pts || pts.length === 0) return { x: 0, z: 0 };
  for (const p of pts) {
    cx += p.x;
    cz += p.z;
  }
  return { x: cx / pts.length, z: cz / pts.length };
}

function pointInPoly(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect = ((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSeg2D(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function clipPolyHalfPlane(poly, px, pz, nx, nz) {
  if (!poly || poly.length < 3) return [];
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = poly[(i - 1 + poly.length) % poly.length];
    const dCur = (cur.x - px) * nx + (cur.z - pz) * nz;
    const dPrev = (prev.x - px) * nx + (prev.z - pz) * nz;
    if (dCur >= 0) {
      if (dPrev < 0) {
        const t = dPrev / (dPrev - dCur);
        out.push({ x: prev.x + (cur.x - prev.x) * t, z: prev.z + (cur.z - prev.z) * t });
      }
      out.push(cur);
    } else if (dPrev >= 0) {
      const t = dPrev / (dPrev - dCur);
      out.push({ x: prev.x + (cur.x - prev.x) * t, z: prev.z + (cur.z - prev.z) * t });
    }
  }
  return out;
}

function insetPolygon(nodes, edgeOffsets) {
  const n = nodes.length;
  const lines = [];
  for (let i = 0; i < n; i++) {
    const p1 = nodes[i];
    const p2 = nodes[(i + 1) % n];
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const off = typeof edgeOffsets === 'number' ? edgeOffsets : edgeOffsets[i];
    lines.push({
      px: p1.x + nx * off,
      pz: p1.z + nz * off,
      dx: dx / len,
      dz: dz / len,
      nx,
      nz,
      off
    });
  }

  const out = [];
  for (let i = 0; i < n; i++) {
    const l1 = lines[(i - 1 + n) % n];
    const l2 = lines[i];
    const denom = l1.dx * l2.dz - l1.dz * l2.dx;
    const orig = nodes[i];
    if (Math.abs(denom) < 0.08) {
      out.push({ x: l2.px, z: l2.pz });
      continue;
    }
    const qpX = l2.px - l1.px;
    const qpZ = l2.pz - l1.pz;
    const t = (qpX * l2.dz - qpZ * l2.dx) / denom;
    const ix = l1.px + t * l1.dx;
    const iz = l1.pz + t * l1.dz;
    const maxMiter = Math.max(Math.abs(l1.off), Math.abs(l2.off)) * 2.25;
    const dist = Math.hypot(ix - orig.x, iz - orig.z);
    if (dist > maxMiter) {
      const dirX = (ix - orig.x) / dist;
      const dirZ = (iz - orig.z) / dist;
      const cx = orig.x + dirX * maxMiter;
      const cz = orig.z + dirZ * maxMiter;
      out.push(
        { x: cx - l1.dx * 2.2, z: cz - l1.dz * 2.2 },
        { x: cx + l2.dx * 2.2, z: cz + l2.dz * 2.2 }
      );
    } else {
      out.push({ x: ix, z: iz });
    }
  }
  return out;
}

// ============================================================================
// AGRUPADOR GPU INSTANCED MESH (Mantém 60 FPS com milhares de detalhes!)
// ============================================================================
class InstancedBatcher {
  constructor() {
    this.buckets = new Map();
  }

  registerBucket(key, geometry, material, castShadow = false, receiveShadow = true) {
    this.buckets.set(key, { geometry, material, castShadow, receiveShadow, items: [] });
  }

  add(key, x, y, z, sx = 1, sy = 1, sz = 1, yaw = 0, colorHex = null, pitch = 0, roll = 0) {
    const b = this.buckets.get(key);
    if (!b) return;
    b.items.push({ x, y, z, sx, sy, sz, yaw, colorHex, pitch, roll });
  }

  flush(scene) {
    const dummy = new THREE.Object3D();
    dummy.rotation.order = 'YXZ';
    const color = new THREE.Color();
    for (const [, b] of this.buckets) {
      if (b.items.length === 0) continue;
      const mesh = new THREE.InstancedMesh(b.geometry, b.material, b.items.length);
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = b.receiveShadow;
      mesh.frustumCulled = false;

      const hasAnyColor = b.items.some((it) => it.colorHex !== null && it.colorHex !== undefined);
      for (let i = 0; i < b.items.length; i++) {
        const it = b.items[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(it.pitch || 0, it.yaw || 0, it.roll || 0);
        dummy.scale.set(it.sx, it.sy, it.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (hasAnyColor) {
          color.setHex(it.colorHex !== null && it.colorHex !== undefined ? it.colorHex : 0xffffff);
          mesh.setColorAt(i, color);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (hasAnyColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
    }
  }
}

export class World {
  static installExponentialHeightFogShader() {
    if (World._expHeightFogInstalled) return;
    World._expHeightFogInstalled = true;

    THREE.ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorldOffset;
  varying float vFogCamY;
#endif
`;

    THREE.ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorldOffset = mvPosition.xyz * mat3( viewMatrix );
  vFogCamY = cameraPosition.y;
#endif
`;

    THREE.ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorldOffset;
  varying float vFogCamY;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`;

    THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogRayDist = length( vFogWorldOffset );
    float fogBaseH = -1.2;
    float fogFalloff = 0.024;
    float camH = clamp( vFogCamY - fogBaseH, -6.0, 260.0 );
    float kDy = fogFalloff * vFogWorldOffset.y;
    float lineIntegral = ( abs( kDy ) > 0.001 )
      ? ( ( 1.0 - exp( - clamp( kDy, -20.0, 20.0 ) ) ) / kDy )
      : ( 1.0 - 0.5 * kDy );
    float heightDensity = fogDensity * 1.45 * exp( - clamp( fogFalloff * camH, -2.5, 8.0 ) );
    float opticalDepth = max( 0.0, heightDensity * fogRayDist * lineIntegral );
    float heightFog = 1.0 - exp( - opticalDepth );
    float upperAtmoFog = 1.0 - exp( - ( fogDensity * 0.46 ) * ( fogDensity * 0.46 ) * fogRayDist * fogRayDist );
    float fogFactor = clamp( max( heightFog, upperAtmoFog * 0.65 ), 0.0, 0.965 );
    float fragWorldY = vFogCamY + vFogWorldOffset.y;
    float lowMistBand = clamp( exp( - max( fragWorldY - fogBaseH, 0.0 ) * 0.038 ), 0.0, 1.0 );
    vec3 horizonMistColor = mix( fogColor, fogColor * vec3( 1.06, 1.03, 0.98 ) + vec3( 0.028, 0.028, 0.034 ), lowMistBand * 0.36 );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, horizonMistColor, fogFactor );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  #endif
#endif
`;
  }

  constructor(scene, renderer = null) {
    World.installExponentialHeightFogShader();
    this.scene = scene;
    this.renderer = renderer;
    this.waterMaterials = [];
    this.envMaps = {};
    this.rng = createSeededRandom(20261125);

    this.colliders = [];
    this.rooftopPads = [];
    this.keepoutZones = [];
    this.roads = [];
    this.roadMeshes = [];
    this.alleys = [];
    this.parks = [];
    this.medians = [];
    this.sidewalkPolys = [];
    this.markingWhiteQuads = [];
    this.markingYellowQuads = [];
    this.buildings = [];
    this.streetLights = [];
    this.trafficLights = [];
    this.animatedMeshes = [];
    this.trams = [];
    this.ferries = [];
    this.tejoWaterY = -1.15;
    this.atlanticWaterY = 8.65;
    this.waterAccessRamps = [];
    this.clouds = [];
    this.ramps = [];
    this.fuelPumps = [];
    this.hydrants = [];
    this.crosswalks = [];
    this.pedPlazas = [];
    this.pedGraph = { nodes: [], edges: [], sidewalkEdges: [] };
    this.trafficNetwork = { nodes: [], directedEdges: [] };

    // Hierarquia estrita de alturas no eixo Y (relativa à cota base local: 0m em Lisboa, 10m na Margem Sul)
    this.roadHeights = {
      terrain: 0.0,        // Terreno base
      plazaOverlay: 0.012, // Relvados / areia não-sobrepostos com estradas
      straightRoad: 0.02,  // Estradas retas aparadas (zero sobreposição)
      intersection: 0.02,  // Tiles poligonais dedicados de cruzamento (encaixe exato aresta-com-aresta, zero sobreposição)
      markings: 0.03,      // Marcações rodoviárias, linhas de paragem e passadeiras
      rails: 0.042,        // Base dos carris do Elétrico 28
      sidewalk: 0.15       // Passeios 3D em calçada portuguesa com lancil em pedra
    };
    this.asphaltUVScale = 8.0; // Escala UV planar global (1 repetição = 8m x 8m em coordenadas de mundo)

    this.worldBounds = { minX: -478, maxX: 372, minZ: -415, maxZ: 865 };

    this.roadGrid = {
      nsX: [-240, -154, -78, 0, 78, 158, 245],
      ewZ: [-242, -138, -38, 40, 122, 204]
    };

    this.playerStartPos = { x: 84, z: 184 };
    this.groveMarkerPos = { x: 91.5, z: 184 };
    this.cjGaragePos = { x: 88, z: 168 };
    this.bridgeEntryPos = { x: -154, z: 192 };
    this.divinaGulaPos = { x: -384, z: 813, y: 10, radius: 5.0 };

    this.payNSprays = [
      { x: -194, z: 168, y: 0, radius: 8.0, name: 'Oficina Alcântara' },
      { x: -118, z: -186, y: 0, radius: 8.0, name: 'Oficina Marquês / Centro' },
      { x: -152, z: 636, y: 10, radius: 8.0, name: 'Oficina Almada (Margem Sul)' }
    ];
    this.ammuNationPos = { x: -70, z: 68, y: 0, radius: 3.8 };
    this.cluckinBellPos = { x: 35, z: -6, y: 0, radius: 3.8 };
    this.hospitalPos = { x: 89, z: -92, y: 0 };
    this.policeStationPos = { x: -89, z: -92, y: 0 };

    this.trafficClock = 0;
    this.trafficLightState = { nsGreen: true, nsYellow: false, ewGreen: false, ewYellow: false };

    this.gameHour = 17.8;
    this.timePresets = [
      { hour: 17.8, label: 'Pôr-do-Sol Dourado sobre o Tejo' },
      { hour: 23.0, label: 'Noite Urbana Iluminada' },
      { hour: 12.2, label: 'Meio-Dia de Sol' }
    ];
    this.presetIdx = 0;
    this.lastSkyTheme = '';
    this.nightFactor = 0.25;

    this.unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    this.unitCrown = new THREE.DodecahedronGeometry(1, 0);

    this.pbrUniforms = {
      uAOStrength: { value: 0.46 },
      uGIBounceColor: { value: new THREE.Color(0xe0a56d) },
      uGIBounceIntensity: { value: 0.22 }
    };

    this.textures = this.createProceduralTextures();
    this.materials = this.createSharedMaterials();
    this.instancer = this.createInstancer();

    this.registerLandmarkKeepouts();
    this.buildSkyAndLighting();
    this.buildGroundAndWater();
    this.buildMarquesAndParqueEduardoVII();
    this.buildRoadHierarchyNetwork();
    this.buildPracaDoComercioAndArco();
    this.buildRossioAndLiberdade();
    this.buildCasteloDeSaoJorge();
    this.buildElevadorSantaJusta();
    this.buildPonte25DeAbrilAndMargemSul();
    this.buildInteractiveShopsAndLandmarks();
    this.buildUrbanDistrictsAndBlocks();
    this.finalizeRoadMarkingsMesh();
    this.buildTramsAndFerries();
    this.buildStuntRamps();
    this.buildStreetFurnitureAndLights();

    this.instancer.flush(this.scene);

    this.buildPedestrianNavigationSystem();
    this.buildWaypointBeacon();
    this.applyLightingForHour(this.gameHour);
  }

  enhancePBRMaterial(mat, preset = 'urban') {
    if (!mat || !mat.isMeshStandardMaterial) return mat;
    const presetParams =
      preset === 'ground'
        ? new THREE.Vector4(0.18, 0.14, 0.12, 0.34)
        : preset === 'foliage'
          ? new THREE.Vector4(0.28, 0.08, 0.04, 0.22)
          : new THREE.Vector4(1.0, 0.12, 0.18, 0.38);

    const sharedUniforms = this.pbrUniforms;
    mat.customProgramCacheKey = () => `caparica-pbr-${preset}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uAOStrength = sharedUniforms.uAOStrength;
      shader.uniforms.uGIBounceColor = sharedUniforms.uGIBounceColor;
      shader.uniforms.uGIBounceIntensity = sharedUniforms.uGIBounceIntensity;
      shader.uniforms.uPbrParams = { value: presetParams };

      shader.vertexShader = shader.vertexShader
        .replace(
          'void main() {',
          `varying vec3 vPbrWorldPos;
varying vec3 vPbrWorldNormal;
void main() {`
        )
        .replace(
          '#include <fog_vertex>',
          `#include <fog_vertex>
  vec4 pbrLocalPos = vec4( transformed, 1.0 );
  vec3 pbrLocalNorm = objectNormal;
  #ifdef USE_INSTANCING
    pbrLocalPos = instanceMatrix * pbrLocalPos;
    pbrLocalNorm = mat3( instanceMatrix ) * pbrLocalNorm;
  #endif
  vPbrWorldPos = ( modelMatrix * pbrLocalPos ).xyz;
  vPbrWorldNormal = normalize( mat3( modelMatrix ) * pbrLocalNorm );`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uAOStrength;
uniform vec3 uGIBounceColor;
uniform float uGIBounceIntensity;
uniform vec4 uPbrParams;
varying vec3 vPbrWorldPos;
varying vec3 vPbrWorldNormal;

float pbrHash21( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}

float pbrNoise2D( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float a = pbrHash21( i );
  float b = pbrHash21( i + vec2( 1.0, 0.0 ) );
  float c = pbrHash21( i + vec2( 0.0, 1.0 ) );
  float d = pbrHash21( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
  float pbrBaseGroundY = ( vPbrWorldPos.z > 575.5 ) ? 10.0 : 0.0;
  float pbrHeightAboveGround = max( 0.0, vPbrWorldPos.y - pbrBaseGroundY - 0.12 );
  vec2 pbrNoiseCoord = vPbrWorldPos.xz + vec2( vPbrWorldPos.y * 0.37, -vPbrWorldPos.y * 0.29 );
  float pbrMacroN = pbrNoise2D( pbrNoiseCoord * 0.11 );
  float pbrMicroN = pbrNoise2D( pbrNoiseCoord * 0.62 );
  float pbrWearN = pbrMacroN * 0.65 + pbrMicroN * 0.35;
  float pbrVerticality = 1.0 - abs( clamp( vPbrWorldNormal.y, -1.0, 1.0 ) );
  float pbrGroundDust = ( 1.0 - smoothstep( 0.0, 1.6, pbrHeightAboveGround ) ) * pbrVerticality;
  float pbrTopDust = smoothstep( 0.65, 0.98, vPbrWorldNormal.y ) * smoothstep( 0.42, 0.85, pbrWearN ) * 0.32;
  float pbrDustMask = clamp( ( pbrGroundDust + pbrTopDust ) * uPbrParams.z, 0.0, 0.26 );
  diffuseColor.rgb *= mix( 0.955, 1.045, pbrWearN );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.56, 0.51, 0.44 ), pbrDustMask );`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
  roughnessFactor = clamp( roughnessFactor + ( pbrWearN - 0.5 ) * uPbrParams.y + pbrDustMask * 0.10, 0.05, 0.99 );`
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
  float pbrCreviceAO = mix( 1.0 - uAOStrength * uPbrParams.x * pbrVerticality * 0.68, 1.0, smoothstep( 0.0, 2.6, pbrHeightAboveGround ) );
  float pbrUnderAO = mix( 1.0, 1.0 - uAOStrength * 0.45, smoothstep( -0.1, -0.85, vPbrWorldNormal.y ) );
  float pbrNormalDev = 1.0 - clamp( dot( normal, geometryNormal ), 0.0, 1.0 );
  float pbrCavityAO = 1.0 - clamp( pbrNormalDev * 1.45 * uPbrParams.w, 0.0, 0.28 );
  float pbrCombinedAO = clamp( pbrCreviceAO * pbrUnderAO * pbrCavityAO, 0.38, 1.0 );
  reflectedLight.indirectDiffuse *= pbrCombinedAO;
  #if defined( USE_ENVMAP ) && defined( STANDARD )
    float pbrDotNV = saturate( dot( geometry.normal, geometry.viewDir ) );
    reflectedLight.indirectSpecular *= computeSpecularOcclusion( pbrDotNV, pbrCombinedAO, material.roughness );
  #else
    reflectedLight.indirectSpecular *= pbrCombinedAO;
  #endif
  float pbrBounceMask = ( 1.0 - smoothstep( 0.0, 9.5, pbrHeightAboveGround ) ) * clamp( pbrVerticality * 0.85 + max( 0.0, -vPbrWorldNormal.y ) * 0.9, 0.0, 1.0 );
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uGIBounceColor * ( uGIBounceIntensity * pbrBounceMask * pbrCombinedAO );`
        );
    };
    return mat;
  }

  createInstancer() {
    const inst = new InstancedBatcher();
    inst.registerBucket(
      'parapet',
      this.unitBox,
      this.enhancePBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          normalMap: this.textures.concreteDetailNormal,
          normalScale: new THREE.Vector2(0.32, 0.32),
          roughnessMap: this.textures.concreteDetailRough,
          roughness: 0.9,
          metalness: 0.08
        }),
        'urban'
      ),
      false,
      true
    );
    inst.registerBucket(
      'acBody',
      this.unitBox,
      this.enhancePBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          normalMap: this.textures.concreteDetailNormal,
          normalScale: new THREE.Vector2(0.18, 0.18),
          roughnessMap: this.textures.concreteDetailRough,
          roughness: 0.62,
          metalness: 0.45
        }),
        'urban'
      ),
      true,
      true
    );
    inst.registerBucket(
      'acGrille',
      this.unitCyl,
      new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.7, metalness: 0.6 }),
      false,
      false
    );
    inst.registerBucket(
      'solar',
      this.unitBox,
      new THREE.MeshStandardMaterial({ color: 0x162c4a, roughness: 0.22, metalness: 0.75 }),
      false,
      false
    );
    inst.registerBucket(
      'alleyProp',
      this.unitBox,
      this.enhancePBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          normalMap: this.textures.concreteDetailNormal,
          normalScale: new THREE.Vector2(0.28, 0.28),
          roughnessMap: this.textures.concreteDetailRough,
          roughness: 0.84,
          metalness: 0.22
        }),
        'urban'
      ),
      true,
      true
    );
    inst.registerBucket(
      'treeTrunk',
      new THREE.CylinderGeometry(0.24, 0.36, 1, 6),
      this.enhancePBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x593e28,
          normalMap: this.textures.woodNormal,
          normalScale: new THREE.Vector2(0.45, 0.45),
          roughness: 0.95
        }),
        'foliage'
      ),
      true,
      false
    );
    inst.registerBucket(
      'treeCanopy',
      new THREE.IcosahedronGeometry(1, 1),
      this.enhancePBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          normalMap: this.textures.grassNormal,
          normalScale: new THREE.Vector2(0.48, 0.48),
          roughnessMap: this.textures.grassRough,
          roughness: 0.9
        }),
        'foliage'
      ),
      true,
      true
    );
    inst.registerBucket(
      'palmTrunk',
      new THREE.CylinderGeometry(0.16, 0.28, 1, 7),
      this.enhancePBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x735438,
          normalMap: this.textures.woodNormal,
          normalScale: new THREE.Vector2(0.45, 0.45),
          roughness: 0.92
        }),
        'foliage'
      ),
      true,
      false
    );
    inst.registerBucket(
      'palmFrond',
      new THREE.BoxGeometry(0.42, 0.06, 2.5),
      this.enhancePBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x3a782c,
          normalMap: this.textures.grassNormal,
          normalScale: new THREE.Vector2(0.32, 0.32),
          roughness: 0.82
        }),
        'foliage'
      ),
      true,
      true
    );
    inst.registerBucket(
      'bridgeTruss',
      this.unitBox,
      this.materials.bridgeRed,
      false,
      true
    );
    inst.registerBucket(
      'urbanProp',
      this.unitBox,
      this.enhancePBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          normalMap: this.textures.concreteDetailNormal,
          normalScale: new THREE.Vector2(0.24, 0.24),
          roughnessMap: this.textures.concreteDetailRough,
          roughness: 0.72,
          metalness: 0.32
        }),
        'urban'
      ),
      true,
      true
    );
    inst.registerBucket(
      'umbrellaCanopy',
      new THREE.ConeGeometry(1.55, 0.55, 8),
      this.enhancePBRMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), 'urban'),
      true,
      true
    );
    inst.registerBucket(
      'cliffRockProp',
      new THREE.DodecahedronGeometry(1, 0),
      this.materials.cliff,
      true,
      true
    );
    inst.registerBucket(
      'bench',
      this.unitBox,
      this.enhancePBRMaterial(new THREE.MeshStandardMaterial({ color: 0x6b482b, roughness: 0.85 }), 'urban'),
      false,
      true
    );
    const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
    contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      color: 0x05070c,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5
    });
    inst.registerBucket('contactShadow', contactShadowGeo, this.contactShadowMat, false, false);
    return inst;
  }

  registerLandmarkKeepouts() {
    this.keepoutZones = [
      { type: 'circle', x: 0, z: -242, r: 37.5, y: 0 },
      { type: 'box', minX: -46.5, maxX: -29.5, minZ: 53.5, maxZ: 70.5, y: 0 },
      { type: 'box', minX: -77, maxX: -66.5, minZ: 61, maxZ: 75, y: 0 },
      { type: 'box', minX: 73, maxX: 103, minZ: 146, maxZ: 197, y: 0 },
      { type: 'box', minX: -124, maxX: -84, minZ: -112, maxZ: -72, y: 0 },
      { type: 'box', minX: 84, maxX: 124, minZ: -112, maxZ: -72, y: 0 },
      { type: 'box', minX: -133, maxX: -105, minZ: -199, maxZ: -173, y: 0 },
      { type: 'box', minX: -237, maxX: -211, minZ: 118, maxZ: 225, y: 0 },
      { type: 'box', minX: -217, maxX: -146, minZ: 181, maxZ: 202, y: 0 },
      { type: 'box', minX: -252, maxX: -196, minZ: 590, maxZ: 622, y: 10 },
      { type: 'box', minX: -166, maxX: -138, minZ: 624, maxZ: 649, y: 10 }
    ];
  }

  isInKeepoutZone(x, z, margin = 0, y = 0) {
    for (const k of this.keepoutZones) {
      if (Math.abs((k.y || 0) - y) > 4) continue;
      if (k.type === 'circle') {
        if (Math.hypot(x - k.x, z - k.z) < k.r + margin) return true;
      } else if (
        x >= k.minX - margin &&
        x <= k.maxX + margin &&
        z >= k.minZ - margin &&
        z <= k.maxZ + margin
      ) {
        return true;
      }
    }
    return false;
  }

  // ==========================================================================
  // TEXTURAS PROCEDURAIS RICAS + ASFALTO TOROIDAL CONTÍNUO (UVs GLOBAIS)
  // ==========================================================================
  createProceduralTextures() {
    const makeCanvasTex = (w, h, drawFn, repeatX = 1, repeatY = 1, clamp = false) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      drawFn(ctx, w, h);
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = 4;
      return tex;
    };

    const makeLinearTex = (w, h, drawFn, repeatX = 1, repeatY = 1, clamp = false, anisotropy = 4) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      drawFn(ctx, w, h);
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.encoding = THREE.LinearEncoding;
      tex.anisotropy = anisotropy;
      return tex;
    };

    // Converte qualquer campo de altura procedural num Tangent-Space Normal Map linear via filtro Sobel 3x3 toroidal
    const makeNormalMapFromHeight = (w, h, drawHeightFn, strength = 2.0, repeatX = 1, repeatY = 1, anisotropy = 4) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      drawHeightFn(ctx, w, h);
      const src = ctx.getImageData(0, 0, w, h).data;
      const outImg = ctx.createImageData(w, h);
      const dst = outImg.data;

      const sampleH = (x, y) => {
        const wx = ((x % w) + w) % w;
        const wy = ((y % h) + h) % h;
        return src[(wy * w + wx) * 4] / 255;
      };

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const tl = sampleH(x - 1, y - 1);
          const t = sampleH(x, y - 1);
          const tr = sampleH(x + 1, y - 1);
          const l = sampleH(x - 1, y);
          const r = sampleH(x + 1, y);
          const bl = sampleH(x - 1, y + 1);
          const b = sampleH(x, y + 1);
          const br = sampleH(x + 1, y + 1);

          const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
          const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);
          const nx = -dX * strength;
          const ny = dY * strength;
          const nz = 1.0;
          const invLen = 1.0 / Math.hypot(nx, ny, nz);

          const idx = (y * w + x) * 4;
          dst[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
          dst[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
          dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
          dst[idx + 3] = 255;
        }
      }
      ctx.putImageData(outImg, 0, 0);
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.encoding = THREE.LinearEncoding;
      tex.anisotropy = anisotropy;
      return tex;
    };

    const contactShadow = makeLinearTex(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const r = w * 0.48;
      const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.92)');
      grad.addColorStop(0.38, 'rgba(0, 0, 0, 0.62)');
      grad.addColorStop(0.72, 'rgba(0, 0, 0, 0.22)');
      grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }, 1, 1, true, 2);

    const drawCalcadaHeight = (ctx, w, h) => {
      ctx.fillStyle = '#2c2c2c';
      ctx.fillRect(0, 0, w, h);
      const step = 16;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const v = 186 + (((x * 13 + y * 29) % 5) * 12);
          ctx.fillStyle = `rgb(${v - 28},${v - 28},${v - 28})`;
          ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x + 2.5, y + 2.5, step - 5, step - 5);
        }
      }
    };

    const drawCalcadaRough = (ctx, w, h) => {
      // Juntas de argamassa e pó foscas (~240), pedras calcárias ligeiramente polidas pelos passos (~132..165)
      ctx.fillStyle = 'rgb(242,242,242)';
      ctx.fillRect(0, 0, w, h);
      const step = 16;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const wear = 132 + (((x * 19 + y * 37) % 7) * 6);
          ctx.fillStyle = `rgb(${wear},${wear},${wear})`;
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
        }
      }
      for (let i = 0; i < 42; i++) {
        const px = (i * 53) % w;
        const py = (i * 97) % h;
        const v = i % 2 === 0 ? 226 : 118;
        ctx.fillStyle = `rgba(${v},${v},${v},0.28)`;
        ctx.fillRect(px, py, 20 + (i % 18), 16 + (i % 14));
      }
    };

    const drawCalcadaAlbedo = (ctx, w, h, darkHex, lightHex, midHex) => {
      ctx.fillStyle = '#9d9586';
      ctx.fillRect(0, 0, w, h);
      const step = 16;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const checker = ((x / step) + (y / step)) % 4 === 0;
          ctx.fillStyle = checker ? darkHex : ((x + y) % 32 === 0 ? lightHex : midHex);
          ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
          if (((x * 7 + y * 13) % 11) === 0) {
            ctx.fillStyle = 'rgba(154, 138, 114, 0.20)';
            ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
          }
        }
      }
      // Pó calcário subtil e manchas de desgaste pedonal
      for (let i = 0; i < 36; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(176, 162, 136, 0.14)' : 'rgba(65, 60, 52, 0.09)';
        ctx.fillRect((i * 47) % w, (i * 71) % h, 24 + (i % 20), 18 + (i % 16));
      }
    };

    const calcada = makeCanvasTex(256, 256, (ctx, w, h) => {
      drawCalcadaAlbedo(ctx, w, h, '#494a52', '#dad5ca', '#bdb8ac');
    }, 68, 68);
    const calcadaNormal = makeNormalMapFromHeight(256, 256, drawCalcadaHeight, 2.1, 68, 68);
    const calcadaRough = makeLinearTex(256, 256, drawCalcadaRough, 68, 68);

    const sidewalkCalcada = makeCanvasTex(256, 256, (ctx, w, h) => {
      drawCalcadaAlbedo(ctx, w, h, '#4c4e56', '#dcd7cb', '#bfb9ad');
    }, 1, 1);
    const sidewalkCalcadaNormal = makeNormalMapFromHeight(256, 256, drawCalcadaHeight, 2.1, 1, 1);
    const sidewalkCalcadaRough = makeLinearTex(256, 256, drawCalcadaRough, 1, 1);

    const rossioWave = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#d4d0c5';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#2d2f36';
      ctx.lineWidth = 12;
      for (let row = -32; row <= h + 32; row += 32) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 8) {
          const y = row + Math.sin((x / w) * Math.PI * 4) * 11;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 34; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(174, 160, 134, 0.14)' : 'rgba(52, 48, 42, 0.08)';
        ctx.fillRect((i * 59) % w, (i * 83) % h, 24, 18);
      }
    }, 1, 1);
    const rossioWaveNormal = makeNormalMapFromHeight(256, 256, (ctx, w, h) => {
      drawCalcadaHeight(ctx, w, h);
      ctx.strokeStyle = 'rgba(220,220,220,0.35)';
      ctx.lineWidth = 10;
      for (let row = -32; row <= h + 32; row += 32) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 8) {
          const y = row + Math.sin((x / w) * Math.PI * 4) * 11;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }, 2.1, 1, 1);

    // Asfalto puro toroidalmente contínuo (seamless) com desgaste de pneus, remendos de alcatrão, fissuras e pó mineral!
    const fillWrappedRectHelper = (ctx, w, h, rx, ry, rw, rh) => {
      const x0 = ((Math.floor(rx) % w) + w) % w;
      const y0 = ((Math.floor(ry) % h) + h) % h;
      for (const ox of [0, -w]) {
        for (const oy of [0, -h]) {
          const dx = x0 + ox;
          const dy = y0 + oy;
          if (dx + rw > 0 && dx < w && dy + rh > 0 && dy < h) {
            ctx.fillRect(dx, dy, rw, rh);
          }
        }
      }
    };

    const asphalt = makeCanvasTex(512, 512, (ctx, w, h) => {
      let seed = 48271;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      ctx.fillStyle = '#252830';
      ctx.fillRect(0, 0, w, h);

      // Remendos subtis de alcatrão e manchas de pó/desgaste
      for (let i = 0; i < 84; i++) {
        ctx.fillStyle =
          i % 4 === 0
            ? 'rgba(72, 68, 62, 0.16)'
            : i % 2 === 0
              ? 'rgba(54, 57, 68, 0.22)'
              : 'rgba(22, 24, 30, 0.24)';
        const pw = 18 + Math.floor(rand() * 38);
        const ph = 18 + Math.floor(rand() * 38);
        fillWrappedRectHelper(ctx, w, h, rand() * w, rand() * h, pw, ph);
      }

      // Trilhos subtis de desgaste de rodagem (toroidais em X e Y para cruzamentos sem costura)
      ctx.fillStyle = 'rgba(18, 20, 26, 0.12)';
      fillWrappedRectHelper(ctx, w, h, 92, 0, 54, h);
      fillWrappedRectHelper(ctx, w, h, 356, 0, 54, h);
      ctx.fillStyle = 'rgba(92, 86, 76, 0.08)';
      fillWrappedRectHelper(ctx, w, h, 224, 0, 62, h);

      const tones = ['#323540', '#1d1f26', '#3a3d48', '#22242c', '#454340'];
      for (let i = 0; i < 6200; i++) {
        ctx.fillStyle = tones[i % tones.length];
        const sz = i % 5 === 0 ? 2 : 1.5;
        fillWrappedRectHelper(ctx, w, h, rand() * w, rand() * h, sz, sz);
      }

      // Micro-fissuras seladas com betume escuro
      ctx.strokeStyle = 'rgba(14, 15, 20, 0.42)';
      ctx.lineWidth = 1.1;
      for (let c = 0; c < 9; c++) {
        let cx = rand() * w;
        let cy = rand() * h;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 5; s++) {
          cx += (rand() - 0.5) * 34;
          cy += (rand() - 0.5) * 34;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    }, 1, 1);
    asphalt.anisotropy = 8;

    const asphaltNormal = makeNormalMapFromHeight(512, 512, (ctx, w, h) => {
      let seed = 91823;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 8200; i++) {
        const v = 86 + Math.floor(rand() * 104);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        fillWrappedRectHelper(ctx, w, h, rand() * w, rand() * h, 2, 2);
      }
      ctx.strokeStyle = 'rgba(34,34,34,0.58)';
      ctx.lineWidth = 1.4;
      for (let c = 0; c < 11; c++) {
        let cx = rand() * w;
        let cy = rand() * h;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 6; s++) {
          cx += (rand() - 0.5) * 32;
          cy += (rand() - 0.5) * 32;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    }, 1.85, 1, 1, 8);

    const asphaltRough = makeLinearTex(512, 512, (ctx, w, h) => {
      let seed = 31337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      // Base rugosa ~0.82 (rgb 210), variando entre zonas polidas/óleo (~118) e agregado poeirento (~246)
      ctx.fillStyle = 'rgb(212,212,212)';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 120; i++) {
        const isPolished = i % 3 === 0;
        const v = isPolished ? 118 + Math.floor(rand() * 34) : 216 + Math.floor(rand() * 30);
        ctx.fillStyle = `rgba(${v},${v},${v},0.38)`;
        fillWrappedRectHelper(ctx, w, h, rand() * w, rand() * h, 22 + rand() * 48, 22 + rand() * 48);
      }
      // Trilhos de pneu ligeiramente mais polidos
      ctx.fillStyle = 'rgba(136,136,136,0.26)';
      fillWrappedRectHelper(ctx, w, h, 92, 0, 52, h);
      fillWrappedRectHelper(ctx, w, h, 356, 0, 52, h);
    }, 1, 1, false, 8);

    const alley = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#222328';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) {
        ctx.fillStyle = i % 4 === 0 ? '#3a3835' : i % 3 === 0 ? '#2d2f36' : '#18191d';
        ctx.fillRect((i * 47) % w, (i * 89) % h, 3, 3);
      }
      ctx.fillStyle = '#3f4149';
      ctx.fillRect(0, 0, 18, h);
      ctx.fillRect(w - 18, 0, 18, h);
      ctx.fillStyle = '#141519';
      ctx.fillRect(w / 2 - 5, 0, 10, h);
    }, 1, 1);

    const alleyRough = makeLinearTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(218,218,218)';
      ctx.fillRect(0, 0, w, h);
      // Valeta húmida central mais especular + bermas poeirentas foscas
      ctx.fillStyle = 'rgb(112,112,112)';
      ctx.fillRect(w / 2 - 9, 0, 18, h);
      ctx.fillStyle = 'rgb(242,242,242)';
      ctx.fillRect(0, 0, 22, h);
      ctx.fillRect(w - 22, 0, 22, h);
      for (let i = 0; i < 45; i++) {
        const v = i % 2 === 0 ? 142 : 234;
        ctx.fillStyle = `rgba(${v},${v},${v},0.3)`;
        ctx.fillRect((i * 41) % w, (i * 73) % h, 26, 24);
      }
    }, 1, 1);

    const makeSkyscraperFacade = (glassDark, glassLit, mullionHex, spandrelHex) => {
      const map = makeCanvasTex(256, 512, (ctx, w, h) => {
        ctx.fillStyle = spandrelHex;
        ctx.fillRect(0, 0, w, h);
        const rows = 14;
        const cols = 8;
        const cw = w / cols;
        const rh = (h - 44) / rows;

        for (let r = 0; r < rows; r++) {
          const y = 8 + r * rh;
          ctx.fillStyle = spandrelHex;
          ctx.fillRect(0, y - 2, w, 5);
          // Oclusão subtil sob cada spandrel
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(0, y + 2, w, 2.5);
          for (let c = 0; c < cols; c++) {
            const x = c * cw;
            const hash = (r * 13 + c * 7 + (r % 3) * 5) % 11;
            const isLit = hash < 3;
            const isMid = hash === 3 || hash === 4;
            const grad = ctx.createLinearGradient(x, y + 3, x, y + rh - 3);
            grad.addColorStop(0, isMid ? '#4c6d8c' : isLit ? '#3a5772' : glassDark);
            grad.addColorStop(1, '#162230');
            ctx.fillStyle = grad;
            ctx.fillRect(x + 3, y + 3, cw - 6, rh - 6);
            ctx.fillStyle = 'rgba(220,240,255,0.12)';
            ctx.fillRect(x + 4, y + 4, (cw - 8) * 0.45, (rh - 8) * 0.55);
          }
        }
        ctx.fillStyle = mullionHex;
        for (let c = 0; c <= cols; c++) {
          ctx.fillRect(c * cw - 1.5, 0, 3, h);
        }
        ctx.fillStyle = '#181c24';
        ctx.fillRect(0, h - 40, w, 40);
        ctx.fillStyle = '#3c4c5e';
        for (let lx = 16; lx < w - 16; lx += 56) {
          ctx.fillRect(lx, h - 32, 40, 32);
        }
        // Poeira urbana subtil junto ao nível térreo
        const dustGrad = ctx.createLinearGradient(0, h - 26, 0, h);
        dustGrad.addColorStop(0, 'rgba(130, 118, 102, 0.0)');
        dustGrad.addColorStop(1, 'rgba(130, 118, 102, 0.22)');
        ctx.fillStyle = dustGrad;
        ctx.fillRect(0, h - 26, w, 26);
      }, 1, 1);

      const emissiveMap = makeCanvasTex(256, 512, (ctx, w, h) => {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        const rows = 14;
        const cols = 8;
        const cw = w / cols;
        const rh = (h - 44) / rows;
        for (let r = 0; r < rows; r++) {
          const y = 8 + r * rh;
          for (let c = 0; c < cols; c++) {
            const x = c * cw;
            const hash = (r * 13 + c * 7 + (r % 3) * 5) % 11;
            if (hash < 3) {
              ctx.fillStyle = hash === 0 ? glassLit : hash === 1 ? '#ffe6b3' : '#cce6ff';
              ctx.fillRect(x + 4, y + 4, cw - 8, rh - 8);
            } else if (hash === 4) {
              ctx.fillStyle = 'rgba(180,210,240,0.35)';
              ctx.fillRect(x + 4, y + 4, cw - 8, rh - 8);
            }
          }
        }
        ctx.fillStyle = '#ffd98e';
        for (let lx = 16; lx < w - 16; lx += 56) {
          ctx.fillRect(lx + 2, h - 30, 36, 28);
        }
      }, 1, 1);

      return { map, emissiveMap };
    };

    const skyscraperNormal = makeNormalMapFromHeight(256, 512, (ctx, w, h) => {
      ctx.fillStyle = '#b4b4b4';
      ctx.fillRect(0, 0, w, h);
      const rows = 14;
      const cols = 8;
      const cw = w / cols;
      const rh = (h - 44) / rows;
      for (let r = 0; r < rows; r++) {
        const y = 8 + r * rh;
        ctx.fillStyle = '#dcdcdc';
        ctx.fillRect(0, y - 2, w, 5);
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = '#525252';
          ctx.fillRect(c * cw + 3, y + 3, cw - 6, rh - 6);
        }
      }
      ctx.fillStyle = '#f0f0f0';
      for (let c = 0; c <= cols; c++) ctx.fillRect(c * cw - 1.5, 0, 3, h);
      ctx.fillStyle = '#909090';
      ctx.fillRect(0, h - 40, w, 40);
      ctx.fillStyle = '#484848';
      for (let lx = 16; lx < w - 16; lx += 56) ctx.fillRect(lx, h - 32, 40, 32);
    }, 1.8, 1, 1);

    const skyscraperRough = makeLinearTex(256, 512, (ctx, w, h) => {
      // Spandrels metálicos/compósitos (~140), caixilhos (~98), painéis de vidro refletores (~28..48) com variação subtil de pó
      ctx.fillStyle = 'rgb(142,142,142)';
      ctx.fillRect(0, 0, w, h);
      const rows = 14;
      const cols = 8;
      const cw = w / cols;
      const rh = (h - 44) / rows;
      for (let r = 0; r < rows; r++) {
        const y = 8 + r * rh;
        for (let c = 0; c < cols; c++) {
          const g = 28 + (((r * 11 + c * 7) % 5) * 5);
          ctx.fillStyle = `rgb(${g},${g},${g})`;
          ctx.fillRect(c * cw + 3, y + 3, cw - 6, rh - 6);
        }
      }
      ctx.fillStyle = 'rgb(96,96,96)';
      for (let c = 0; c <= cols; c++) ctx.fillRect(c * cw - 1.5, 0, 3, h);
      ctx.fillStyle = 'rgb(180,180,180)';
      ctx.fillRect(0, h - 40, w, 40);
      ctx.fillStyle = 'rgb(34,34,34)';
      for (let lx = 16; lx < w - 16; lx += 56) ctx.fillRect(lx, h - 32, 40, 32);
    }, 1, 1);

    const makeCommercialFacade = (wallHex, shutterHex, shopBandHex, shopSignText, azulejo = false) => {
      const map = makeCanvasTex(256, 512, (ctx, w, h) => {
        ctx.fillStyle = wallHex;
        ctx.fillRect(0, 0, w, h);
        if (azulejo) {
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1;
          for (let y = 0; y < h - 108; y += 16) {
            for (let x = 0; x < w; x += 16) {
              ctx.strokeRect(x, y, 16, 16);
              if (((x + y) / 16) % 2 === 0) {
                ctx.fillStyle = 'rgba(255,255,255,0.13)';
                ctx.fillRect(x + 4, y + 4, 8, 8);
              }
            }
          }
        } else {
          ctx.fillStyle = 'rgba(0,0,0,0.045)';
          for (let y = 0; y < h - 108; y += 6) {
            if ((y / 6) % 3 === 0) ctx.fillRect(0, y, w, 2);
          }
          // Desgaste subtil no reboco
          for (let i = 0; i < 42; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(90, 74, 58, 0.06)' : 'rgba(245, 238, 224, 0.05)';
            ctx.fillRect((i * 37) % w, (i * 61) % (h - 110), 18 + (i % 16), 24 + (i % 20));
          }
        }
        // Sombra de contacto/cornija superior
        const topAo = ctx.createLinearGradient(0, 0, 0, 18);
        topAo.addColorStop(0, 'rgba(20, 18, 16, 0.28)');
        topAo.addColorStop(1, 'rgba(20, 18, 16, 0.0)');
        ctx.fillStyle = topAo;
        ctx.fillRect(0, 0, w, 18);

        ctx.fillStyle = '#cfc9bc';
        ctx.fillRect(0, h - 108, w, 108);
        ctx.fillStyle = shopBandHex;
        ctx.fillRect(8, h - 104, w - 16, 22);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(8, h - 82, w - 16, 4);
        ctx.fillStyle = '#fff5d6';
        ctx.font = 'bold 14px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(shopSignText, w / 2, h - 88);

        for (const sx of [18, 98, 178]) {
          ctx.fillStyle = '#20222a';
          ctx.fillRect(sx, h - 78, 60, 78);
          ctx.fillStyle = '#4e5f70';
          ctx.fillRect(sx + 5, h - 72, 50, 46);
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(sx + 7, h - 70, 20, 42);
          ctx.fillStyle = '#4e3b2b';
          ctx.fillRect(sx + 5, h - 24, 50, 24);
        }

        const rows = 5;
        const cols = 4;
        const cw = w / cols;
        const startY = 20;
        const rowH = (h - 134) / rows;
        for (let r = 0; r < rows; r++) {
          ctx.fillStyle = 'rgba(245, 240, 230, 0.48)';
          ctx.fillRect(0, startY + r * rowH - 5, w, 3);
          ctx.fillStyle = 'rgba(25, 20, 16, 0.16)';
          ctx.fillRect(0, startY + r * rowH - 2, w, 3);
          for (let c = 0; c < cols; c++) {
            const wx = c * cw + 13;
            const wy = startY + r * rowH + 4;
            const ww = cw - 26;
            const wh = rowH - 16;
            // Escorrência subtil de desgaste/chuva sob peitoril
            const streak = ctx.createLinearGradient(0, wy + wh, 0, wy + wh + 14);
            streak.addColorStop(0, 'rgba(38, 32, 26, 0.22)');
            streak.addColorStop(1, 'rgba(38, 32, 26, 0.0)');
            ctx.fillStyle = streak;
            ctx.fillRect(wx - 2, wy + wh + 2, ww + 4, 14);

            ctx.fillStyle = '#e6e1d6';
            ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
            ctx.fillStyle = shutterHex;
            ctx.fillRect(wx - 7, wy, 6, wh);
            ctx.fillRect(wx + ww + 1, wy, 6, wh);
            const lit = (r * 7 + c * 5) % 3 === 0;
            ctx.fillStyle = lit ? '#3a4a5c' : '#233040';
            ctx.fillRect(wx, wy, ww, wh);
            ctx.fillStyle = 'rgba(220,235,255,0.14)';
            ctx.fillRect(wx + 2, wy + 2, ww * 0.42, wh - 4);
            ctx.fillStyle = '#1b1d22';
            ctx.fillRect(wx - 3, wy + wh - 12, ww + 6, 2.5);
          }
        }

        // Gradiente subtil de pó urbano junto ao rodapé térreo
        const baseDust = ctx.createLinearGradient(0, h - 24, 0, h);
        baseDust.addColorStop(0, 'rgba(138, 124, 104, 0.0)');
        baseDust.addColorStop(1, 'rgba(116, 102, 84, 0.30)');
        ctx.fillStyle = baseDust;
        ctx.fillRect(0, h - 24, w, 24);
      }, 1, 1);

      const emissiveMap = makeCanvasTex(256, 512, (ctx, w, h) => {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        for (const sx of [18, 98, 178]) {
          ctx.fillStyle = '#ffda85';
          ctx.fillRect(sx + 6, h - 71, 48, 44);
        }
        const rows = 5;
        const cols = 4;
        const cw = w / cols;
        const startY = 20;
        const rowH = (h - 134) / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const lit = (r * 7 + c * 5) % 3 === 0;
            if (!lit) continue;
            const wx = c * cw + 13;
            const wy = startY + r * rowH + 4;
            const ww = cw - 26;
            const wh = rowH - 16;
            ctx.fillStyle = (r + c) % 2 === 0 ? '#ffd88a' : '#ffebb8';
            ctx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
          }
        }
      }, 1, 1);

      return { map, emissiveMap };
    };

    const drawCommercialHeight = (ctx, w, h, azulejo = false) => {
      ctx.fillStyle = '#9e9e9e';
      ctx.fillRect(0, 0, w, h);
      if (azulejo) {
        ctx.fillStyle = '#b4b4b4';
        for (let y = 0; y < h - 108; y += 16) {
          for (let x = 0; x < w; x += 16) {
            ctx.fillRect(x + 1, y + 1, 14, 14);
          }
        }
      } else {
        for (let i = 0; i < 1600; i++) {
          const v = 148 + ((i * 17) % 22);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect((i * 37) % w, (i * 71) % (h - 108), 3, 3);
        }
      }
      ctx.fillStyle = '#b8b8b8';
      ctx.fillRect(0, h - 108, w, 108);
      ctx.fillStyle = '#d8d8d8';
      ctx.fillRect(8, h - 104, w - 16, 22);
      for (const sx of [18, 98, 178]) {
        ctx.fillStyle = '#707070';
        ctx.fillRect(sx, h - 78, 60, 78);
        ctx.fillStyle = '#3c3c3c';
        ctx.fillRect(sx + 5, h - 72, 50, 46);
      }
      const rows = 5;
      const cols = 4;
      const cw = w / cols;
      const startY = 20;
      const rowH = (h - 134) / rows;
      for (let r = 0; r < rows; r++) {
        ctx.fillStyle = '#dcdcdc';
        ctx.fillRect(0, startY + r * rowH - 5, w, 3);
        for (let c = 0; c < cols; c++) {
          const wx = c * cw + 13;
          const wy = startY + r * rowH + 4;
          const ww = cw - 26;
          const wh = rowH - 16;
          ctx.fillStyle = '#d2d2d2';
          ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
          ctx.fillStyle = '#c4c4c4';
          ctx.fillRect(wx - 7, wy, 6, wh);
          ctx.fillRect(wx + ww + 1, wy, 6, wh);
          ctx.fillStyle = '#363636';
          ctx.fillRect(wx, wy, ww, wh);
        }
      }
    };

    const drawCommercialRough = (ctx, w, h, azulejo = false) => {
      if (azulejo) {
        // Juntas foscas (~220) + azulejo vidrado com brilho subtil (~68..86)
        ctx.fillStyle = 'rgb(220,220,220)';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h - 108; y += 16) {
          for (let x = 0; x < w; x += 16) {
            const v = 66 + (((x + y) / 16) % 3) * 8;
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.fillRect(x + 1, y + 1, 14, 14);
          }
        }
      } else {
        ctx.fillStyle = 'rgb(212,212,212)';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 60; i++) {
          const v = 194 + ((i * 19) % 42);
          ctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
          ctx.fillRect((i * 43) % w, (i * 67) % (h - 108), 24, 28);
        }
      }
      ctx.fillStyle = 'rgb(222,222,222)';
      ctx.fillRect(0, h - 108, w, 108);
      for (const sx of [18, 98, 178]) {
        ctx.fillStyle = 'rgb(34,34,34)';
        ctx.fillRect(sx + 5, h - 72, 50, 46);
      }
      const rows = 5;
      const cols = 4;
      const cw = w / cols;
      const startY = 20;
      const rowH = (h - 134) / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const wx = c * cw + 13;
          const wy = startY + r * rowH + 4;
          const ww = cw - 26;
          const wh = rowH - 16;
          ctx.fillStyle = 'rgb(34,34,34)';
          ctx.fillRect(wx, wy, ww, wh);
        }
      }
      // Base térrea mais fosca devido a pó
      ctx.fillStyle = 'rgb(242,242,242)';
      ctx.fillRect(0, h - 22, w, 22);
    };

    const commercialNormal = makeNormalMapFromHeight(256, 512, (ctx, w, h) => drawCommercialHeight(ctx, w, h, false), 1.9, 1, 1);
    const commercialRough = makeLinearTex(256, 512, (ctx, w, h) => drawCommercialRough(ctx, w, h, false), 1, 1);
    const azulejoNormal = makeNormalMapFromHeight(256, 512, (ctx, w, h) => drawCommercialHeight(ctx, w, h, true), 2.0, 1, 1);
    const azulejoRough = makeLinearTex(256, 512, (ctx, w, h) => drawCommercialRough(ctx, w, h, true), 1, 1);

    const makeResidentialFacade = (wallHex, trimHex, shutterHex) => {
      const map = makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = wallHex;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 36; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 78, 62, 0.06)' : 'rgba(255, 250, 240, 0.05)';
          ctx.fillRect((i * 41) % w, (i * 59) % h, 20 + (i % 14), 18 + (i % 16));
        }
        ctx.fillStyle = trimHex;
        ctx.fillRect(0, h - 28, w, 28);
        ctx.fillRect(0, 0, w, 10);
        ctx.fillStyle = 'rgba(22, 18, 14, 0.18)';
        ctx.fillRect(0, 10, w, 4);

        for (let r = 0; r < 2; r++) {
          const wy = 34 + r * 96;
          for (const wx of [32, 112, 188]) {
            if (r === 1 && wx === 112) {
              ctx.fillStyle = '#5c3822';
              ctx.fillRect(wx - 2, h - 86, 40, 86);
              ctx.fillStyle = '#d9b87c';
              ctx.fillRect(wx + 28, h - 44, 5, 5);
              continue;
            }
            ctx.fillStyle = 'rgba(40, 32, 24, 0.16)';
            ctx.fillRect(wx - 2, wy + 50, 40, 10);
            ctx.fillStyle = trimHex;
            ctx.fillRect(wx - 4, wy - 4, 44, 56);
            ctx.fillStyle = shutterHex;
            ctx.fillRect(wx - 9, wy, 7, 48);
            ctx.fillRect(wx + 38, wy, 7, 48);
            ctx.fillStyle = (r + wx) % 3 === 0 ? '#3b4e63' : '#26384a';
            ctx.fillRect(wx, wy, 36, 48);
            ctx.fillStyle = 'rgba(225,240,255,0.14)';
            ctx.fillRect(wx + 2, wy + 2, 15, 44);
          }
        }
        const dustGrad = ctx.createLinearGradient(0, h - 22, 0, h);
        dustGrad.addColorStop(0, 'rgba(130, 116, 96, 0.0)');
        dustGrad.addColorStop(1, 'rgba(108, 94, 76, 0.28)');
        ctx.fillStyle = dustGrad;
        ctx.fillRect(0, h - 22, w, 22);
      }, 1, 1);

      const emissiveMap = makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < 2; r++) {
          const wy = 34 + r * 96;
          for (const wx of [32, 112, 188]) {
            if (r === 1 && wx === 112) continue;
            if ((r + wx) % 3 === 0) {
              ctx.fillStyle = '#ffdf9a';
              ctx.fillRect(wx + 2, wy + 2, 32, 44);
            }
          }
        }
      }, 1, 1);

      return { map, emissiveMap };
    };

    const residentialNormal = makeNormalMapFromHeight(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#a0a0a0';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) {
        const v = 148 + ((i * 23) % 24);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect((i * 31) % w, (i * 57) % h, 2, 2);
      }
      ctx.fillStyle = '#c4c4c4';
      ctx.fillRect(0, h - 28, w, 28);
      ctx.fillRect(0, 0, w, 10);
      for (let r = 0; r < 2; r++) {
        const wy = 34 + r * 96;
        for (const wx of [32, 112, 188]) {
          if (r === 1 && wx === 112) {
            ctx.fillStyle = '#606060';
            ctx.fillRect(wx - 2, h - 86, 40, 86);
            continue;
          }
          ctx.fillStyle = '#d4d4d4';
          ctx.fillRect(wx - 4, wy - 4, 44, 56);
          ctx.fillStyle = '#c0c0c0';
          ctx.fillRect(wx - 9, wy, 7, 48);
          ctx.fillRect(wx + 38, wy, 7, 48);
          ctx.fillStyle = '#383838';
          ctx.fillRect(wx, wy, 36, 48);
        }
      }
    }, 1.8, 1, 1);

    const residentialRough = makeLinearTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(220,220,220)';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        const v = 204 + ((i * 13) % 34);
        ctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
        ctx.fillRect((i * 47) % w, (i * 73) % h, 24, 24);
      }
      for (let r = 0; r < 2; r++) {
        const wy = 34 + r * 96;
        for (const wx of [32, 112, 188]) {
          if (r === 1 && wx === 112) continue;
          ctx.fillStyle = 'rgb(38,38,38)';
          ctx.fillRect(wx, wy, 36, 48);
        }
      }
      ctx.fillStyle = 'rgb(242,242,242)';
      ctx.fillRect(0, h - 22, w, 22);
    }, 1, 1);

    const makeIndustrialFacade = (baseHex, stripeHex, brick = false) =>
      makeCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, w, h);
        if (brick) {
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          for (let y = 0; y < h; y += 12) {
            ctx.fillRect(0, y, w, 2);
          }
        } else {
          for (let x = 0; x < w; x += 8) {
            ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.12)';
            ctx.fillRect(x, 0, 4, h);
          }
        }
        // Manchas subtis de ferrugem / desgaste industrial
        for (let i = 0; i < 28; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 54, 30, 0.16)' : 'rgba(32, 34, 38, 0.14)';
          ctx.fillRect((i * 43) % w, (i * 53) % h, 14 + (i % 12), 26 + (i % 24));
        }
        ctx.fillStyle = stripeHex;
        ctx.fillRect(0, h - 108, w, 10);

        for (let x = 20; x < w - 20; x += 58) {
          ctx.fillStyle = '#1f2b38';
          ctx.fillRect(x, 28, 42, 26);
          ctx.fillStyle = 'rgba(190,225,255,0.35)';
          ctx.fillRect(x + 3, 31, 36, 20);
        }

        for (const dx of [28, 144]) {
          ctx.fillStyle = '#2d313a';
          ctx.fillRect(dx, h - 90, 84, 90);
          ctx.strokeStyle = '#15171c';
          ctx.lineWidth = 2;
          for (let ry = h - 82; ry < h; ry += 14) {
            ctx.beginPath();
            ctx.moveTo(dx, ry);
            ctx.lineTo(dx + 84, ry);
            ctx.stroke();
          }
          ctx.fillStyle = '#eab308';
          ctx.fillRect(dx - 4, h - 8, 92, 8);
        }
        const dustGrad = ctx.createLinearGradient(0, h - 24, 0, h);
        dustGrad.addColorStop(0, 'rgba(96, 84, 68, 0.0)');
        dustGrad.addColorStop(1, 'rgba(84, 72, 56, 0.34)');
        ctx.fillStyle = dustGrad;
        ctx.fillRect(0, h - 24, w, 24);
      }, 1, 1);

    const industrialNormal = makeNormalMapFromHeight(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#909090';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 8) {
        ctx.fillStyle = x % 16 === 0 ? '#d2d2d2' : '#646464';
        ctx.fillRect(x, 0, 4, h);
      }
      for (let x = 20; x < w - 20; x += 58) {
        ctx.fillStyle = '#3c3c3c';
        ctx.fillRect(x, 28, 42, 26);
      }
      for (const dx of [28, 144]) {
        ctx.fillStyle = '#585858';
        ctx.fillRect(dx, h - 90, 84, 90);
        ctx.fillStyle = '#989898';
        for (let ry = h - 84; ry < h; ry += 14) ctx.fillRect(dx + 2, ry, 80, 7);
      }
    }, 2.0, 1, 1);

    const industrialRough = makeLinearTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(168,168,168)';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 48; i++) {
        const v = i % 2 === 0 ? 116 + (i % 24) : 204 + (i % 34);
        ctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
        ctx.fillRect((i * 39) % w, (i * 61) % h, 24, 30);
      }
      for (let x = 20; x < w - 20; x += 58) {
        ctx.fillStyle = 'rgb(44,44,44)';
        ctx.fillRect(x + 3, 31, 36, 20);
      }
      ctx.fillStyle = 'rgb(236,236,236)';
      ctx.fillRect(0, h - 22, w, 22);
    }, 1, 1);

    const helipad = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#2f333d';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(85,88,96,0.16)' : 'rgba(20,22,26,0.16)';
        ctx.fillRect((i * 43) % w, (i * 67) % h, 24, 24);
      }
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, w - 24, h - 24);

      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 88, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      ctx.fillRect(w / 2 - 42, h / 2 - 52, 18, 104);
      ctx.fillRect(w / 2 + 24, h / 2 - 52, 18, 104);
      ctx.fillRect(w / 2 - 42, h / 2 - 10, 84, 20);
    }, 1, 1);

    const roofTile = makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#a8442a';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = y % 32 === 0 ? '#913620' : '#bc5135';
        ctx.fillRect(0, y, w, 12);
        for (let x = 0; x < w; x += 16) {
          ctx.fillStyle = 'rgba(0,0,0,0.16)';
          ctx.fillRect(x, y, 2, 16);
          if (((x + y) % 48) === 0) {
            ctx.fillStyle = 'rgba(84, 72, 52, 0.22)';
            ctx.fillRect(x + 2, y + 2, 12, 10);
          }
        }
      }
    }, 3, 3);
    const roofNormal = makeNormalMapFromHeight(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#505050';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = '#d4d4d4';
        ctx.fillRect(0, y + 2, w, 10);
        for (let x = 0; x < w; x += 16) {
          ctx.fillStyle = '#262626';
          ctx.fillRect(x, y, 3, 16);
        }
      }
    }, 2.2, 3, 3);
    const roofRough = makeLinearTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(214,214,214)';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 36; i++) {
        const v = i % 2 === 0 ? 182 : 244;
        ctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
        ctx.fillRect((i * 29) % w, (i * 47) % h, 18, 14);
      }
    }, 3, 3);

    const flatRoof = makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#575b64';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = i % 3 === 0 ? '#696662' : i % 2 === 0 ? '#646873' : '#494d56';
        ctx.fillRect((i * 29) % w, (i * 53) % h, 3, 3);
      }
      ctx.strokeStyle = 'rgba(30, 32, 38, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(0, 0, w, h);
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
    }, 2, 2);

    const flatRoofNormal = makeNormalMapFromHeight(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#848484';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const v = 96 + ((i * 23) % 72);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect((i * 29) % w, (i * 53) % h, 2, 2);
      }
      ctx.fillStyle = '#484848';
      ctx.fillRect(0, h / 2 - 1, w, 2);
      ctx.fillRect(w / 2 - 1, 0, 2, h);
    }, 1.5, 2, 2);

    const flatRoofRough = makeLinearTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(212,212,212)';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 32; i++) {
        const v = i % 3 === 0 ? 136 : 238;
        ctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
        ctx.fillRect((i * 31) % w, (i * 43) % h, 22, 18);
      }
    }, 2, 2);

    const concreteDetailNormal = makeNormalMapFromHeight(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) {
        const v = 98 + ((i * 31) % 68);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect((i * 19) % w, (i * 47) % h, 2, 2);
      }
    }, 1.25, 3, 3);

    const concreteDetailRough = makeLinearTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(206,206,206)';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 42; i++) {
        const v = i % 2 === 0 ? 156 : 242;
        ctx.fillStyle = `rgba(${v},${v},${v},0.38)`;
        ctx.fillRect((i * 23) % w, (i * 37) % h, 18 + (i % 14), 16 + (i % 12));
      }
    }, 3, 3);

    const stoneWall = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#b7aa94';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#7e7360';
      ctx.lineWidth = 2;
      for (let y = 0; y < h; y += 24) {
        const off = (y / 24) % 2 === 0 ? 0 : 20;
        for (let x = -20; x < w; x += 40) {
          ctx.fillStyle = (x + y) % 3 === 0 ? '#c2b6a1' : '#a89a84';
          ctx.fillRect(x + off, y, 38, 22);
          ctx.strokeRect(x + off, y, 38, 22);
        }
      }
      for (let i = 0; i < 45; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(62, 54, 42, 0.12)' : 'rgba(210, 198, 176, 0.10)';
        ctx.fillRect((i * 47) % w, (i * 61) % h, 26, 20);
      }
    }, 4, 2);
    const stoneNormal = makeNormalMapFromHeight(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#242424';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 24) {
        const off = (y / 24) % 2 === 0 ? 0 : 20;
        for (let x = -20; x < w; x += 40) {
          const v = (x + y) % 3 === 0 ? 225 : 190;
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x + off + 2, y + 2, 34, 18);
        }
      }
    }, 2.4, 4, 2);
    const stoneRough = makeLinearTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(246,246,246)';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 24) {
        const off = (y / 24) % 2 === 0 ? 0 : 20;
        for (let x = -20; x < w; x += 40) {
          const v = 186 + (((x * 7 + y * 11) % 5) * 10);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x + off + 2, y + 2, 34, 18);
        }
      }
    }, 4, 2);

    const grass = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#36612a';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1500; i++) {
        ctx.fillStyle = i % 5 === 0 ? '#5b6c36' : i % 2 === 0 ? '#457535' : '#2b4f21';
        ctx.fillRect((i * 37) % w, (i * 83) % h, 3, 3);
      }
    }, 1, 1);
    const grassNormal = makeNormalMapFromHeight(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#7c7c7c';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2400; i++) {
        const v = i % 2 === 0 ? 174 : 84;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect((i * 41) % w, (i * 97) % h, 2, 3);
      }
    }, 1.8, 1, 1);
    const grassRough = makeLinearTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(228,228,228)';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 48; i++) {
        const v = i % 2 === 0 ? 196 : 246;
        ctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
        ctx.fillRect((i * 37) % w, (i * 61) % h, 28, 28);
      }
    }, 1, 1);

    const sand = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#dec58b';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 12) {
        ctx.fillStyle = 'rgba(182, 146, 86, 0.22)';
        ctx.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const wy = y + Math.sin((x / w) * Math.PI * 4 + y * 0.1) * 3.2;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(196, 162, 102, 0.30)';
        ctx.stroke();
      }
      for (let i = 0; i < 2200; i++) {
        ctx.fillStyle = i % 3 === 0 ? '#ebd6a2' : i % 3 === 1 ? '#c7aa70' : '#f3e5be';
        ctx.fillRect((i * 53) % w, (i * 97) % h, 2, 2);
      }
    }, 10, 26);
    const sandNormal = makeNormalMapFromHeight(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 12) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const wy = y + Math.sin((x / w) * Math.PI * 4 + y * 0.1) * 3.2;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(214,214,214,0.48)';
        ctx.stroke();
      }
      for (let i = 0; i < 1600; i++) {
        const v = i % 2 === 0 ? 158 : 98;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect((i * 37) % w, (i * 73) % h, 2, 2);
      }
    }, 1.7, 10, 26);
    const sandRough = makeLinearTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(226,226,226)';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 54; i++) {
        const v = i % 3 === 0 ? 168 : 244;
        ctx.fillStyle = `rgba(${v},${v},${v},0.36)`;
        ctx.fillRect((i * 41) % w, (i * 59) % h, 30, 22);
      }
    }, 10, 26);

    const cliffRock = makeCanvasTex(256, 256, (ctx, w, h) => {
      const strata = ['#9c825e', '#b69b74', '#856e4f', '#a68c67', '#736149', '#b2956d'];
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = strata[(y / 16) % strata.length];
        ctx.fillRect(0, y, w, 18);
      }
      for (let i = 0; i < 1400; i++) {
        ctx.fillStyle = i % 5 === 0 ? 'rgba(66,92,52,0.52)' : i % 2 === 0 ? 'rgba(235,214,175,0.18)' : 'rgba(48,38,26,0.22)';
        ctx.fillRect((i * 43) % w, (i * 79) % h, 4 + (i % 6), 3 + (i % 4));
      }
      // Vegetação costeira no topo da arriba
      const topGrad = ctx.createLinearGradient(0, 0, 0, 56);
      topGrad.addColorStop(0, 'rgba(58, 92, 42, 0.85)');
      topGrad.addColorStop(1, 'rgba(58, 92, 42, 0.0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, w, 56);
    }, 14, 1);
    const cliffNormal = makeNormalMapFromHeight(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        const v = 95 + ((y * 7) % 115);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, w, 14);
        ctx.fillStyle = '#383838';
        ctx.fillRect(0, y + 14, w, 2);
      }
      for (let i = 0; i < 900; i++) {
        const v = i % 2 === 0 ? 205 : 55;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect((i * 59) % w, (i * 83) % h, 4, 8);
      }
    }, 2.8, 14, 1);
    const cliffRough = makeLinearTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(228,228,228)';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        const v = 190 + ((y * 5) % 52);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, w, 15);
      }
    }, 14, 1);

    const woodDeck = makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#9c7c57';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = y % 32 === 0 ? '#a88760' : '#8f704d';
        ctx.fillRect(0, y + 1, w, 14);
        ctx.fillStyle = '#4f3a24';
        ctx.fillRect(0, y, w, 1.5);
      }
      // Pó de areia subtil nas bermas do passadiço e desgaste central de peões
      const edgeL = ctx.createLinearGradient(0, 0, 26, 0);
      edgeL.addColorStop(0, 'rgba(216, 194, 146, 0.34)');
      edgeL.addColorStop(1, 'rgba(216, 194, 146, 0.0)');
      ctx.fillStyle = edgeL;
      ctx.fillRect(0, 0, 26, h);
      const edgeR = ctx.createLinearGradient(w - 26, 0, w, 0);
      edgeR.addColorStop(0, 'rgba(216, 194, 146, 0.0)');
      edgeR.addColorStop(1, 'rgba(216, 194, 146, 0.34)');
      ctx.fillStyle = edgeR;
      ctx.fillRect(w - 26, 0, 26, h);
    }, 1, 28);
    const woodNormal = makeNormalMapFromHeight(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#c8c8c8';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = '#242424';
        ctx.fillRect(0, y, w, 2);
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#dcdcdc' : '#b2b2b2';
          ctx.fillRect(0, y + 3 + i * 2, w, 1);
        }
      }
    }, 2.0, 1, 28);
    const woodRough = makeLinearTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(232,232,232)';
      ctx.fillRect(0, 0, w, h);
      // Corredor central ligeiramente polido pelos passos (~165) vs bordas arenosas (~244)
      ctx.fillStyle = 'rgb(168,168,168)';
      ctx.fillRect(w * 0.24, 0, w * 0.52, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = 'rgb(248,248,248)';
        ctx.fillRect(0, y, w, 2);
      }
    }, 1, 28);

    const cloudPuff = makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const blobs = [
        [64, 66, 46, 0.72],
        [44, 70, 34, 0.62],
        [86, 68, 34, 0.62],
        [58, 52, 34, 0.58],
        [74, 54, 30, 0.52]
      ];
      for (const [bx, by, r, a] of blobs) {
        const g = ctx.createRadialGradient(bx, by, r * 0.12, bx, by, r);
        g.addColorStop(0, `rgba(255,255,255,${a})`);
        g.addColorStop(0.55, `rgba(255,255,255,${a * 0.48})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 1, 1, true);

    const sunGlow = makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,250,230,0.95)');
      g.addColorStop(0.24, 'rgba(255,214,140,0.55)');
      g.addColorStop(0.58, 'rgba(255,168,90,0.16)');
      g.addColorStop(1, 'rgba(255,140,70,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }, 1, 1, true);

    const rampStripes = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#33363f';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f5b942';
      for (let y = 0; y < h; y += 48) {
        ctx.fillRect(0, y, 24, 24);
        ctx.fillRect(w - 24, y, 24, 24);
        ctx.beginPath();
        ctx.moveTo(w / 2, y + 4);
        ctx.lineTo(w / 2 + 28, y + 32);
        ctx.lineTo(w / 2 - 28, y + 32);
        ctx.closePath();
        ctx.fill();
      }
    }, 1, 2);

    const signTex = (bg, fg, text, sub = '') =>
      makeCanvasTex(512, 160, (ctx, w, h) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, w - 10, h - 10);
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.font = 'bold 50px Impact, Arial Black, sans-serif';
        ctx.fillText(text, w / 2, sub ? 76 : 98);
        if (sub) {
          ctx.font = 'bold 26px Arial, sans-serif';
          ctx.fillStyle = '#ffffff';
          ctx.fillText(sub, w / 2, 126);
        }
      });

    const commercialPairs = [
      makeCommercialFacade('#e6b94c', '#2c5e3b', '#7a1f1f', 'CAFÉ & PASTELARIA • LISBOA', false),
      makeCommercialFacade('#d88068', '#3c4c5c', '#1c4466', 'GALERIA MODA & DESIGN', false),
      makeCommercialFacade('#6e9ec2', '#f0eee8', '#1f5c3e', 'FARMÁCIA CENTRAL • 24H', true),
      makeCommercialFacade('#dfd5c3', '#2e5940', '#5c3b1e', 'LIVRARIA & TABACARIA', false),
      makeCommercialFacade('#c96f5b', '#4d3629', '#232834', 'BISTRO & RESTAURANTE', false),
      makeCommercialFacade('#88b099', '#3b4a42', '#702446', 'BOUTIQUE CHIADO', true),
      makeCommercialFacade('#c9b38c', '#3d2c2c', '#183b59', 'BANCO ATLÂNTICO • SEGUROS', false),
      makeCommercialFacade('#8f99a8', '#22262e', '#9c4a1a', 'TECH & ELETRÓNICA', false)
    ];

    const skyscraperPairs = [
      makeSkyscraperFacade('#19334d', '#ffe7a3', '#8ca0b5', '#223040'),
      makeSkyscraperFacade('#1c222b', '#ffd782', '#566170', '#141820'),
      makeSkyscraperFacade('#2c3b38', '#e8f7d4', '#9eb5ae', '#232e2c'),
      makeSkyscraperFacade('#3d352b', '#ffdf9a', '#c4ae88', '#2b251e'),
      makeSkyscraperFacade('#273c4f', '#d8f0ff', '#dde3ea', '#6c7682')
    ];

    const residentialPairs = [
      makeResidentialFacade('#f2ede2', '#d6ccb8', '#2f6342'),
      makeResidentialFacade('#ead2a8', '#cbb082', '#6e352c'),
      makeResidentialFacade('#e3bfc0', '#c9a3a4', '#384654'),
      makeResidentialFacade('#dedbd4', '#6e5038', '#2b2f36')
    ];

    const industrialFacades = [
      makeIndustrialFacade('#5d6b7a', '#eab308', false),
      makeIndustrialFacade('#8c4a3c', '#d97706', true),
      makeIndustrialFacade('#757a80', '#dc2626', false),
      makeIndustrialFacade('#586657', '#f59e0b', false)
    ];

    return {
      contactShadow,
      calcada,
      calcadaNormal,
      calcadaRough,
      sidewalkCalcada,
      sidewalkCalcadaNormal,
      sidewalkCalcadaRough,
      rossioWave,
      rossioWaveNormal,
      asphalt,
      asphaltNormal,
      asphaltRough,
      avenueRoad: asphalt,
      road: asphalt,
      alley,
      alleyRough,
      intersection: asphalt,
      helipad,
      roofTile,
      roofNormal,
      roofRough,
      flatRoof,
      flatRoofNormal,
      flatRoofRough,
      concreteDetailNormal,
      concreteDetailRough,
      stoneWall,
      stoneNormal,
      stoneRough,
      grass,
      grassNormal,
      grassRough,
      sand,
      sandNormal,
      sandRough,
      cliffRock,
      cliffNormal,
      cliffRough,
      woodDeck,
      woodNormal,
      woodRough,
      skyscraperNormal,
      skyscraperRough,
      commercialNormal,
      commercialRough,
      azulejoNormal,
      azulejoRough,
      residentialNormal,
      residentialRough,
      industrialNormal,
      industrialRough,
      cloudPuff,
      sunGlow,
      rampStripes,
      signTex,
      facades: commercialPairs.map((p) => p.map),
      facadeEmissives: commercialPairs.map((p) => p.emissiveMap),
      skyscrapers: skyscraperPairs.map((p) => p.map),
      skyscraperEmissives: skyscraperPairs.map((p) => p.emissiveMap),
      residential: residentialPairs.map((p) => p.map),
      residentialEmissives: residentialPairs.map((p) => p.emissiveMap),
      industrial: industrialFacades
    };
  }

  createSharedMaterials() {
    const azulejoIndices = new Set([2, 5]);
    const mats = {
      facades: this.textures.facades.map((tex, idx) => {
        const isAzulejo = azulejoIndices.has(idx);
        return new THREE.MeshStandardMaterial({
          map: tex,
          normalMap: isAzulejo ? this.textures.azulejoNormal : this.textures.commercialNormal,
          normalScale: new THREE.Vector2(0.58, 0.58),
          roughnessMap: isAzulejo ? this.textures.azulejoRough : this.textures.commercialRough,
          emissive: new THREE.Color(0xffffff),
          emissiveMap: this.textures.facadeEmissives[idx],
          emissiveIntensity: 0.25,
          roughness: 1.0,
          metalness: isAzulejo ? 0.14 : 0.08,
          envMapIntensity: isAzulejo ? 0.72 : 0.55
        });
      }),
      skyscrapers: this.textures.skyscrapers.map(
        (tex, idx) =>
          new THREE.MeshStandardMaterial({
            map: tex,
            normalMap: this.textures.skyscraperNormal,
            normalScale: new THREE.Vector2(0.52, 0.52),
            roughnessMap: this.textures.skyscraperRough,
            emissive: new THREE.Color(0xffffff),
            emissiveMap: this.textures.skyscraperEmissives[idx],
            emissiveIntensity: 0.3,
            roughness: 1.0,
            metalness: 0.58,
            envMapIntensity: 1.35
          })
      ),
      residential: this.textures.residential.map(
        (tex, idx) =>
          new THREE.MeshStandardMaterial({
            map: tex,
            normalMap: this.textures.residentialNormal,
            normalScale: new THREE.Vector2(0.52, 0.52),
            roughnessMap: this.textures.residentialRough,
            emissive: new THREE.Color(0xffffff),
            emissiveMap: this.textures.residentialEmissives[idx],
            emissiveIntensity: 0.2,
            roughness: 1.0,
            metalness: 0.04,
            envMapIntensity: 0.42
          })
      ),
      industrial: this.textures.industrial.map(
        (tex) =>
          new THREE.MeshStandardMaterial({
            map: tex,
            normalMap: this.textures.industrialNormal,
            normalScale: new THREE.Vector2(0.62, 0.62),
            roughnessMap: this.textures.industrialRough,
            roughness: 1.0,
            metalness: 0.32,
            envMapIntensity: 0.62
          })
      ),
      roof: new THREE.MeshStandardMaterial({
        map: this.textures.roofTile,
        normalMap: this.textures.roofNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: this.textures.roofRough,
        roughness: 1.0
      }),
      flatRoof: new THREE.MeshStandardMaterial({
        map: this.textures.flatRoof,
        normalMap: this.textures.flatRoofNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: this.textures.flatRoofRough,
        roughness: 1.0,
        metalness: 0.08
      }),
      helipad: new THREE.MeshStandardMaterial({
        map: this.textures.helipad,
        normalMap: this.textures.flatRoofNormal,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughnessMap: this.textures.flatRoofRough,
        roughness: 0.85,
        metalness: 0.16
      }),
      pombalYellow: new THREE.MeshStandardMaterial({
        map: this.textures.facades[0],
        normalMap: this.textures.commercialNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: this.textures.commercialRough,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: this.textures.facadeEmissives[0],
        emissiveIntensity: 0.25,
        roughness: 1.0,
        envMapIntensity: 0.52
      }),
      stone: new THREE.MeshStandardMaterial({
        map: this.textures.stoneWall,
        normalMap: this.textures.stoneNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: this.textures.stoneRough,
        roughness: 1.0
      }),
      limestone: new THREE.MeshStandardMaterial({
        color: 0xe3ddd0,
        normalMap: this.textures.concreteDetailNormal,
        normalScale: new THREE.Vector2(0.38, 0.38),
        roughnessMap: this.textures.concreteDetailRough,
        roughness: 0.92
      }),
      podiumDark: new THREE.MeshStandardMaterial({
        color: 0x222730,
        normalMap: this.textures.concreteDetailNormal,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughnessMap: this.textures.concreteDetailRough,
        roughness: 0.55,
        metalness: 0.46,
        envMapIntensity: 0.9
      }),
      crownGlow: new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffb84d, emissiveIntensity: 0.85 }),
      iron: new THREE.MeshStandardMaterial({
        color: 0x2a2f38,
        normalMap: this.textures.concreteDetailNormal,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: this.textures.concreteDetailRough,
        metalness: 0.72,
        roughness: 0.52,
        envMapIntensity: 0.95
      }),
      bridgeRed: new THREE.MeshStandardMaterial({
        color: 0xb83025,
        normalMap: this.textures.concreteDetailNormal,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughnessMap: this.textures.concreteDetailRough,
        metalness: 0.45,
        roughness: 0.62,
        envMapIntensity: 0.8
      }),
      // Materiais rodoviários e urbanos com polygonOffset (depthBias) ativo para zero cintilação!
      asphalt: new THREE.MeshStandardMaterial({
        map: this.textures.asphalt,
        normalMap: this.textures.asphaltNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: this.textures.asphaltRough,
        roughness: 1.0,
        metalness: 0.05,
        envMapIntensity: 0.65,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      }),
      alleyAsphalt: new THREE.MeshStandardMaterial({
        map: this.textures.alley,
        normalMap: this.textures.asphaltNormal,
        normalScale: new THREE.Vector2(0.48, 0.48),
        roughnessMap: this.textures.alleyRough,
        roughness: 1.0,
        metalness: 0.05,
        envMapIntensity: 0.6,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      }),
      roadMarkingWhite: new THREE.MeshStandardMaterial({
        color: 0xe6e8ee,
        roughnessMap: this.textures.concreteDetailRough,
        roughness: 0.82,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -10,
        polygonOffsetUnits: -10
      }),
      roadMarkingYellow: new THREE.MeshStandardMaterial({
        color: 0xf0b83a,
        roughnessMap: this.textures.concreteDetailRough,
        roughness: 0.82,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -10,
        polygonOffsetUnits: -10
      }),
      sidewalkTop: new THREE.MeshStandardMaterial({
        map: this.textures.sidewalkCalcada,
        normalMap: this.textures.sidewalkCalcadaNormal,
        normalScale: new THREE.Vector2(0.62, 0.62),
        roughnessMap: this.textures.sidewalkCalcadaRough,
        roughness: 1.0,
        envMapIntensity: 0.55
      }),
      rossioTop: new THREE.MeshStandardMaterial({
        map: this.textures.rossioWave,
        normalMap: this.textures.rossioWaveNormal,
        normalScale: new THREE.Vector2(0.62, 0.62),
        roughnessMap: this.textures.sidewalkCalcadaRough,
        roughness: 1.0,
        envMapIntensity: 0.58
      }),
      curbStone: new THREE.MeshStandardMaterial({
        color: 0x8d8a82,
        normalMap: this.textures.concreteDetailNormal,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughnessMap: this.textures.concreteDetailRough,
        roughness: 0.94
      }),
      parkGrass: new THREE.MeshStandardMaterial({
        map: this.textures.grass,
        normalMap: this.textures.grassNormal,
        normalScale: new THREE.Vector2(0.52, 0.52),
        roughnessMap: this.textures.grassRough,
        roughness: 1.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      }),
      parkPath: new THREE.MeshStandardMaterial({
        color: 0xd6cfc0,
        normalMap: this.textures.concreteDetailNormal,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: this.textures.concreteDetailRough,
        roughness: 0.95,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      }),
      yardConcrete: new THREE.MeshStandardMaterial({
        color: 0x454850,
        normalMap: this.textures.flatRoofNormal,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughnessMap: this.textures.flatRoofRough,
        roughness: 1.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      }),
      plazaGranite: new THREE.MeshStandardMaterial({
        color: 0x9fa4ad,
        normalMap: this.textures.concreteDetailNormal,
        normalScale: new THREE.Vector2(0.36, 0.36),
        roughnessMap: this.textures.concreteDetailRough,
        roughness: 0.82,
        metalness: 0.1,
        envMapIntensity: 0.6,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      }),
      beachOverlay: new THREE.MeshStandardMaterial({
        map: this.textures.sand,
        normalMap: this.textures.sandNormal,
        normalScale: new THREE.Vector2(0.58, 0.58),
        roughnessMap: this.textures.sandRough,
        roughness: 1.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      }),
      beachSand: new THREE.MeshStandardMaterial({
        map: this.textures.sand,
        normalMap: this.textures.sandNormal,
        normalScale: new THREE.Vector2(0.58, 0.58),
        roughnessMap: this.textures.sandRough,
        roughness: 1.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      }),
      cliff: new THREE.MeshStandardMaterial({
        map: this.textures.cliffRock,
        normalMap: this.textures.cliffNormal,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: this.textures.cliffRough,
        roughness: 1.0
      }),
      woodBoardwalk: new THREE.MeshStandardMaterial({
        map: this.textures.woodDeck,
        normalMap: this.textures.woodNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: this.textures.woodRough,
        roughness: 1.0
      }),
      distantHills: new THREE.MeshStandardMaterial({
        color: 0x3b4d3b,
        roughness: 0.97,
        metalness: 0.0
      }),
      awnings: [
        new THREE.MeshStandardMaterial({ color: 0x9e2a2b, roughness: 0.85 }),
        new THREE.MeshStandardMaterial({ color: 0x1e5c3a, roughness: 0.85 }),
        new THREE.MeshStandardMaterial({ color: 0x1f4e79, roughness: 0.85 }),
        new THREE.MeshStandardMaterial({ color: 0xc97b1e, roughness: 0.85 }),
        new THREE.MeshStandardMaterial({ color: 0x5c2d6e, roughness: 0.85 })
      ]
    };

    const groundKeys = new Set([
      'asphalt',
      'alleyAsphalt',
      'sidewalkTop',
      'rossioTop',
      'parkGrass',
      'parkPath',
      'yardConcrete',
      'plazaGranite',
      'beachOverlay',
      'beachSand',
      'woodBoardwalk'
    ]);
    const skipKeys = new Set(['crownGlow', 'roadMarkingWhite', 'roadMarkingYellow', 'distantHills']);

    for (const [key, val] of Object.entries(mats)) {
      if (skipKeys.has(key)) continue;
      const preset = groundKeys.has(key) ? 'ground' : 'urban';
      if (Array.isArray(val)) {
        for (const m of val) this.enhancePBRMaterial(m, preset);
      } else {
        this.enhancePBRMaterial(val, preset);
      }
    }
    return mats;
  }

  createSkyTexture(theme) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);

    if (theme === 'sunset') {
      grad.addColorStop(0.0, '#162248');
      grad.addColorStop(0.28, '#4e3b68');
      grad.addColorStop(0.50, '#b95b4e');
      grad.addColorStop(0.68, '#eb8c47');
      grad.addColorStop(0.84, '#fac675');
      grad.addColorStop(1.0, '#d98845');
    } else if (theme === 'night') {
      grad.addColorStop(0.0, '#030612');
      grad.addColorStop(0.45, '#081228');
      grad.addColorStop(0.78, '#132445');
      grad.addColorStop(0.92, '#1f2b44');
      grad.addColorStop(1.0, '#12192a');
    } else {
      grad.addColorStop(0.0, '#135eb5');
      grad.addColorStop(0.38, '#459be6');
      grad.addColorStop(0.70, '#9bd4f8');
      grad.addColorStop(0.88, '#d4eeff');
      grad.addColorStop(1.0, '#eaf6ff');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    if (theme === 'night') {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 280; i++) {
        ctx.globalAlpha = 0.35 + Math.random() * 0.65;
        const sz = Math.random() < 0.18 ? 2 : 1.2;
        ctx.fillRect(Math.random() * 512, Math.random() * 145, sz, sz);
      }
      ctx.globalAlpha = 1;
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  createEnvMapTexture(theme, pmrem) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    if (theme === 'sunset') {
      grad.addColorStop(0.0, '#162552');
      grad.addColorStop(0.28, '#964f52');
      grad.addColorStop(0.46, '#ef9650');
      grad.addColorStop(0.505, '#ffd48a');
      grad.addColorStop(0.54, '#7c6550');
      grad.addColorStop(0.72, '#5a4435');
      grad.addColorStop(1.0, '#2a2422');
    } else if (theme === 'night') {
      grad.addColorStop(0.0, '#040917');
      grad.addColorStop(0.42, '#132448');
      grad.addColorStop(0.51, '#263452');
      grad.addColorStop(0.57, '#222636');
      grad.addColorStop(1.0, '#0b0f18');
    } else {
      grad.addColorStop(0.0, '#1668c4');
      grad.addColorStop(0.36, '#7ec2f4');
      grad.addColorStop(0.495, '#d6eeff');
      grad.addColorStop(0.535, '#8f8472');
      grad.addColorStop(0.74, '#6b5b49');
      grad.addColorStop(1.0, '#3a3d3c');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Lóbulo direcional de coroa solar + difusão atmosférica para GI/IBL realista
    const sunX = theme === 'day' ? 210 : 145;
    const sunY = theme === 'day' ? 54 : theme === 'sunset' ? 112 : 76;
    const sunR = theme === 'night' ? 46 : 86;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, sunR);
    if (theme === 'sunset') {
      sunGrad.addColorStop(0.0, 'rgba(255, 245, 215, 0.96)');
      sunGrad.addColorStop(0.32, 'rgba(255, 196, 112, 0.62)');
      sunGrad.addColorStop(1.0, 'rgba(255, 150, 75, 0.0)');
    } else if (theme === 'night') {
      sunGrad.addColorStop(0.0, 'rgba(185, 210, 255, 0.55)');
      sunGrad.addColorStop(0.4, 'rgba(90, 130, 210, 0.22)');
      sunGrad.addColorStop(1.0, 'rgba(40, 70, 140, 0.0)');
    } else {
      sunGrad.addColorStop(0.0, 'rgba(255, 252, 236, 0.95)');
      sunGrad.addColorStop(0.35, 'rgba(255, 244, 212, 0.45)');
      sunGrad.addColorStop(1.0, 'rgba(220, 240, 255, 0.0)');
    }
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, 512, 256);

    // Banda subtil de reflexo do Rio Tejo e brilho quente da calçada/terracota no hemisfério inferior
    const tejoBand = ctx.createLinearGradient(0, 130, 0, 156);
    tejoBand.addColorStop(0, theme === 'night' ? 'rgba(45, 76, 128, 0.22)' : 'rgba(195, 215, 230, 0.22)');
    tejoBand.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = tejoBand;
    ctx.fillRect(0, 130, 512, 26);

    const urbanBounce = ctx.createRadialGradient(340, 196, 12, 340, 196, 150);
    urbanBounce.addColorStop(0, theme === 'night' ? 'rgba(140, 96, 48, 0.22)' : 'rgba(186, 146, 102, 0.24)');
    urbanBounce.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = urbanBounce;
    ctx.fillRect(0, 128, 512, 128);

    const eqTex = new THREE.CanvasTexture(c);
    eqTex.encoding = THREE.sRGBEncoding;
    eqTex.mapping = THREE.EquirectangularReflectionMapping;
    const envRT = pmrem.fromEquirectangular(eqTex);
    eqTex.dispose();
    return envRT.texture;
  }

  buildSkyAndLighting() {
    this.scene.background = new THREE.Color(0xdf8f48);
    this.scene.fog = new THREE.FogExp2(0xdf8f48, 0.00105);

    this.skyTextures = {
      sunset: this.createSkyTexture('sunset'),
      night: this.createSkyTexture('night'),
      day: this.createSkyTexture('day')
    };

    if (this.renderer) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      this.envMaps = {
        sunset: this.createEnvMapTexture('sunset', pmrem),
        night: this.createEnvMapTexture('night', pmrem),
        day: this.createEnvMapTexture('day', pmrem)
      };
      pmrem.dispose();
    }

    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(980, 28, 18),
      new THREE.MeshBasicMaterial({ map: this.skyTextures.sunset, side: THREE.BackSide, fog: false })
    );
    this.scene.add(this.skyDome);

    this.cloudMat = new THREE.MeshBasicMaterial({
      map: this.textures.cloudPuff,
      color: 0xffe4c4,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false
    });
    const puffGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 24; i++) {
      const g = new THREE.Group();
      const puffCount = 4 + (i % 3);
      for (let j = 0; j < puffCount; j++) {
        const w = 32 + this.rng() * 34;
        const h = 24 + this.rng() * 20;
        const puff = new THREE.Mesh(puffGeo, this.cloudMat);
        puff.scale.set(w, h, 1);
        puff.rotation.x = -Math.PI / 2 + (this.rng() - 0.5) * 0.25;
        puff.rotation.z = this.rng() * Math.PI * 2;
        puff.position.set((j - puffCount * 0.5) * 18, (this.rng() - 0.5) * 5.5, (this.rng() - 0.5) * 14);
        g.add(puff);
      }
      g.position.set((this.rng() - 0.5) * 1050, 148 + this.rng() * 44, (this.rng() - 0.5) * 950);
      this.scene.add(g);
      this.clouds.push({ mesh: g, speed: 1.4 + this.rng() * 2.1 });
    }

    this.hemiLight = new THREE.HemisphereLight(0xffd299, 0x453428, 0.85);
    this.scene.add(this.hemiLight);

    // Luz indireta de bounce GI (sem shadow map — custo GPU residual, ilumina fachadas em sombra)
    this.bounceLight = new THREE.DirectionalLight(0xffdfb8, 0.30);
    this.bounceLight.position.set(130, 58, -110);
    this.bounceLight.castShadow = false;
    this.scene.add(this.bounceLight);

    this.sunLight = new THREE.DirectionalLight(0xffbe75, 1.45);
    this.sunLight.position.set(-140, 145, 120);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.022;
    this.sunLight.shadow.radius = 2.0;
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 520;
    const d = 140;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffd27d, fog: false })
    );
    this.scene.add(this.sunMesh);

    this.sunHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.textures.sunGlow,
        color: 0xffc670,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
      })
    );
    this.sunHalo.scale.set(145, 145, 1);
    this.scene.add(this.sunHalo);
  }

  cycleTimePreset() {
    this.presetIdx = (this.presetIdx + 1) % this.timePresets.length;
    const preset = this.timePresets[this.presetIdx];
    this.gameHour = preset.hour;
    this.applyLightingForHour(this.gameHour);
    return preset.label;
  }

  applyLightingForHour(hour) {
    const h = ((hour % 24) + 24) % 24;
    let theme, fogColor, sunColor, sunInt, hemiSky, hemiGround, hemiInt, cloudHex, fogDensity;
    let tejoDeep, tejoShallow, oceanDeep, oceanShallow, skyWaterHex;

    if (h >= 16.5 && h < 20.0) {
      theme = 'sunset';
      fogColor = new THREE.Color(0xd98745);
      sunColor = new THREE.Color(0xffbd70);
      sunInt = 1.48;
      hemiSky = new THREE.Color(0xffd6a0);
      hemiGround = new THREE.Color(0x4a382c);
      hemiInt = 0.84;
      this.nightFactor = 0.35;
      cloudHex = 0xffd8ad;
      fogDensity = 0.00108;
      tejoDeep = 0x123e5c;
      tejoShallow = 0x266c85;
      oceanDeep = 0x0c3457;
      oceanShallow = 0x207496;
      skyWaterHex = 0xf5a964;
    } else if (h >= 20.0 || h < 5.5) {
      theme = 'night';
      fogColor = new THREE.Color(0x0c1428);
      sunColor = new THREE.Color(0x88b0e8);
      sunInt = 0.58;
      hemiSky = new THREE.Color(0x2a3b66);
      hemiGround = new THREE.Color(0x141824);
      hemiInt = 0.58;
      this.nightFactor = 1.0;
      cloudHex = 0x263452;
      fogDensity = 0.00118;
      tejoDeep = 0x061529;
      tejoShallow = 0x0e2a45;
      oceanDeep = 0x041022;
      oceanShallow = 0x0b2640;
      skyWaterHex = 0x1b3058;
    } else {
      theme = 'day';
      fogColor = new THREE.Color(0x95cff5);
      sunColor = new THREE.Color(0xfff7e3);
      sunInt = 1.55;
      hemiSky = new THREE.Color(0xe0f2ff);
      hemiGround = new THREE.Color(0x5c584e);
      hemiInt = 0.9;
      this.nightFactor = 0.0;
      cloudHex = 0xffffff;
      fogDensity = 0.00088;
      tejoDeep = 0x12547a;
      tejoShallow = 0x2482a3;
      oceanDeep = 0x0b4370;
      oceanShallow = 0x1e8bb5;
      skyWaterHex = 0x9fd4fa;
    }

    if (this.lastSkyTheme !== theme) {
      this.lastSkyTheme = theme;
      this.skyDome.material.map = this.skyTextures[theme];
      this.skyDome.material.needsUpdate = true;
      this.cloudMat.color.setHex(cloudHex);
      if (this.envMaps && this.envMaps[theme]) {
        this.scene.environment = this.envMaps[theme];
      }
      if (this.renderer) {
        this.renderer.toneMappingExposure = theme === 'night' ? 1.04 : theme === 'sunset' ? 1.14 : 1.08;
      }
    }

    this.scene.background.copy(fogColor);
    this.scene.fog.color.copy(fogColor);
    this.scene.fog.density = fogDensity;
    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = sunInt;
    this.hemiLight.color.copy(hemiSky);
    this.hemiLight.groundColor.copy(hemiGround);
    this.hemiLight.intensity = hemiInt;

    if (this.bounceLight) {
      if (theme === 'sunset') {
        this.bounceLight.color.setHex(0xe89b62);
        this.bounceLight.intensity = 0.34;
      } else if (theme === 'night') {
        this.bounceLight.color.setHex(0x4b6aa0);
        this.bounceLight.intensity = 0.18;
      } else {
        this.bounceLight.color.setHex(0xd9e8f5);
        this.bounceLight.intensity = 0.30;
      }
    }
    if (this.pbrUniforms) {
      if (theme === 'sunset') {
        this.pbrUniforms.uGIBounceColor.value.setHex(0xe59c63);
        this.pbrUniforms.uGIBounceIntensity.value = 0.25;
        this.pbrUniforms.uAOStrength.value = 0.48;
      } else if (theme === 'night') {
        this.pbrUniforms.uGIBounceColor.value.setHex(0x3a4d78);
        this.pbrUniforms.uGIBounceIntensity.value = 0.14;
        this.pbrUniforms.uAOStrength.value = 0.38;
      } else {
        this.pbrUniforms.uGIBounceColor.value.setHex(0xd9c8a9);
        this.pbrUniforms.uGIBounceIntensity.value = 0.22;
        this.pbrUniforms.uAOStrength.value = 0.46;
      }
    }
    if (this.contactShadowMat) {
      this.contactShadowMat.opacity = theme === 'night' ? 0.26 : theme === 'sunset' ? 0.44 : 0.40;
    }

    const winGlow = this.nightFactor < 0.1 ? 0.03 : this.nightFactor < 0.5 ? 0.42 : 1.15;
    for (const m of this.materials.facades) m.emissiveIntensity = winGlow;
    for (const m of this.materials.skyscrapers) m.emissiveIntensity = winGlow * 1.1;
    for (const m of this.materials.residential) m.emissiveIntensity = winGlow * 0.9;
    if (this.materials.pombalYellow) this.materials.pombalYellow.emissiveIntensity = winGlow;
    if (this.materials.crownGlow) {
      this.materials.crownGlow.emissiveIntensity = this.nightFactor > 0.2 ? 1.5 : 0.25;
    }

    const angle = ((h - 6) / 24) * Math.PI * 2;
    this.sunMesh.position.set(Math.cos(angle) * 520, Math.max(45, Math.abs(Math.sin(angle)) * 270 + 50), 420);
    this.sunMesh.material.color.setHex(this.nightFactor > 0.7 ? 0xdde8ff : 0xffcc66);
    if (this.sunHalo) {
      this.sunHalo.position.copy(this.sunMesh.position);
      this.sunHalo.material.color.setHex(this.nightFactor > 0.7 ? 0x99bbff : theme === 'sunset' ? 0xffb357 : 0xfff0c8);
      this.sunHalo.material.opacity = this.nightFactor > 0.7 ? 0.42 : theme === 'sunset' ? 0.92 : 0.72;
    }

    if (this.waterMaterials && this.waterMaterials.length > 0) {
      const sunDir = this.sunMesh.position.clone().normalize();
      for (const wm of this.waterMaterials) {
        const isOcean = wm.uniforms.uIsOcean.value > 0.5;
        wm.uniforms.uSunDir.value.copy(sunDir);
        wm.uniforms.uSunColor.value.copy(sunColor);
        wm.uniforms.uSkyColor.value.setHex(skyWaterHex);
        wm.uniforms.uDeepColor.value.setHex(isOcean ? oceanDeep : tejoDeep);
        wm.uniforms.uShallowColor.value.setHex(isOcean ? oceanShallow : tejoShallow);
        wm.uniforms.uFogColor.value.copy(fogColor);
        wm.uniforms.uFogDensity.value = fogDensity;
      }
    }

    for (const lamp of this.streetLights) {
      lamp.bulbMat.emissiveIntensity = this.nightFactor > 0.2 ? 2.0 : 0.2;
      if (lamp.cone) lamp.cone.visible = this.nightFactor > 0.25;
      if (lamp.pointLight) lamp.pointLight.intensity = this.nightFactor > 0.45 ? 1.0 : 0.0;
    }
  }

  // ==========================================================================
  // SISTEMA DE COLISÃO AABB + OBB
  // ==========================================================================
  addBoxCollider(minX, maxX, minZ, maxZ, height = 18, label = '', baseY = 0) {
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const hw = (maxX - minX) * 0.5;
    const hd = (maxZ - minZ) * 0.5;
    this.colliders.push({
      cx,
      cz,
      hw,
      hd,
      yaw: 0,
      cos: 1,
      sin: 0,
      isOBB: false,
      minX,
      maxX,
      minZ,
      maxZ,
      baseY,
      height,
      label
    });
  }

  addOBBCollider(cx, cz, w, d, yaw = 0, height = 18, label = '', baseY = 0, walkableRoof = false) {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const isOBB = Math.abs(yaw) > 0.002;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const extX = Math.abs(cos) * hw + Math.abs(sin) * hd;
    const extZ = Math.abs(sin) * hw + Math.abs(cos) * hd;
    const col = {
      cx,
      cz,
      hw,
      hd,
      yaw,
      cos,
      sin,
      isOBB,
      minX: cx - extX,
      maxX: cx + extX,
      minZ: cz - extZ,
      maxZ: cz + extZ,
      baseY,
      height,
      label
    };
    this.colliders.push(col);
    if (walkableRoof) {
      this.rooftopPads.push(col);
    }
  }

  // ==========================================================================
  // GEOMETRIA DE ESTRADAS, TILES DE CRUZAMENTO, MARCAÇÕES E PASSEIOS 3D
  // (Zero sobreposição de malhas, hierarquia Y estrita, UVs planares globais)
  // ==========================================================================
  createWorldUVPolygonMesh(polyPts, material, y, uvScale = this.asphaltUVScale, roadMeta = null) {
    if (!polyPts || polyPts.length < 3) return null;
    const clean = [];
    for (let i = 0; i < polyPts.length; i++) {
      const p = polyPts[i];
      const prev = clean[clean.length - 1];
      if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 1e-3) {
        clean.push({ x: p.x, z: p.z });
      }
    }
    if (clean.length > 2 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].z - clean[clean.length - 1].z) <= 1e-3) {
      clean.pop();
    }
    if (clean.length < 3) return null;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of clean) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    const contour = clean.map((p) => new THREE.Vector2(p.x, p.z));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    if (!faces.length) return null;

    const n = clean.length;
    const positions = new Float32Array(n * 3);
    const normals = new Float32Array(n * 3);
    const uvs = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      positions[i * 3] = clean[i].x - cx;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = clean[i].z - cz;
      normals[i * 3 + 1] = 1;
      uvs[i * 2] = clean[i].x / uvScale;
      uvs[i * 2 + 1] = clean[i].z / uvScale;
    }

    const indices = [];
    const triangles2D = [];
    for (const [a, b, c] of faces) {
      const pa = clean[a];
      const pb = clean[b];
      const pc = clean[c];
      const crossY = (pb.z - pa.z) * (pc.x - pa.x) - (pb.x - pa.x) * (pc.z - pa.z);
      if (Math.abs(crossY) < 1e-6) continue;
      if (crossY > 0) {
        indices.push(a, b, c);
        triangles2D.push([pa, pb, pc]);
      } else {
        indices.push(a, c, b);
        triangles2D.push([pa, pc, pb]);
      }
    }
    if (!indices.length) return null;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(cx, y, cz);
    mesh.receiveShadow = true;
    if (roadMeta) {
      mesh.userData = roadMeta;
      this.roadMeshes.push({
        ...roadMeta,
        minX,
        maxX,
        minZ,
        maxZ,
        y,
        poly: clean,
        triangles: triangles2D,
        mesh
      });
    }
    this.scene.add(mesh);
    return mesh;
  }

  createWorldUVRingGeometry(cx, cz, innerR, outerR, segments = 48, uvScale = this.asphaltUVScale) {
    const vertCount = segments * 2;
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    for (let i = 0; i < segments; i++) {
      const ang = (i / segments) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);

      const ix = cos * innerR;
      const iz = sin * innerR;
      const ox = cos * outerR;
      const oz = sin * outerR;

      const vi = i * 2;
      const vo = i * 2 + 1;

      positions[vi * 3] = ix;
      positions[vi * 3 + 1] = 0;
      positions[vi * 3 + 2] = iz;
      normals[vi * 3 + 1] = 1;
      uvs[vi * 2] = (cx + ix) / uvScale;
      uvs[vi * 2 + 1] = (cz + iz) / uvScale;

      positions[vo * 3] = ox;
      positions[vo * 3 + 1] = 0;
      positions[vo * 3 + 2] = oz;
      normals[vo * 3 + 1] = 1;
      uvs[vo * 2] = (cx + ox) / uvScale;
      uvs[vo * 2 + 1] = (cz + oz) / uvScale;

      const ni = ((i + 1) % segments) * 2;
      const no = ni + 1;
      indices.push(vi, ni, no, vi, no, vo);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  // Extrusão 3D de passeio poligonal com lancil vertical (baseY .. baseY + 0.15) e topo UV planar!
  createExtrudedSidewalkPoly(poly, baseY = 0, topMat = null, uvScale = 4.5) {
    if (!poly || poly.length < 3) return null;
    const clean = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const prev = clean[clean.length - 1];
      if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 0.12) {
        clean.push({ x: p.x, z: p.z });
      }
    }
    if (clean.length > 2 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].z - clean[clean.length - 1].z) <= 0.12) {
      clean.pop();
    }
    if (clean.length < 3) return null;
    if (polySignedArea(clean) < 0) clean.reverse();

    const h = this.roadHeights.sidewalk;
    const topY = baseY + h;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of clean) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    // Topo em calçada portuguesa (UV planar)
    this.createWorldUVPolygonMesh(clean, topMat || this.materials.sidewalkTop, topY, uvScale);

    // Lancil perimetral vertical em pedra calcária (baseY .. topY)
    const wallPos = [];
    const wallNorm = [];
    const wallIdx = [];
    for (let i = 0; i < clean.length; i++) {
      const a = clean[i];
      const b = clean[(i + 1) % clean.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      // Para polígono com área assinada > 0 em (X, Z), o exterior fica para (dz/len, -dx/len)
      const nx = dz / len;
      const nz = -dx / len;
      const baseIdx = i * 4;
      wallPos.push(
        a.x, baseY, a.z,
        b.x, baseY, b.z,
        b.x, topY, b.z,
        a.x, topY, a.z
      );
      for (let k = 0; k < 4; k++) wallNorm.push(nx, 0, nz);
      wallIdx.push(baseIdx, baseIdx + 2, baseIdx + 1, baseIdx, baseIdx + 3, baseIdx + 2);
    }
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
    wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wallNorm, 3));
    wallGeo.setIndex(wallIdx);
    const wallMesh = new THREE.Mesh(wallGeo, this.materials.curbStone);
    wallMesh.receiveShadow = true;
    this.scene.add(wallMesh);

    this.sidewalkPolys.push({ poly: clean, minX, maxX, minZ, maxZ, baseY, topY });
    return topY;
  }

  getStaticSurfaceHeight(x, z, fallbackBaseY = null) {
    const baseY = fallbackBaseY !== null ? fallbackBaseY : (z >= 580 ? 10 : 0);
    for (const sp of this.sidewalkPolys) {
      if (Math.abs(sp.baseY - baseY) > 3) continue;
      if (x < sp.minX || x > sp.maxX || z < sp.minZ || z > sp.maxZ) continue;
      if (pointInPoly(x, z, sp.poly)) return sp.topY;
    }
    if (this.isOnRoadAsphalt(x, z, baseY, 0.05)) {
      return baseY + this.roadHeights.straightRoad;
    }
    return baseY;
  }

  addMarkingOrientedQuad(cx, cz, ux, uz, alongLen, crossWidth, y, color = 'white') {
    if (alongLen <= 0.02 || crossWidth <= 0.02) return;
    const hl = alongLen * 0.5;
    const hw = crossWidth * 0.5;
    const rx = -uz;
    const rz = ux;
    const pts = [
      [cx - ux * hl - rx * hw, cz - uz * hl - rz * hw],
      [cx + ux * hl - rx * hw, cz + uz * hl - rz * hw],
      [cx + ux * hl + rx * hw, cz + uz * hl + rz * hw],
      [cx - ux * hl + rx * hw, cz - uz * hl + rz * hw]
    ];
    const list = color === 'yellow' ? this.markingYellowQuads : this.markingWhiteQuads;
    list.push({ pts, y });
  }

  // Pós-passagem anti Z-fighting: meshes de asfalto com bbox sobreposta recebem níveis distintos de polygonOffset (coloração gulosa)
  resolveResidualRoadOverlaps() {
    const LEVELS = 6;
    const mats = [];
    for (let i = 0; i < LEVELS; i++) {
      const m = this.materials.asphalt.clone();
      m.polygonOffset = true;
      m.polygonOffsetFactor = -1 - i;
      m.polygonOffsetUnits = -1 - i;
      this.enhancePBRMaterial(m, 'ground');
      mats.push(m);
    }
    const assigned = [];
    for (const rm of this.roadMeshes) {
      if (rm.roadType === 'alley') continue;
      const used = new Set();
      for (const o of assigned) {
        if (Math.abs(o.y - rm.y) > 0.5) continue;
        if (Math.min(o.maxX, rm.maxX) - Math.max(o.minX, rm.minX) > 1e-3 &&
            Math.min(o.maxZ, rm.maxZ) - Math.max(o.minZ, rm.minZ) > 1e-3) {
          used.add(o.level);
        }
      }
      let lvl = 0;
      while (used.has(lvl) && lvl < LEVELS - 1) lvl++;
      rm.level = lvl;
      rm.mesh.material = mats[lvl];
      assigned.push(rm);
    }
  }

  finalizeRoadMarkingsMesh() {
    this.resolveResidualRoadOverlaps();
    const buildMerged = (quads, mat) => {
      if (!quads.length) return;
      const n = quads.length;
      const positions = new Float32Array(n * 12);
      const normals = new Float32Array(n * 12);
      const indices = new Uint32Array(n * 6);

      for (let i = 0; i < n; i++) {
        const { pts, y } = quads[i];
        const vBase = i * 4;
        for (let k = 0; k < 4; k++) {
          const idx3 = (vBase + k) * 3;
          positions[idx3] = pts[k][0];
          positions[idx3 + 1] = y;
          positions[idx3 + 2] = pts[k][1];
          normals[idx3 + 1] = 1;
        }
        const ax = pts[0][0];
        const az = pts[0][1];
        const bx = pts[1][0];
        const bz = pts[1][1];
        const cx = pts[2][0];
        const cz = pts[2][1];
        const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        const iBase = i * 6;
        if (crossY >= 0) {
          indices[iBase] = vBase;
          indices[iBase + 1] = vBase + 1;
          indices[iBase + 2] = vBase + 2;
          indices[iBase + 3] = vBase;
          indices[iBase + 4] = vBase + 2;
          indices[iBase + 5] = vBase + 3;
        } else {
          indices[iBase] = vBase;
          indices[iBase + 1] = vBase + 2;
          indices[iBase + 2] = vBase + 1;
          indices[iBase + 3] = vBase;
          indices[iBase + 4] = vBase + 3;
          indices[iBase + 5] = vBase + 2;
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geo.setIndex(new THREE.BufferAttribute(indices, 1));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.userData = { roadLayer: 'markings' };
      this.scene.add(mesh);
    };

    buildMerged(this.markingWhiteQuads, this.materials.roadMarkingWhite);
    buildMerged(this.markingYellowQuads, this.materials.roadMarkingYellow);
  }

  // Emita marcações rodoviárias e passadeiras em Y = baseY + 0.03 estritamente dentro de cada segmento reto!
  emitSegmentRoadMarkings(sx, sz, ex, ez, edge, cwStart, cwEnd, baseY) {
    const dx = ex - sx;
    const dz = ez - sz;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 3.5) return;

    const ux = dx / segLen;
    const uz = dz / segLen;
    const rx = -uz;
    const rz = ux;
    const hw = edge.asphaltHalfW;
    const markY = baseY + this.roadHeights.markings;

    const doStartCW = cwStart && segLen >= 10.0;
    const doEndCW = cwEnd && segLen >= 10.0;
    const stripeW = 0.54;
    const stripePitch = 1.15;
    const stripeLen = 2.3;

    const emitZebraAt = (distAlong, stopSignDir) => {
      const cx = sx + ux * distAlong;
      const cz = sz + uz * distAlong;
      const availW = (hw - 0.8) * 2;
      const count = Math.max(2, Math.floor((availW + (stripePitch - stripeW)) / stripePitch));
      const span = (count - 1) * stripePitch;
      for (let i = 0; i < count; i++) {
        const lat = -span * 0.5 + i * stripePitch;
        if (edge.median && Math.abs(lat) < 1.35) continue;
        this.addMarkingOrientedQuad(cx + rx * lat, cz + rz * lat, ux, uz, stripeLen, stripeW, markY, 'white');
      }
      // Linha de paragem antes da passadeira na faixa de aproximação
      const stopDist = distAlong + stopSignDir * (stripeLen * 0.5 + 0.65);
      const minLat = edge.median ? 1.5 : 0.25;
      const maxLat = hw - 0.6;
      if (maxLat > minLat + 0.5) {
        const midLat = -stopSignDir * ((minLat + maxLat) * 0.5);
        this.addMarkingOrientedQuad(
          sx + ux * stopDist + rx * midLat,
          sz + uz * stopDist + rz * midLat,
          ux,
          uz,
          0.38,
          maxLat - minLat,
          markY,
          'white'
        );
      }
    };

    if (doStartCW) emitZebraAt(0.45 + stripeLen * 0.5, 1);
    if (doEndCW) emitZebraAt(segLen - 0.45 - stripeLen * 0.5, -1);

    const tA = doStartCW ? 4.1 : 0.45;
    const tB = segLen - (doEndCW ? 4.1 : 0.45);
    const lineLen = tB - tA;
    if (lineLen <= 1.2) return;

    const midT = (tA + tB) * 0.5;
    const mcx = sx + ux * midT;
    const mcz = sz + uz * midT;

    // Guias contínuas exteriores junto aos lancis
    for (const side of [-1, 1]) {
      const off = side * (hw - 0.44);
      this.addMarkingOrientedQuad(mcx + rx * off, mcz + rz * off, ux, uz, lineLen, 0.16, markY, 'white');
    }

    if (edge.tier === 'avenue') {
      // Guias amarelas junto ao separador central + tracejado branco entre Faixa 1 e Faixa 2!
      const innerOff = edge.median ? 1.45 : 0.22;
      for (const side of [-1, 1]) {
        this.addMarkingOrientedQuad(
          mcx + rx * (side * innerOff),
          mcz + rz * (side * innerOff),
          ux,
          uz,
          lineLen,
          0.15,
          markY,
          'yellow'
        );
        const laneDiv = side * ((innerOff + (hw - 0.5)) * 0.5);
        for (let d = tA + 0.8; d + 2.8 <= tB - 0.4; d += 6.0) {
          const dMid = d + 1.4;
          this.addMarkingOrientedQuad(
            sx + ux * dMid + rx * laneDiv,
            sz + uz * dMid + rz * laneDiv,
            ux,
            uz,
            2.8,
            0.16,
            markY,
            'white'
          );
        }
      }
    } else {
      // Rua de 2 faixas: linha branca descontínua central
      for (let d = tA + 0.6; d + 2.6 <= tB - 0.4; d += 5.6) {
        const dMid = d + 1.3;
        this.addMarkingOrientedQuad(sx + ux * dMid, sz + uz * dMid, ux, uz, 2.6, 0.18, markY, 'white');
      }
    }
  }

  registerRoadSegmentRecord(x1, z1, x2, z2, width, tier = 'street', y = 0) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) return;
    const yaw = -Math.atan2(dz, dx);
    const sidewalkInset = tier === 'avenue' ? 2.1 : tier === 'alley' ? 0.35 : 1.65;
    const asphaltHalfW = Math.max(1.8, width * 0.5 - sidewalkInset);
    this.roads.push({
      x1,
      z1,
      x2,
      z2,
      x: (x1 + x2) * 0.5,
      z: (z1 + z2) * 0.5,
      len,
      w: width,
      d: len,
      width,
      asphaltHalfW,
      yaw,
      tier,
      isSegment: true,
      y
    });
  }

  createWaterMaterial(isOcean = false) {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      fog: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uIsOcean: { value: isOcean ? 1.0 : 0.0 },
        uSunDir: { value: new THREE.Vector3(-0.5, 0.45, 0.4).normalize() },
        uSunColor: { value: new THREE.Color(0xffbd70) },
        uSkyColor: { value: new THREE.Color(0xf5a964) },
        uDeepColor: { value: new THREE.Color(isOcean ? 0x0c3457 : 0x123e5c) },
        uShallowColor: { value: new THREE.Color(isOcean ? 0x207496 : 0x266c85) },
        uFogColor: { value: new THREE.Color(0xd98745) },
        uFogDensity: { value: 0.00105 }
      },
      vertexShader: `
        uniform float uTime;
        uniform float uIsOcean;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float amp = mix(0.10, 0.24, uIsOcean);
          float damp = 1.0;
          if (uIsOcean < 0.5) {
            float dNorth = smoothstep(221.0, 232.0, wp.z);
            float dSouth = 1.0 - smoothstep(554.0, 572.0, wp.z);
            damp = dNorth * dSouth;
          } else {
            damp = 1.0 - smoothstep(-524.0, -498.0, wp.x);
          }
          float w1 = sin(wp.x * 0.085 + uTime * 1.45) * 0.45;
          float w2 = cos(wp.z * 0.095 - uTime * 1.15) * 0.35;
          float w3 = sin((wp.x * 0.14 - wp.z * 0.11) + uTime * 2.05) * 0.20;
          wp.y += (w1 + w2 + w3) * amp * damp;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIsOcean;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec3 vWorldPos;

        void main() {
          vec2 p = vWorldPos.xz;
          float t = uTime;

          float dx = 0.0;
          float dz = 0.0;
          float s1 = cos(p.x * 0.22 + p.y * 0.09 + t * 1.9);
          dx += s1 * 0.042; dz += s1 * 0.018;
          float s2 = cos(-p.x * 0.14 + p.y * 0.27 - t * 1.5);
          dx += -s2 * 0.025; dz += s2 * 0.046;
          float s3 = cos(p.x * 0.48 - p.y * 0.36 + t * 2.6);
          dx += s3 * 0.028; dz += -s3 * 0.022;
          float s4 = cos(p.x * 0.92 + p.y * 0.84 - t * 3.1);
          dx += s4 * 0.016; dz += s4 * 0.014;
          float s5 = cos(-p.x * 1.45 + p.y * 1.15 + t * 3.8);
          dx += -s5 * 0.011; dz += s5 * 0.009;

          float chop = mix(1.0, 1.45, uIsOcean);
          vec3 N = normalize(vec3(-dx * chop, 1.0, -dz * chop));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          float ndv = max(dot(N, V), 0.0);
          float fresnel = clamp(0.06 + 0.94 * pow(1.0 - ndv, 4.0), 0.0, 1.0);

          float shallow = 0.0;
          float foam = 0.0;
          if (uIsOcean < 0.5) {
            float nearNorth = 1.0 - smoothstep(221.0, 244.0, vWorldPos.z);
            float nearSouth = smoothstep(536.0, 560.0, vWorldPos.z);
            shallow = clamp(nearNorth + nearSouth, 0.0, 1.0);
            float lapN = (1.0 - smoothstep(222.0, 226.5, vWorldPos.z)) * (0.55 + 0.45 * sin(p.x * 0.35 + t * 2.8));
            float lapS = smoothstep(549.0, 558.0, vWorldPos.z) * (0.5 + 0.5 * sin(p.x * 0.30 - t * 2.4));
            foam = clamp((lapN + lapS) * 0.55, 0.0, 0.72);
          } else {
            shallow = smoothstep(-545.0, -500.0, vWorldPos.x);
            float surfPhase = sin(vWorldPos.x * 0.42 - t * 2.5 + sin(vWorldPos.z * 0.07) * 1.6);
            float surfLines = smoothstep(0.62, 0.96, surfPhase) * smoothstep(-534.0, -505.0, vWorldPos.x);
            float shoreEdge = smoothstep(-514.0, -503.0, vWorldPos.x) * (0.65 + 0.35 * sin(vWorldPos.z * 0.25 + t * 3.0));
            foam = clamp(surfLines * 0.68 + shoreEdge * 0.88, 0.0, 0.94);
          }

          vec3 waterBody = mix(uDeepColor, uShallowColor, shallow * 0.75);
          vec3 col = mix(waterBody, uSkyColor, fresnel * 0.72);

          vec3 H = normalize(L + V);
          float ndh = max(dot(N, H), 0.0);
          float specSharp = pow(ndh, 190.0) * 1.85;
          float specBroad = pow(ndh, 24.0) * 0.26;
          col += uSunColor * (specSharp + specBroad);

          vec3 foamColor = mix(vec3(0.88, 0.93, 0.97), uSkyColor * 0.55 + vec3(0.45), 0.35);
          col = mix(col, foamColor, foam);

          vec3 fogOffset = vWorldPos - cameraPosition;
          float fogRayDist = length(fogOffset);
          float fogBaseH = -1.2;
          float fogFalloff = 0.024;
          float camH = clamp(cameraPosition.y - fogBaseH, -6.0, 260.0);
          float kDy = fogFalloff * fogOffset.y;
          float lineIntegral = (abs(kDy) > 0.001)
            ? ((1.0 - exp(-clamp(kDy, -20.0, 20.0))) / kDy)
            : (1.0 - 0.5 * kDy);
          float heightDensity = uFogDensity * 1.45 * exp(-clamp(fogFalloff * camH, -2.5, 8.0));
          float opticalDepth = max(0.0, heightDensity * fogRayDist * lineIntegral);
          float heightFog = 1.0 - exp(-opticalDepth);
          float upperAtmoFog = 1.0 - exp(-(uFogDensity * 0.46) * (uFogDensity * 0.46) * fogRayDist * fogRayDist);
          float fogFactor = clamp(max(heightFog, upperAtmoFog * 0.65), 0.0, 0.965);
          float lowMistBand = clamp(exp(-max(vWorldPos.y - fogBaseH, 0.0) * 0.038), 0.0, 1.0);
          vec3 horizonMistColor = mix(uFogColor, uFogColor * vec3(1.06, 1.03, 0.98) + vec3(0.028, 0.028, 0.034), lowMistBand * 0.36);
          col = mix(col, horizonMistColor, fogFactor);

          float alpha = mix(0.93, 0.98, clamp(foam + fresnel * 0.4, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }
      `
    });
    this.waterMaterials.push(mat);
    return mat;
  }

  createDistantRidge(cx, cz, width, depth, peakH, seedOffset = 0, baseY = -2.0) {
    const geo = new THREE.PlaneGeometry(width, depth, 28, 12);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const nx = lx / (width * 0.5);
      const nz = lz / (depth * 0.5);
      const envX = Math.max(0, 1 - nx * nx);
      const envZ = Math.max(0, 1 - nz * nz);
      const n1 = Math.sin(lx * 0.012 + seedOffset) * 0.5 + 0.5;
      const n2 = Math.cos(lz * 0.018 - lx * 0.007 + seedOffset * 1.7) * 0.5 + 0.5;
      const n3 = Math.sin((lx + lz) * 0.025 + seedOffset * 2.3) * 0.25 + 0.75;
      const h = envX * envZ * peakH * (0.45 + 0.55 * n1 * n2) * n3;
      pos.setY(i, h);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.materials.distantHills);
    mesh.position.set(cx, baseY, cz);
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    this.scene.add(mesh);
  }

  createCliffStrip(x1, z1, x2, z2, topY, botY, outX, outZ, segs = 16) {
    const pos = [];
    const uv = [];
    const idx = [];
    const totalLen = Math.hypot(x2 - x1, z2 - z1) || 1;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const bx = x1 + (x2 - x1) * t;
      const bz = z1 + (z2 - z1) * t;
      const jitterMid = Math.sin(t * Math.PI * 5.0 + x1 * 0.1) * 2.2;
      const jitterBot = Math.cos(t * Math.PI * 7.0 + z1 * 0.1) * 3.0;
      const u = (t * totalLen) / 28.0;
      // Top rim
      pos.push(bx, topY, bz);
      uv.push(u, 1);
      // Mid rocky ledge
      pos.push(bx + outX * 0.52 + outX * 0.08 * Math.sign(jitterMid), (topY + botY) * 0.52 + jitterMid * 0.22, bz + outZ * 0.52 + jitterMid * 0.45);
      uv.push(u, 0.5);
      // Base entering water/ground
      pos.push(bx + outX + jitterBot * (outX !== 0 ? 0.2 : 0.05), botY, bz + outZ + jitterBot * (outZ !== 0 ? 0.2 : 0.05));
      uv.push(u, 0);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 3;
      const b = (i + 1) * 3;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
      idx.push(a + 1, a + 2, b + 1, b + 1, a + 2, b + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.materials.cliff);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  buildGroundAndWater() {
    this.cityFloorMat = this.enhancePBRMaterial(
      new THREE.MeshStandardMaterial({
        map: this.textures.calcada,
        normalMap: this.textures.calcadaNormal,
        normalScale: new THREE.Vector2(0.58, 0.58),
        roughnessMap: this.textures.calcadaRough,
        roughness: 1.0,
        envMapIntensity: 0.52
      }),
      'ground'
    );
    const cityFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(880, 720),
      this.cityFloorMat
    );
    cityFloor.rotation.x = -Math.PI / 2;
    cityFloor.position.set(0, this.roadHeights.terrain, -140);
    cityFloor.receiveShadow = true;
    this.scene.add(cityFloor);

    // 3 rampas de acesso ao Rio Tejo em Lisboa (evitando pontões de madeira em x=-112/118 e veleiros)
    this.waterAccessRamps = [
      { name: 'Docas de Alcântara', minX: -198, maxX: -176, zStart: 220, yStart: 0.0, zEnd: 234, yEnd: -3.2 },
      { name: 'Cais das Colunas', minX: -15, maxX: 15, zStart: 220, yStart: 0.0, zEnd: 234, yEnd: -3.2 },
      { name: 'Cais de Santa Apolónia', minX: 126, maxX: 148, zStart: 220, yStart: 0.0, zEnd: 234, yEnd: -3.2 }
    ];

    // Paredão de Lisboa dividido em 4 segmentos para abrir acesso às rampas
    const seawallSegments = [
      [-430, -198],
      [-176, -15],
      [15, 126],
      [148, 430]
    ];
    for (const [x1, x2] of seawallSegments) {
      const segW = x2 - x1;
      const seawall = new THREE.Mesh(new THREE.BoxGeometry(segW, 2.4, 4.2), this.materials.stone);
      seawall.position.set((x1 + x2) * 0.5, -0.7, 222);
      seawall.receiveShadow = true;
      this.scene.add(seawall);
    }

    // Malhas inclinadas em pedra calcária para as 3 rampas de Lisboa
    for (const ramp of this.waterAccessRamps) {
      const w = ramp.maxX - ramp.minX;
      const run = ramp.zEnd - ramp.zStart;
      const drop = ramp.yStart - ramp.yEnd;
      const len = Math.hypot(run, drop);
      const angle = Math.atan2(drop, run);
      const cx = (ramp.minX + ramp.maxX) * 0.5;
      const cz = (ramp.zStart + ramp.zEnd) * 0.5;
      const cy = (ramp.yStart + ramp.yEnd) * 0.5;

      const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, len), this.materials.limestone);
      deck.position.set(cx, cy - 0.3 * Math.cos(angle), cz);
      deck.rotation.x = angle;
      deck.receiveShadow = true;
      this.scene.add(deck);

      for (const sx of [ramp.minX + 0.35, ramp.maxX - 0.35]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, len), this.materials.stone);
        curb.position.set(sx, cy + 0.2, cz);
        curb.rotation.x = angle;
        this.scene.add(curb);
      }
    }

    // Leito escuro sob o Tejo alinhado ao fundo físico (-6.5m) para mergulho
    const riverbed = new THREE.Mesh(
      new THREE.PlaneGeometry(1850, 440),
      new THREE.MeshStandardMaterial({ color: 0x0b1c26, roughness: 1.0 })
    );
    riverbed.rotation.x = -Math.PI / 2;
    riverbed.position.set(-80, -6.55, 415);
    this.scene.add(riverbed);

    const tejoMat = this.createWaterMaterial(false);
    const tejo = new THREE.Mesh(new THREE.PlaneGeometry(1800, 405, 96, 36), tejoMat);
    tejo.rotation.x = -Math.PI / 2;
    tejo.position.set(-80, this.tejoWaterY, 415);
    this.scene.add(tejo);
    this.tejoMesh = tejo;

    const seabed = new THREE.Mesh(
      new THREE.PlaneGeometry(680, 325),
      new THREE.MeshStandardMaterial({ color: 0x0a2233, roughness: 1.0 })
    );
    seabed.rotation.x = -Math.PI / 2;
    seabed.position.set(-820, 5.4, 738);
    this.scene.add(seabed);

    const atlanticMat = this.createWaterMaterial(true);
    const atlantic = new THREE.Mesh(new THREE.PlaneGeometry(660, 325, 64, 44), atlanticMat);
    atlantic.rotation.x = -Math.PI / 2;
    atlantic.position.set(-820, this.atlanticWaterY, 738);
    this.scene.add(atlantic);

    // Silhuetas de serras e colinas no horizonte (Monsanto/Sintra a NW, Oriental a NE, Arrábida a SE)
    this.createDistantRidge(-340, -610, 820, 290, 74, 1.1, -2.0);
    this.createDistantRidge(260, -600, 740, 270, 58, 2.7, -2.0);
    this.createDistantRidge(-640, -190, 320, 680, 64, 4.2, -2.0);
    this.createDistantRidge(625, -90, 320, 660, 52, 5.5, -2.0);
    this.createDistantRidge(195, 785, 460, 390, 82, 7.1, 2.0);
  }

  compilePlanarGraph(rawPaths) {
    let segments = [];
    for (const path of rawPaths) {
      for (let i = 0; i < path.pts.length - 1; i++) {
        const a = path.pts[i];
        const b = path.pts[i + 1];
        if (Math.hypot(b.x - a.x, b.z - a.z) < 0.5) continue;
        segments.push({
          ax: a.x,
          az: a.z,
          bx: b.x,
          bz: b.z,
          tier: path.tier,
          width: path.width || (path.tier === 'avenue' ? 24 : 14),
          median: !!path.median,
          name: path.name || ''
        });
      }
    }

    let changed = true;
    let guard = 0;
    while (changed && guard++ < 12) {
      changed = false;
      const nextSegs = [];
      const splitMap = new Map();
      for (let i = 0; i < segments.length; i++) splitMap.set(i, []);

      for (let i = 0; i < segments.length; i++) {
        const s1 = segments[i];
        for (let j = i + 1; j < segments.length; j++) {
          const s2 = segments[j];
          const hit = segIntersect2D(
            { x: s1.ax, z: s1.az },
            { x: s1.bx, z: s1.bz },
            { x: s2.ax, z: s2.az },
            { x: s2.bx, z: s2.bz }
          );
          if (hit) {
            splitMap.get(i).push({ t: hit.t, x: hit.x, z: hit.z });
            splitMap.get(j).push({ t: hit.u, x: hit.x, z: hit.z });
            changed = true;
          }
        }
        for (let j = 0; j < segments.length; j++) {
          if (i === j) continue;
          const s2 = segments[j];
          for (const ep of [
            { x: s2.ax, z: s2.az },
            { x: s2.bx, z: s2.bz }
          ]) {
            const dx = s1.bx - s1.ax;
            const dz = s1.bz - s1.az;
            const lenSq = dx * dx + dz * dz;
            const t = ((ep.x - s1.ax) * dx + (ep.z - s1.az) * dz) / lenSq;
            if (t > 0.02 && t < 0.98) {
              const px = s1.ax + t * dx;
              const pz = s1.az + t * dz;
              if (Math.hypot(ep.x - px, ep.z - pz) < 2.0) {
                splitMap.get(i).push({ t, x: ep.x, z: ep.z });
                changed = true;
              }
            }
          }
        }
      }

      if (!changed) break;
      for (let i = 0; i < segments.length; i++) {
        const s = segments[i];
        const cuts = splitMap.get(i).sort((a, b) => a.t - b.t);
        if (!cuts.length) {
          nextSegs.push(s);
          continue;
        }
        const pts = [{ x: s.ax, z: s.az }];
        for (const c of cuts) {
          const last = pts[pts.length - 1];
          if (Math.hypot(c.x - last.x, c.z - last.z) > 1.5) pts.push({ x: c.x, z: c.z });
        }
        const last = pts[pts.length - 1];
        if (Math.hypot(s.bx - last.x, s.bz - last.z) > 1.5) pts.push({ x: s.bx, z: s.bz });
        else pts[pts.length - 1] = { x: s.bx, z: s.bz };
        for (let k = 0; k < pts.length - 1; k++) {
          nextSegs.push({ ...s, ax: pts[k].x, az: pts[k].z, bx: pts[k + 1].x, bz: pts[k + 1].z });
        }
      }
      segments = nextSegs;
    }

    const nodes = [];
    const getNode = (x, z) => {
      for (const n of nodes) {
        if (Math.hypot(n.x - x, n.z - z) < 2.2) return n;
      }
      const n = { id: nodes.length, x, z, adj: [] };
      nodes.push(n);
      return n;
    };

    const edges = [];
    const edgeSet = new Set();
    for (const s of segments) {
      const u = getNode(s.ax, s.az);
      const v = getNode(s.bx, s.bz);
      if (u === v) continue;
      const key = u.id < v.id ? `${u.id}_${v.id}` : `${v.id}_${u.id}`;
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      const sidewalkInset = s.tier === 'avenue' ? 2.1 : 1.65;
      const asphaltHalfW = Math.max(2.5, s.width * 0.5 - sidewalkInset);
      const e = {
        id: edges.length,
        u,
        v,
        tier: s.tier,
        width: s.width,
        asphaltHalfW,
        median: s.median,
        name: s.name,
        len: Math.hypot(v.x - u.x, v.z - u.z)
      };
      edges.push(e);
      u.adj.push({ to: v, edge: e, angle: Math.atan2(v.z - u.z, v.x - u.x) });
      v.adj.push({ to: u, edge: e, angle: Math.atan2(u.z - v.z, u.x - v.x) });
    }

    for (const n of nodes) n.adj.sort((a, b) => a.angle - b.angle);

    const visited = new Set();
    const faces = [];
    for (const n of nodes) {
      for (const startHe of n.adj) {
        const startKey = `${n.id}->${startHe.to.id}`;
        if (visited.has(startKey)) continue;
        const cycleNodes = [];
        const cycleEdges = [];
        let curFrom = n;
        let curHe = startHe;
        let valid = true;
        let steps = 0;

        while (steps++ < 60) {
          const key = `${curFrom.id}->${curHe.to.id}`;
          if (visited.has(key)) {
            valid = false;
            break;
          }
          visited.add(key);
          cycleNodes.push(curFrom);
          cycleEdges.push(curHe.edge);
          const nextNode = curHe.to;
          if (nextNode === n) break;
          const adj = nextNode.adj;
          if (adj.length < 2) {
            valid = false;
            break;
          }
          const revIdx = adj.findIndex((h) => h.to === curFrom);
          curFrom = nextNode;
          curHe = adj[(revIdx - 1 + adj.length) % adj.length];
        }

        if (!valid || cycleNodes.length < 3 || steps >= 60) continue;
        const area = polySignedArea(cycleNodes);
        if (area > 450 && area < 90000) {
          const curbOffsets = cycleEdges.map((e) => e.asphaltHalfW + 0.25);
          const curbPoly = insetPolygon(cycleNodes, curbOffsets);
          const offsets = cycleEdges.map((e) => e.width * 0.5 + 0.45);
          const inset = insetPolygon(cycleNodes, offsets);
          const insetArea = polySignedArea(inset);
          if (insetArea > 200) {
            faces.push({
              nodes: cycleNodes,
              edges: cycleEdges,
              rawArea: area,
              curbPoly: polySignedArea(curbPoly) > 250 ? curbPoly : inset,
              poly: inset,
              area: insetArea,
              center: polyCentroid(inset)
            });
          }
        }
      }
    }

    return { nodes, edges, faces };
  }

  // ==========================================================================
  // CONSTRUÇÃO GEOMÉTRICA SEM SOBREPOSIÇÃO A PARTIR DO GRAFO PLANAR:
  // 1) Calcula distâncias exatas de corte T(n, h) em cada cruzamento / curva
  // 2) Emite 1 tile poligonal dedicado por cruzamento (Y = baseY + 0.02)
  // 3) Emite 1 malha reta aparada por aresta entre cruzamentos (Y = baseY + 0.02)
  // 4) Alinha todos os UVs em coordenadas mundiais (wx / 8, wz / 8)
  // ==========================================================================
  buildPlanarRoadMeshes(graph, baseY = 0) {
    const roundaboutR = 34.0;
    const roundaboutCx = 0;
    const roundaboutCz = -242;
    const ringSegs = 48;
    const ringVerts = [];
    for (let i = 0; i < ringSegs; i++) {
      const ang = (i / ringSegs) * Math.PI * 2;
      ringVerts.push({
        ang,
        x: roundaboutCx + Math.cos(ang) * roundaboutR,
        z: roundaboutCz + Math.sin(ang) * roundaboutR
      });
    }

    // 1. Calcula o recuo perpendicular exato T(n, h) em cada extremidade de cada aresta
    for (const n of graph.nodes) {
      n.isRoundabout = baseY === 0 && Math.hypot(n.x - roundaboutCx, n.z - roundaboutCz) < 5.0;
      const adj = n.adj;
      const k = adj.length;

      if (n.isRoundabout) {
        for (const h of adj) {
          h.cutDist = Math.min(roundaboutR + 2.5, h.edge.len * 0.48);
          h.toRoundabout = true;
        }
        continue;
      }

      if (k === 1) {
        adj[0].cutDist = 0;
        continue;
      }

      const tRight = new Array(k).fill(0);
      const sLeft = new Array(k).fill(0);

      for (let i = 0; i < k; i++) {
        const h1 = adj[i];
        const h2 = adj[(i + 1) % k];
        let dTheta = h2.angle - h1.angle;
        while (dTheta <= 0) dTheta += Math.PI * 2;

        const w1 = h1.edge.asphaltHalfW;
        const w2 = h2.edge.asphaltHalfW;

        if (dTheta < Math.PI - 0.02) {
          const sinT = Math.sin(dTheta);
          const cosT = Math.cos(dTheta);
          // Limita ângulos ultra-agudos para nunca consumir toda a rua
          tRight[i] = Math.max(0, (w2 + w1 * cosT) / Math.max(0.18, sinT));
          sLeft[(i + 1) % k] = Math.max(0, (w1 + w2 * cosT) / Math.max(0.18, sinT));
        }
      }

      for (let i = 0; i < k; i++) {
        const h = adj[i];
        const w = h.edge.asphaltHalfW;
        const minBase = k >= 3 ? w * 0.45 : 0.15;
        const pad = k >= 3 ? 0.35 : 0.08;
        const rawCut = Math.max(minBase, tRight[i], sLeft[i]) + pad;
        h.cutDist = Math.min(rawCut, h.edge.len * 0.45);
      }
    }

    // 2. Emite Tiles Poligonais Dedicados de Cruzamento / Curva para cada nó (grau >= 2, exceto centro da Rotunda)
    const interY = baseY + this.roadHeights.intersection;
    for (const n of graph.nodes) {
      if (n.isRoundabout || n.adj.length < 2) continue;
      const adj = n.adj;
      const k = adj.length;
      const poly = [];

      for (let i = 0; i < k; i++) {
        const h = adj[i];
        const cos = Math.cos(h.angle);
        const sin = Math.sin(h.angle);
        const px = -sin;
        const pz = cos;
        const T = h.cutDist;
        const w = h.edge.asphaltHalfW;

        const Ax = n.x + cos * T - px * w;
        const Az = n.z + sin * T - pz * w;
        const Bx = n.x + cos * T + px * w;
        const Bz = n.z + sin * T + pz * w;

        poly.push({ x: Ax, z: Az }, { x: Bx, z: Bz });

        // Se o ângulo externo até à próxima aresta for reflexo (> 185°), insere o canto exterior exato!
        const hNext = adj[(i + 1) % k];
        let dTheta = hNext.angle - h.angle;
        while (dTheta <= 0) dTheta += Math.PI * 2;
        if (dTheta > Math.PI + 0.06 && dTheta < Math.PI * 2 - 0.06) {
          const sinT = Math.sin(dTheta);
          const cosT = Math.cos(dTheta);
          const wNext = hNext.edge.asphaltHalfW;
          const tOut = Math.max(-w * 2.2, Math.min(T, (wNext + w * cosT) / sinT));
          poly.push({
            x: n.x + cos * tOut + px * w,
            z: n.z + sin * tOut + pz * w
          });
        }
      }

      this.createWorldUVPolygonMesh(poly, this.materials.asphalt, interY, this.asphaltUVScale, {
        roadType: k >= 3 ? 'intersection' : 'bend',
        nodeId: n.id
      });
    }

    // 3. Emite exatamente 1 Troço Reto Aparado por aresta do grafo (zero sobreposição entre retas e cruzamentos!)
    const straightY = baseY + this.roadHeights.straightRoad;
    for (const e of graph.edges) {
      const hu = e.u.adj.find((h) => h.edge === e);
      const hv = e.v.adj.find((h) => h.edge === e);
      const cutU = hu ? hu.cutDist : 0;
      const cutV = hv ? hv.cutDist : 0;
      if (cutU + cutV >= e.len - 0.15) continue;

      const ux = (e.v.x - e.u.x) / e.len;
      const uz = (e.v.z - e.u.z) / e.len;
      // Normal +90° para u->v: (-uz, ux)
      const px = -uz;
      const pz = ux;
      const hw = e.asphaltHalfW;

      const sx = e.u.x + ux * cutU;
      const sz = e.u.z + uz * cutU;
      const ex = e.v.x - ux * cutV;
      const ez = e.v.z - uz * cutV;

      // Se uma extremidade liga à Rotunda do Marquês (r = 34), encaixa exatamente na corda do anel de 48 lados!
      const buildEndVerts = (nodeIsRoundabout, anchorX, anchorZ, dirFromRoundaboutX, dirFromRoundaboutZ, sideSign) => {
        if (!nodeIsRoundabout) {
          return [
            { x: anchorX - px * hw * sideSign, z: anchorZ - pz * hw * sideSign },
            { x: anchorX + px * hw * sideSign, z: anchorZ + pz * hw * sideSign }
          ];
        }
        // Projeta as duas retas marginais contra o círculo r = 34
        const hitCircle = (latOff) => {
          const ox = roundaboutCx + (-dirFromRoundaboutZ) * latOff;
          const oz = roundaboutCz + dirFromRoundaboutX * latOff;
          const proj = Math.sqrt(Math.max(1, roundaboutR * roundaboutR - latOff * latOff));
          return {
            x: ox + dirFromRoundaboutX * proj,
            z: oz + dirFromRoundaboutZ * proj
          };
        };
        const pFirst = hitCircle(-hw * sideSign);
        const pSecond = hitCircle(hw * sideSign);
        // Inclui quaisquer vértices intermédios do polígono de 48 lados para zero sobreposição de corda
        const a1 = Math.atan2(pFirst.z - roundaboutCz, pFirst.x - roundaboutCx);
        const a2 = Math.atan2(pSecond.z - roundaboutCz, pSecond.x - roundaboutCx);
        let span = a2 - a1;
        while (span <= -Math.PI) span += Math.PI * 2;
        while (span > Math.PI) span -= Math.PI * 2;

        const mids = [];
        for (const rv of ringVerts) {
          let rel = rv.ang - a1;
          while (rel <= -Math.PI) rel += Math.PI * 2;
          while (rel > Math.PI) rel -= Math.PI * 2;
          if (span > 0 && rel > 0.01 && rel < span - 0.01) mids.push({ ...rv, rel });
          else if (span < 0 && rel < -0.01 && rel > span + 0.01) mids.push({ ...rv, rel });
        }
        mids.sort((a, b) => (span > 0 ? a.rel - b.rel : b.rel - a.rel));
        return [pFirst, ...mids.map((m) => ({ x: m.x, z: m.z })), pSecond];
      };

      const startChain = buildEndVerts(e.u.isRoundabout, sx, sz, ux, uz, 1);
      const endChain = buildEndVerts(e.v.isRoundabout, ex, ez, -ux, -uz, -1);
      const segPoly = [...startChain, ...endChain];

      this.createWorldUVPolygonMesh(segPoly, this.materials.asphalt, straightY, this.asphaltUVScale, {
        roadType: 'straight',
        edgeId: e.id,
        tier: e.tier
      });

      const cwStart = e.u.adj.length >= 3 && !e.u.isRoundabout;
      const cwEnd = e.v.adj.length >= 3 && !e.v.isRoundabout;
      this.emitSegmentRoadMarkings(sx, sz, ex, ez, e, cwStart, cwEnd, baseY);
    }
  }

  buildRaisedMedianForEdge(edge, baseY = 0) {
    if (edge.name === 'Av. da Liberdade') return;
    const hu = edge.u.adj.find((h) => h.edge === edge);
    const hv = edge.v.adj.find((h) => h.edge === edge);
    const trimStart = Math.max(edge.u.adj.length >= 3 ? 13.5 : 5.0, (hu ? hu.cutDist : 0) + 4.8);
    const trimEnd = Math.max(edge.v.adj.length >= 3 ? 13.5 : 5.0, (hv ? hv.cutDist : 0) + 4.8);
    const len = edge.len;
    const usable = len - trimStart - trimEnd;
    if (usable < 10) return;

    const ux = (edge.v.x - edge.u.x) / len;
    const uz = (edge.v.z - edge.u.z) / len;
    const sx = edge.u.x + ux * trimStart;
    const sz = edge.u.z + uz * trimStart;
    const ex = edge.v.x - ux * trimEnd;
    const ez = edge.v.z - uz * trimEnd;
    const cx = (sx + ex) * 0.5;
    const cz = (sz + ez) * 0.5;

    if (baseY === 0 && Math.hypot(cx, cz + 242) < 38) return;

    const yaw = -Math.atan2(edge.v.z - edge.u.z, edge.v.x - edge.u.x);
    const swH = this.roadHeights.sidewalk;
    const kerb = new THREE.Mesh(this.unitBox, this.materials.curbStone);
    kerb.scale.set(usable, swH, 2.3);
    kerb.position.set(cx, baseY + swH * 0.5, cz);
    kerb.rotation.y = yaw;
    kerb.receiveShadow = true;
    this.scene.add(kerb);

    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.max(2, usable - 1.2), 1.5),
      this.materials.parkGrass
    );
    strip.rotation.order = 'YXZ';
    strip.rotation.y = yaw;
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(cx, baseY + swH + 0.012, cz);
    this.scene.add(strip);

    this.medians.push({ x1: sx, z1: sz, x2: ex, z2: ez, y: baseY });

    const steps = Math.floor(usable / 22);
    for (let i = 1; i <= steps; i++) {
      const t = i / (steps + 1);
      const px = sx + (ex - sx) * t;
      const pz = sz + (ez - sz) * t;
      if (this.isInKeepoutZone(px, pz, 2, baseY)) continue;
      if (i % 2 === 1) {
        this.addInstancedTree(px, baseY + swH, pz, 0.85, i % 3 === 0 ? 0x7c4dff : 0x3b7a33);
      } else {
        this.addStreetLamp(px, pz, false, baseY + swH);
      }
    }
  }

  buildRoadHierarchyNetwork() {
    const northPaths = [
      { pts: [{ x: 0, z: -38 }, { x: 0, z: -242 }], tier: 'avenue', width: 28, median: true, name: 'Av. da Liberdade' },
      { pts: sampleQuadBezier({ x: 0, z: -242 }, { x: 26, z: -322 }, { x: 78, z: -395 }, 4), tier: 'avenue', width: 25, median: true, name: 'Av. da República' },
      { pts: [{ x: 64, z: -38 }, { x: 122, z: -145 }, { x: 184, z: -258 }, { x: 245, z: -375 }], tier: 'avenue', width: 24, median: true, name: 'Av. Almirante Reis' },
      { pts: sampleQuadBezier({ x: 0, z: -242 }, { x: -175, z: -235 }, { x: -265, z: -95 }, 4), tier: 'avenue', width: 24, median: true, name: 'Av. Eng. Duarte Pacheco' },
      { pts: sampleQuadBezier({ x: -265, z: -95 }, { x: -315, z: 25 }, { x: -290, z: 182 }, 4), tier: 'avenue', width: 24, median: true, name: 'Av. de Ceuta' },
      { pts: sampleQuadBezier({ x: 0, z: -242 }, { x: 155, z: -275 }, { x: 335, z: -185 }, 4), tier: 'avenue', width: 24, median: true, name: 'Av. Fontes Pereira de Melo' },
      { pts: sampleQuadBezier({ x: -355, z: 152 }, { x: -265, z: 202 }, { x: -78, z: 204 }, 4), tier: 'avenue', width: 24, median: true, name: 'Av. 24 de Julho' },
      { pts: [{ x: -78, z: 204 }, { x: 78, z: 204 }], tier: 'avenue', width: 22, median: false, name: 'Av. Ribeira das Naus' },
      { pts: sampleQuadBezier({ x: 78, z: 204 }, { x: 235, z: 202 }, { x: 355, z: 148 }, 4), tier: 'avenue', width: 24, median: true, name: 'Av. Infante D. Henrique' },

      { pts: sampleQuadBezier({ x: -215, z: -315 }, { x: -70, z: -378 }, { x: 78, z: -395 }, 4), tier: 'street', width: 14.5, name: 'Rua Marquês de Fronteira' },
      { pts: [{ x: 78, z: -395 }, { x: 245, z: -375 }], tier: 'street', width: 14.5, name: 'Av. EUA' },
      { pts: [{ x: 245, z: -375 }, { x: 335, z: -185 }], tier: 'street', width: 14, name: 'Av. Gago Coutinho' },
      { pts: [{ x: -215, z: -315 }, { x: -132, z: -216 }], tier: 'street', width: 14, name: 'Rua Artilharia Um' },
      { pts: [{ x: -215, z: -315 }, { x: -265, z: -95 }], tier: 'street', width: 14, name: 'Estrada das Laranjeiras' },
      { pts: [{ x: -85, z: -355 }, { x: 0, z: -242 }], tier: 'street', width: 14, name: 'Alameda Cardeal Cerejeira' },
      { pts: [{ x: -132, z: -216 }, { x: -85, z: -355 }], tier: 'street', width: 14, name: 'Rua Castilho' },
      { pts: [{ x: 32, z: -318 }, { x: 184, z: -258 }], tier: 'street', width: 14, name: 'Av. Duque de Ávila' },
      { pts: [{ x: 148, z: -386 }, { x: 122, z: -262 }], tier: 'street', width: 13.5, name: 'Av. Defensores de Chaves' },

      { pts: [{ x: -265, z: -95 }, { x: -156, z: -125 }, { x: -82, z: -138 }, { x: 0, z: -138 }, { x: 82, z: -142 }, { x: 122, z: -145 }], tier: 'street', width: 14.5, name: 'Rua Alexandre Herculano' },
      { pts: [{ x: 122, z: -145 }, { x: 228, z: -132 }, { x: 335, z: -185 }], tier: 'street', width: 14, name: 'Rua Morais Soares' },
      { pts: [{ x: -132, z: -216 }, { x: -156, z: -125 }, { x: -164, z: -24 }, { x: -154, z: 54 }, { x: -152, z: 122 }, { x: -158, z: 201 }], tier: 'street', width: 14, name: 'Rua de São Bento / Alecrim' },
      { pts: [{ x: -82, z: -222 }, { x: -82, z: -138 }, { x: -80, z: -38 }, { x: -78, z: 40 }, { x: -78, z: 122 }, { x: -78, z: 204 }], tier: 'street', width: 14.5, name: 'Rua Garrett / Rua do Ouro' },
      { pts: [{ x: 76, z: -252 }, { x: 82, z: -142 }, { x: 78, z: -38 }, { x: 78, z: 40 }, { x: 78, z: 122 }, { x: 78, z: 204 }], tier: 'street', width: 14.5, name: 'Rua da Prata / Saldanha' },

      { pts: [{ x: -355, z: 152 }, { x: -362, z: 42 }, { x: -342, z: -68 }, { x: -265, z: -95 }], tier: 'street', width: 14, name: 'Av. Infante Santo' },
      { pts: [{ x: -362, z: 42 }, { x: -298, z: 32 }, { x: -232, z: 48 }, { x: -154, z: 54 }, { x: -78, z: 40 }, { x: 78, z: 40 }, { x: 158, z: 44 }, { x: 250, z: 38 }], tier: 'street', width: 14, name: 'Rua da Conceição / Castelo Sul' },
      { pts: [{ x: -342, z: -68 }, { x: -286, z: -32 }, { x: -164, z: -24 }, { x: -80, z: -38 }, { x: 0, z: -38 }, { x: 64, z: -38 }, { x: 78, z: -38 }, { x: 158, z: -36 }, { x: 242, z: -28 }, { x: 348, z: -62 }], tier: 'street', width: 14.5, name: 'Príncipe Real — Rossio — Graça' },
      { pts: [{ x: -240, z: 196 }, { x: -240, z: 122 }, { x: -232, z: 48 }], tier: 'street', width: 15, name: 'Acesso Alcântara' },
      { pts: [{ x: -294, z: 120 }, { x: -240, z: 122 }, { x: -152, z: 122 }, { x: -78, z: 122 }, { x: 78, z: 122 }, { x: 166, z: 112 }, { x: 256, z: 92 }, { x: 355, z: 148 }], tier: 'street', width: 14.5, name: 'Rua do Comércio / Campo das Cebolas' },
      { pts: [{ x: 0, z: 40 }, { x: 0, z: 122 }], tier: 'street', width: 15, name: 'Rua Augusta' },

      { pts: [{ x: 335, z: -185 }, { x: 348, z: -62 }, { x: 356, z: 48 }, { x: 355, z: 148 }], tier: 'street', width: 14.5, name: 'Via Cintura do Porto' },
      { pts: [{ x: 158, z: 202 }, { x: 166, z: 112 }, { x: 158, z: 44 }, { x: 158, z: -36 }, { x: 176, z: -138 }, { x: 184, z: -258 }], tier: 'street', width: 13.5, name: 'Calçada de São Vicente' },
      { pts: [{ x: 245, z: 192 }, { x: 256, z: 92 }, { x: 250, z: 38 }, { x: 242, z: -28 }, { x: 228, z: -132 }, { x: 252, z: -248 }], tier: 'street', width: 14, name: 'Rua de Santa Apolónia' },
      { pts: [{ x: 256, z: 92 }, { x: 356, z: 48 }], tier: 'street', width: 14, name: 'Rua Industrial do Beato' },
      { pts: [{ x: 242, z: -28 }, { x: 356, z: 48 }], tier: 'street', width: 13.5, name: 'Diagonal de Xabregas' }
    ];

    const southPaths = [
      { pts: [{ x: -224, z: 590 }, { x: -224, z: 665 }, { x: -214, z: 745 }, { x: -202, z: 832 }], tier: 'avenue', width: 22, median: true, name: 'A2 Sul / Av. Torrado da Silva' },
      { pts: sampleQuadBezier({ x: -102, z: 648 }, { x: -265, z: 668 }, { x: -452, z: 688 }, 4), tier: 'avenue', width: 24, median: true, name: 'IC20 Via Rápida da Caparica' },
      { pts: [{ x: -224, z: 616 }, { x: -152, z: 614 }, { x: -102, z: 648 }, { x: -108, z: 748 }, { x: -118, z: 836 }], tier: 'street', width: 14, name: 'Almada / Cristo Rei' },
      { pts: [{ x: -202, z: 832 }, { x: -118, z: 836 }], tier: 'street', width: 14, name: 'Sul de Almada' },
      { pts: [{ x: -214, z: 745 }, { x: -108, z: 748 }], tier: 'street', width: 14, name: 'Av. Garcia de Orta' },
      { pts: [{ x: -358, z: 672 }, { x: -360, z: 742 }, { x: -360, z: 805 }, { x: -348, z: 848 }], tier: 'street', width: 15, name: 'Av. da Universidade (FCT)' },
      { pts: [{ x: -214, z: 745 }, { x: -360, z: 742 }, { x: -442, z: 758 }], tier: 'street', width: 14, name: 'Estrada do Monte da Caparica' },
      { pts: [{ x: -452, z: 688 }, { x: -442, z: 758 }, { x: -435, z: 805 }, { x: -425, z: 848 }], tier: 'street', width: 14, name: 'Marginal da Caparica' },
      { pts: [{ x: -435, z: 805 }, { x: -360, z: 805 }, { x: -282, z: 808 }, { x: -202, z: 832 }], tier: 'street', width: 15, name: 'Rua Mov. Forças Armadas' },
      { pts: [{ x: -425, z: 848 }, { x: -348, z: 848 }, { x: -282, z: 808 }], tier: 'street', width: 13.5, name: 'Anel Sul Caparica' }
    ];

    this.northGraph = this.compilePlanarGraph(northPaths);
    this.southGraph = this.compilePlanarGraph(southPaths);

    // Constrói as malhas sem sobreposição (tiles dedicados de cruzamento + retas aparadas + marcações Y=0.03)!
    this.buildPlanarRoadMeshes(this.northGraph, 0);
    this.buildPlanarRoadMeshes(this.southGraph, 10);

    const registerGraph = (graph, baseY) => {
      for (const e of graph.edges) {
        this.registerRoadSegmentRecord(e.u.x, e.u.z, e.v.x, e.v.z, e.width, e.tier, baseY);
        if (e.median) {
          this.buildRaisedMedianForEdge(e, baseY);
        }
      }

      const nodeOutMap = new Map();
      for (const n of graph.nodes) nodeOutMap.set(n.id, []);

      for (const e of graph.edges) {
        if (e.name === 'Rua Augusta') continue;
        const pairs = [
          [e.u, e.v],
          [e.v, e.u]
        ];
        for (const [fromN, toN] of pairs) {
          const dx = toN.x - fromN.x;
          const dz = toN.z - fromN.z;
          const len = Math.hypot(dx, dz);
          if (len < 6) continue;
          const ux = dx / len;
          const uz = dz / len;
          const rnx = -uz;
          const rnz = ux;
          const lanes = e.tier === 'avenue' ? [3.2, 6.4] : [3.1];
          const yaw = Math.atan2(-ux, -uz);
          const hasSignal = baseY === 0 && toN.adj.length >= 4 && Math.hypot(toN.x, toN.z + 242) > 35;
          const signalAxis = Math.abs(dz) >= Math.abs(dx) ? 'ns' : 'ew';

          const dEdge = {
            id: this.trafficNetwork.directedEdges.length,
            uNode: fromN,
            vNode: toN,
            ux,
            uz,
            rnx,
            rnz,
            len,
            yaw,
            y: baseY,
            tier: e.tier,
            lanes,
            hasSignal,
            signalAxis,
            nextEdges: []
          };
          this.trafficNetwork.directedEdges.push(dEdge);
          nodeOutMap.get(fromN.id).push(dEdge);
        }
      }

      for (const de of this.trafficNetwork.directedEdges) {
        const outs = nodeOutMap.get(de.vNode.id) || [];
        de.nextEdges = outs.filter((cand) => cand.vNode !== de.uNode);
        if (de.nextEdges.length === 0) de.nextEdges = outs;
      }
    };

    registerGraph(this.northGraph, 0);
    registerGraph(this.southGraph, 10);

    // Carris metálicos do Elétrico 28 (sem sobreposição no cruzamento (78, 40)!)
    const railMat = new THREE.MeshStandardMaterial({ color: 0x8e95a0, metalness: 0.85, roughness: 0.3 });
    const railH = 0.036;
    const railCenterY = this.roadHeights.rails + railH * 0.5;
    for (const off of [-0.7, 0.7]) {
      const ewRail = new THREE.Mesh(new THREE.BoxGeometry(390, railH, 0.14), railMat);
      ewRail.position.set(10, railCenterY, 40 + off);
      this.scene.add(ewRail);

      for (const [rz1, rz2] of [[-95, 39.18], [39.42, 40.58], [40.82, 195]]) {
        const segLen = rz2 - rz1;
        const nsRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, railH, segLen), railMat);
        nsRail.position.set(78 + off, railCenterY, (rz1 + rz2) * 0.5);
        this.scene.add(nsRail);
      }
    }
  }

  createPolygonSurfaceMesh(poly, material, y = 0.04, uvScale = 14) {
    return this.createWorldUVPolygonMesh(poly, material, y, uvScale, null);
  }

  addInstancedTree(x, y, z, scale = 1.0, leafHex = 0x346b2c) {
    this.instancer.add('treeTrunk', x, y + 1.85 * scale, z, scale, 3.7 * scale, scale, 0);
    this.instancer.add('treeCanopy', x, y + 4.45 * scale, z, 2.05 * scale, 1.95 * scale, 2.05 * scale, scale * 2.1, leafHex);
    this.instancer.add('treeCanopy', x + 0.95 * scale, y + 3.95 * scale, z + 0.55 * scale, 1.45 * scale, 1.35 * scale, 1.45 * scale, scale * 1.2, leafHex);
    this.instancer.add('treeCanopy', x - 0.85 * scale, y + 4.15 * scale, z - 0.65 * scale, 1.35 * scale, 1.3 * scale, 1.35 * scale, scale * 3.4, leafHex);
    this.instancer.add('contactShadow', x, y + 0.018, z, 4.8 * scale, 1, 4.8 * scale, 0);
  }

  addPineTree(x, y, z, scale = 1.0) {
    const h = 4.9 * scale;
    this.instancer.add('treeTrunk', x, y + h * 0.5, z, 0.78 * scale, h, 0.78 * scale, 0, null, 0.04, 0.03);
    this.instancer.add('treeCanopy', x, y + h + 0.45 * scale, z, 3.05 * scale, 1.05 * scale, 3.05 * scale, x * 0.2, 0x265224);
    this.instancer.add('treeCanopy', x + 0.9 * scale, y + h + 0.75 * scale, z - 0.5 * scale, 1.85 * scale, 0.82 * scale, 1.85 * scale, z * 0.3, 0x2e612b);
    this.instancer.add('contactShadow', x, y + 0.018, z, 5.8 * scale, 1, 5.8 * scale, 0);
  }

  addPalmTree(x, y, z, scale = 1.0) {
    const h = 6.2 * scale;
    this.instancer.add('palmTrunk', x, y + h * 0.5, z, 0.95 * scale, h, 0.95 * scale, 0, null, 0.04, -0.02);
    const topY = y + h;
    const fronds = 7;
    for (let k = 0; k < fronds; k++) {
      const ang = (k / fronds) * Math.PI * 2 + (x + z) * 0.1;
      const fx = x + Math.sin(ang) * 1.1 * scale;
      const fz = z + Math.cos(ang) * 1.1 * scale;
      this.instancer.add('palmFrond', fx, topY - 0.12 * scale, fz, scale, scale, scale * 1.05, ang, null, 0.42, 0);
    }
    this.instancer.add('contactShadow', x, y + 0.018, z, 4.4 * scale, 1, 4.4 * scale, 0);
  }

  addLisbonKiosk(x, y, z, colorHex = 0x1b4d36) {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(2.05, 2.2, 2.9, 8),
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.65, metalness: 0.2 })
    );
    base.position.set(x, y + 1.45, z);
    base.castShadow = true;
    const counter = new THREE.Mesh(
      new THREE.CylinderGeometry(2.35, 2.35, 0.18, 8),
      this.materials.limestone
    );
    counter.position.set(x, y + 1.15, z);
    const dome = new THREE.Mesh(
      new THREE.ConeGeometry(2.75, 1.65, 8),
      new THREE.MeshStandardMaterial({ color: 0x2a3b34, roughness: 0.5, metalness: 0.4 })
    );
    dome.position.set(x, y + 3.7, z);
    dome.castShadow = true;
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(2.12, 2.12, 0.72, 8),
      this.materials.crownGlow
    );
    glow.position.set(x, y + 2.05, z);
    this.scene.add(base, counter, dome, glow);
    this.instancer.add('contactShadow', x, y + 0.018, z, 6.2, 1, 6.2, 0);
    this.addBoxCollider(x - 2.3, x + 2.3, z - 2.3, z + 2.3, y + 4.4, 'Quiosque Lisboa', y);

    for (const [ox, oz, col] of [[-4.2, 1.4, 0xd9c79e], [4.2, -1.2, 0x9e2a2b], [0.4, 4.3, 0x1e5c3a]]) {
      this.instancer.add('urbanProp', x + ox, y + 0.42, z + oz, 0.9, 0.84, 0.9, 0, 0x5c4028);
      this.instancer.add('urbanProp', x + ox, y + 1.25, z + oz, 0.08, 2.1, 0.08, 0, 0x2a2f38);
      this.instancer.add('umbrellaCanopy', x + ox, y + 2.35, z + oz, 0.85, 0.85, 0.85, ox, col);
      this.instancer.add('contactShadow', x + ox, y + 0.018, z + oz, 3.0, 1, 3.0, 0);
    }
  }

  addLisbonTree(x, z, scale = 1, baseY = null) {
    const sy = baseY !== null ? baseY : this.getStaticSurfaceHeight(x, z);
    this.addInstancedTree(x, sy, z, scale, 0x356e2d);
  }

  localToWorld(cx, cz, yaw, lx, lz) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    return {
      x: cx + lx * cos + lz * sin,
      z: cz - lx * sin + lz * cos
    };
  }

  addParapetRim(cx, cz, topY, w, d, yaw, height = 0.72, thick = 0.42, colorHex = 0xd6d1c4) {
    if (w < 3.5 || d < 3.5) return;
    const py = topY + height * 0.5;
    const nPos = this.localToWorld(cx, cz, yaw, 0, -(d * 0.5 - thick * 0.5));
    const sPos = this.localToWorld(cx, cz, yaw, 0, d * 0.5 - thick * 0.5);
    const wPos = this.localToWorld(cx, cz, yaw, -(w * 0.5 - thick * 0.5), 0);
    const ePos = this.localToWorld(cx, cz, yaw, w * 0.5 - thick * 0.5, 0);

    this.instancer.add('parapet', nPos.x, py, nPos.z, w, height, thick, yaw, colorHex);
    this.instancer.add('parapet', sPos.x, py, sPos.z, w, height, thick, yaw, colorHex);
    this.instancer.add('parapet', wPos.x, py, wPos.z, thick, height, Math.max(0.5, d - thick * 2), yaw, colorHex);
    this.instancer.add('parapet', ePos.x, py, ePos.z, thick, height, Math.max(0.5, d - thick * 2), yaw, colorHex);
  }

  addRooftopEquipment(cx, cz, topY, w, d, yaw, seed, options = {}) {
    const rimH = options.skyscraper ? 0.95 : 0.68;
    const rimCol = options.rimColor || (options.skyscraper ? 0x8d99a8 : 0xd8d2c5);
    this.addParapetRim(cx, cz, topY, w, d, yaw, rimH, 0.42, rimCol);

    if (options.helipad && w >= 12.5 && d >= 12.5) {
      const padSize = Math.min(11.5, Math.min(w, d) - 2.2);
      const deck = new THREE.Mesh(this.unitBox, this.materials.podiumDark);
      deck.scale.set(padSize + 0.8, 0.45, padSize + 0.8);
      deck.position.set(cx, topY + 0.22, cz);
      deck.rotation.y = yaw;
      this.scene.add(deck);

      const hPlane = new THREE.Mesh(new THREE.PlaneGeometry(padSize, padSize), this.materials.helipad);
      hPlane.rotation.x = -Math.PI / 2;
      hPlane.rotation.z = yaw;
      hPlane.position.set(cx, topY + 0.47, cz);
      this.scene.add(hPlane);

      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
      const rOff = padSize * 0.48;
      for (const [lx, lz] of [
        [-rOff, -rOff],
        [rOff, -rOff],
        [-rOff, rOff],
        [rOff, rOff]
      ]) {
        const bp = this.localToWorld(cx, cz, yaw, lx, lz);
        const lightDot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), beaconMat);
        lightDot.position.set(bp.x, topY + 0.62, bp.z);
        this.scene.add(lightDot);
      }
      return;
    }

    if (w >= 10 && d >= 10 && seed % 2 === 0) {
      const pw = Math.min(4.6, w * 0.28);
      const pd = Math.min(3.8, d * 0.26);
      const ph = options.skyscraper ? 3.2 : 2.3;
      const pPos = this.localToWorld(cx, cz, yaw, -w * 0.2, -d * 0.18);
      this.instancer.add('acBody', pPos.x, topY + ph * 0.5, pPos.z, pw, ph, pd, yaw, 0x6f7580);
    }

    const acCount = options.industrial ? 4 : options.skyscraper ? 3 : Math.max(1, (seed % 3) + 1);
    for (let i = 0; i < acCount; i++) {
      const lx = (i % 2 === 0 ? 1 : -1) * w * (0.14 + ((seed + i * 7) % 18) * 0.01);
      const lz = (i < 2 ? 1 : -1) * d * (0.15 + ((seed + i * 11) % 16) * 0.01);
      if (Math.abs(lx) > w * 0.4 - 1.2 || Math.abs(lz) > d * 0.4 - 1.2) continue;
      const aw = options.industrial ? 2.4 : 1.55;
      const ah = options.industrial ? 1.35 : 0.95;
      const ad = options.industrial ? 1.7 : 1.15;
      const ap = this.localToWorld(cx, cz, yaw, lx, lz);
      this.instancer.add('acBody', ap.x, topY + ah * 0.5, ap.z, aw, ah, ad, yaw, 0xa8b0ba);
      this.instancer.add('acGrille', ap.x, topY + ah + 0.04, ap.z, aw * 0.52, 0.08, aw * 0.52, yaw);
    }

    if (!options.industrial && w >= 12 && d >= 11 && seed % 3 === 1) {
      for (const sxOff of [-2.2, 0.2]) {
        const sp = this.localToWorld(cx, cz, yaw, sxOff, d * 0.22);
        this.instancer.add('solar', sp.x, topY + 0.35, sp.z, 2.0, 0.14, 3.0, yaw);
      }
    }

    if (options.skyscraper && seed % 2 === 1) {
      const spireH = 8 + (seed % 9);
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.38, spireH, 6), this.materials.iron);
      spire.position.set(cx, topY + spireH * 0.5, cz);
      this.scene.add(spire);
      const tip = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xff2a2a })
      );
      tip.position.set(cx, topY + spireH + 0.2, cz);
      this.scene.add(tip);
    }
  }

  classifyBlockDistrict(face, baseY) {
    const { x, z } = face.center;
    if (baseY === 0) {
      if (Math.abs(x) < 42 && z > 125 && z < 198) return 'RESERVED';
      if (Math.abs(x) < 42 && z > -34 && z < 36) return 'RESERVED';
      if (x > 162 && x < 248 && z > -32 && z < 40) return 'RESERVED';
      if (x > -238 && x < -155 && z > 125 && z < 198) return 'RESERVED';
      if (x > -55 && x < 55 && z < -250 && z > -365) return 'RESERVED';

      if (z < -142 && x >= -215 && x <= 215) return 'downtown';
      if ((x < -215 && z >= 82) || (x > 185 && z >= -42)) return 'industrial';
      if ((x < -192 && z < 82) || (x > 195 && z < -42)) return 'residential';
      return 'commercial';
    }

    if (x > -205 && z < 658) return 'RESERVED';
    if (x > -348 && x < -240 && z > 744 && z < 804) return 'RESERVED';
    if (x > -430 && x < -355 && z > 806) return 'RESERVED';
    if (x > -208) return 'commercial';
    return 'residential';
  }

  getDominantEdgeAngle(poly) {
    let bestLen = -1;
    let bestAngle = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len > bestLen) {
        bestLen = len;
        bestAngle = Math.atan2(b.z - a.z, b.x - a.x);
      }
    }
    return bestAngle;
  }

  findStreetAlignedYaw(lotPoly, origBlockPoly, fallbackYaw) {
    let bestScore = 5.0;
    let bestYaw = fallbackYaw;
    const lotC = polyCentroid(lotPoly);

    for (let i = 0; i < origBlockPoly.length; i++) {
      const a = origBlockPoly[i];
      const b = origBlockPoly[(i + 1) % origBlockPoly.length];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 8) continue;

      let nearVerts = 0;
      for (const v of lotPoly) {
        if (distToSeg2D(v.x, v.z, a.x, a.z, b.x, b.z) < 3.6) nearVerts++;
      }
      if (nearVerts >= 2) {
        const dCenter = distToSeg2D(lotC.x, lotC.z, a.x, a.z, b.x, b.z);
        if (dCenter < bestScore + 18) {
          bestScore = dCenter - nearVerts * 2;
          bestYaw = -Math.atan2(b.z - a.z, b.x - a.x);
        }
      }
    }
    return bestYaw;
  }

  fitOrientedRectInPoly(lotPoly, yaw, margin = 0.6, baseY = 0) {
    const c = polyCentroid(lotPoly);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);

    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of lotPoly) {
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const u = dx * cos - dz * sin;
      const v = dx * sin + dz * cos;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }

    minU += margin;
    maxU -= margin;
    minV += margin;
    maxV -= margin;
    if (maxU - minU < 5.0 || maxV - minV < 5.0) return null;

    const cornerValid = (u, v) => {
      const wp = this.localToWorld(c.x, c.z, yaw, u, v);
      if (this.isInKeepoutZone(wp.x, wp.z, 0.8, baseY)) return false;
      return pointInPoly(wp.x, wp.z, lotPoly);
    };

    for (let iter = 0; iter < 18; iter++) {
      const nw = cornerValid(minU, minV);
      const ne = cornerValid(maxU, minV);
      const sw = cornerValid(minU, maxV);
      const se = cornerValid(maxU, maxV);
      const midOk = cornerValid((minU + maxU) * 0.5, (minV + maxV) * 0.5);
      if (nw && ne && sw && se && midOk) break;

      const stepU = Math.max(0.7, (maxU - minU) * 0.08);
      const stepV = Math.max(0.7, (maxV - minV) * 0.08);
      if (!nw && !sw) minU += stepU;
      else if (!ne && !se) maxU -= stepU;
      else if (!nw && !ne) minV += stepV;
      else if (!sw && !se) maxV -= stepV;
      else {
        if (!nw) { minU += stepU * 0.7; minV += stepV * 0.7; }
        if (!ne) { maxU -= stepU * 0.7; minV += stepV * 0.7; }
        if (!sw) { minU += stepU * 0.7; maxV -= stepV * 0.7; }
        if (!se) { maxU -= stepU * 0.7; maxV -= stepV * 0.7; }
        if (!midOk) return null;
      }
      if (maxU - minU < 5.0 || maxV - minV < 5.0) return null;
    }

    const uMid = (minU + maxU) * 0.5;
    const vMid = (minV + maxV) * 0.5;
    for (const [tu, tv] of [
      [minU, minV],
      [maxU, minV],
      [minU, maxV],
      [maxU, maxV],
      [uMid, vMid]
    ]) {
      if (!cornerValid(tu, tv)) return null;
    }

    const centerW = this.localToWorld(c.x, c.z, yaw, uMid, vMid);
    return {
      cx: centerW.x,
      cz: centerW.z,
      w: maxU - minU,
      d: maxV - minV,
      yaw
    };
  }

  carveBlockAlleys(poly, area, baseY, seed, district) {
    if (district === 'park' || area < 3100) return [poly];
    if (seed % 9 >= 5 && area < 6200) return [poly];

    const c = polyCentroid(poly);
    const domAngle = this.getDominantEdgeAngle(poly);
    const dirX = Math.cos(domAngle);
    const dirZ = Math.sin(domAngle);
    const normX = -dirZ;
    const normZ = dirX;

    let minA = Infinity;
    let maxA = -Infinity;
    let minB = Infinity;
    let maxB = -Infinity;
    for (const p of poly) {
      const da = (p.x - c.x) * dirX + (p.z - c.z) * dirZ;
      const db = (p.x - c.x) * normX + (p.z - c.z) * normZ;
      if (da < minA) minA = da;
      if (da > maxA) maxA = da;
      if (db < minB) minB = db;
      if (db > maxB) maxB = db;
    }

    const spanA = maxA - minA;
    const spanB = maxB - minB;
    if (spanA < 34 || spanB < 32) return [poly];

    const cutAlongDir = spanB >= 36;
    const nX = cutAlongDir ? normX : dirX;
    const nZ = cutAlongDir ? normZ : dirZ;
    const tX = cutAlongDir ? dirX : -normX;
    const tZ = cutAlongDir ? dirZ : -normZ;

    const offsetShift = ((seed % 5) - 2) * 2.4;
    const cutOriginX = c.x + nX * offsetShift;
    const cutOriginZ = c.z + nZ * offsetShift;
    const alleyHalfW = 2.85;

    const sub1 = clipPolyHalfPlane(poly, cutOriginX + nX * alleyHalfW, cutOriginZ + nZ * alleyHalfW, nX, nZ);
    const sub2 = clipPolyHalfPlane(poly, cutOriginX - nX * alleyHalfW, cutOriginZ - nZ * alleyHalfW, -nX, -nZ);
    if (polySignedArea(sub1) < 260 || polySignedArea(sub2) < 260) return [poly];

    this.renderAlleyCorridor(poly, cutOriginX, cutOriginZ, tX, tZ, nX, nZ, alleyHalfW * 2, baseY, seed);

    if (area > 6000 && Math.max(spanA, spanB) > 58) {
      const sub1Area = polySignedArea(sub1);
      const targetSub = sub1Area > polySignedArea(sub2) ? sub1 : sub2;
      const otherSub = targetSub === sub1 ? sub2 : sub1;
      const tc = polyCentroid(targetSub);
      const subHalfW = 2.6;
      const branchA = clipPolyHalfPlane(targetSub, tc.x + tX * subHalfW, tc.z + tZ * subHalfW, tX, tZ);
      const branchB = clipPolyHalfPlane(targetSub, tc.x - tX * subHalfW, tc.z - tZ * subHalfW, -tX, -tZ);
      if (polySignedArea(branchA) > 240 && polySignedArea(branchB) > 240) {
        this.renderAlleyCorridor(targetSub, tc.x, tc.z, nX, nZ, tX, tZ, subHalfW * 2, baseY, seed + 19);
        return [otherSub, branchA, branchB];
      }
    }

    return [sub1, sub2];
  }

  renderAlleyCorridor(parentPoly, ox, oz, dirX, dirZ, normX, normZ, width, baseY, seed) {
    const hw = width * 0.5 - 0.04;
    // Recorta a faixa exata do beco dentro do quarteirão (zero sobreposição com as ruas adjacentes!)
    const stripA = clipPolyHalfPlane(parentPoly, ox - normX * hw, oz - normZ * hw, normX, normZ);
    const alleyPoly = clipPolyHalfPlane(stripA, ox + normX * hw, oz + normZ * hw, -normX, -normZ);
    if (polySignedArea(alleyPoly) < 20) return;

    this.createWorldUVPolygonMesh(alleyPoly, this.materials.alleyAsphalt, baseY + this.roadHeights.straightRoad, 6.0, {
      roadType: 'alley'
    });

    let tMin = Infinity;
    let tMax = -Infinity;
    for (const p of alleyPoly) {
      const s = (p.x - ox) * dirX + (p.z - oz) * dirZ;
      if (s < tMin) tMin = s;
      if (s > tMax) tMax = s;
    }
    if (!Number.isFinite(tMin) || tMax - tMin < 8) return;

    const x1 = ox + dirX * tMin;
    const z1 = oz + dirZ * tMin;
    const x2 = ox + dirX * tMax;
    const z2 = oz + dirZ * tMax;
    this.alleys.push({ x1, z1, x2, z2, width, y: baseY });
    this.registerRoadSegmentRecord(x1, z1, x2, z2, width, 'alley', baseY);

    const len = tMax - tMin;
    const yaw = -Math.atan2(dirZ, dirX);
    const numProps = Math.min(4, Math.floor(len / 16));
    const roadTop = baseY + this.roadHeights.straightRoad;
    for (let i = 0; i < numProps; i++) {
      const t = tMin + 6 + (i + 0.4) * ((len - 10) / Math.max(1, numProps));
      const side = (seed + i) % 2 === 0 ? 1 : -1;
      const px = ox + dirX * t + normX * side * (width * 0.5 - 0.62);
      const pz = oz + dirZ * t + normZ * side * (width * 0.5 - 0.62);
      if (this.isInKeepoutZone(px, pz, 1.5, baseY)) continue;
      const isDumpster = i % 2 === 0;
      const col = isDumpster ? ((seed + i) % 3 === 0 ? 0x1e5631 : 0x1d4e89) : 0x8f653b;
      this.instancer.add(
        'alleyProp',
        px,
        roadTop + (isDumpster ? 0.62 : 0.42),
        pz,
        isDumpster ? 2.1 : 1.1,
        isDumpster ? 1.24 : 0.84,
        1.05,
        yaw,
        col
      );
    }
  }

  sliceSubPolyIntoLots(subPoly, targetU, targetV, seed) {
    const area = polySignedArea(subPoly);
    if (area < targetU * targetV * 1.15) return [subPoly];

    const c = polyCentroid(subPoly);
    const ang = this.getDominantEdgeAngle(subPoly);
    const uX = Math.cos(ang);
    const uZ = Math.sin(ang);
    const vX = -uZ;
    const vZ = uX;

    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of subPoly) {
      const u = (p.x - c.x) * uX + (p.z - c.z) * uZ;
      const v = (p.x - c.x) * vX + (p.z - c.z) * vZ;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }

    let strips = [subPoly];
    if (maxV - minV > targetV * 1.85) {
      const splitV = (minV + maxV) * 0.5 + ((seed % 5) - 2) * 1.2;
      const sx = c.x + vX * splitV;
      const sz = c.z + vZ * splitV;
      const s1 = clipPolyHalfPlane(subPoly, sx, sz, vX, vZ);
      const s2 = clipPolyHalfPlane(subPoly, sx, sz, -vX, -vZ);
      if (polySignedArea(s1) > 140 && polySignedArea(s2) > 140) {
        strips = [s1, s2];
      }
    }

    const lots = [];
    const widthFactors = [0.78, 1.18, 0.92, 1.28, 0.85, 1.1];
    let wfIdx = seed % widthFactors.length;

    for (const strip of strips) {
      let curPoly = strip;
      let curU = minU;
      let safety = 0;
      while (maxU - curU > targetU * 1.55 && safety++ < 12) {
        const wStep = targetU * widthFactors[wfIdx % widthFactors.length];
        wfIdx++;
        const nextU = curU + wStep;
        if (maxU - nextU < targetU * 0.72) break;

        const px = c.x + uX * nextU;
        const pz = c.z + uZ * nextU;
        const leftLot = clipPolyHalfPlane(curPoly, px, pz, -uX, -uZ);
        const remPoly = clipPolyHalfPlane(curPoly, px, pz, uX, uZ);
        if (polySignedArea(leftLot) > 110) lots.push(leftLot);
        curPoly = remPoly;
        curU = nextU;
        if (polySignedArea(curPoly) < 110) break;
      }
      if (polySignedArea(curPoly) > 110) lots.push(curPoly);
    }

    return lots;
  }

  buildPolygonPark(curbPoly, innerPoly, baseY, seed) {
    // Passeio perimetral 3D a baseY + 0.15m!
    const swTop = this.createExtrudedSidewalkPoly(curbPoly, baseY) || (baseY + this.roadHeights.sidewalk);
    const innerGrass = insetPolygon(innerPoly, 1.2);
    const grassPoly = polySignedArea(innerGrass) > 120 ? innerGrass : innerPoly;
    this.createPolygonSurfaceMesh(grassPoly, this.materials.parkGrass, swTop + 0.012, 16);

    const center = polyCentroid(grassPoly);
    const area = polySignedArea(innerPoly);

    const plazaR = Math.min(9.5, Math.max(4.8, Math.sqrt(area) * 0.13));
    const centralDisk = new THREE.Mesh(new THREE.CircleGeometry(plazaR, 20), this.materials.parkPath);
    centralDisk.rotation.x = -Math.PI / 2;
    centralDisk.position.set(center.x, swTop + 0.024, center.z);
    centralDisk.receiveShadow = true;
    this.scene.add(centralDisk);

    const walkwaySegs = [];
    const stepEdge = Math.max(1, Math.floor(grassPoly.length / 4));
    for (let i = 0; i < grassPoly.length; i += stepEdge) {
      const a = grassPoly[i];
      const b = grassPoly[(i + 1) % grassPoly.length];
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const dx = center.x - mx;
      const dz = center.z - mz;
      const len = Math.hypot(dx, dz);
      if (len > 3) {
        const pathMesh = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.5), this.materials.parkPath);
        pathMesh.rotation.order = 'YXZ';
        pathMesh.rotation.y = -Math.atan2(dz, dx);
        pathMesh.rotation.x = -Math.PI / 2;
        pathMesh.position.set((mx + center.x) * 0.5, swTop + 0.022, (mz + center.z) * 0.5);
        pathMesh.receiveShadow = true;
        this.scene.add(pathMesh);
        walkwaySegs.push({ x1: mx, z1: mz, x2: center.x, z2: center.z });
      }
    }

    if (seed % 2 === 0) {
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 0.85, 14), this.materials.limestone);
      basin.position.set(center.x, swTop + 0.42, center.z);
      const water = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 2.2, 0.9, 14),
        new THREE.MeshStandardMaterial({ color: 0x268ab5, roughness: 0.18 })
      );
      water.position.set(center.x, swTop + 0.45, center.z);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 2.4, 10), this.materials.limestone);
      spout.position.set(center.x, swTop + 1.2, center.z);
      this.scene.add(basin, water, spout);
      this.addBoxCollider(center.x - 2.9, center.x + 2.9, center.z - 2.9, center.z + 2.9, swTop + 2.6, 'Fonte Jardim', baseY);
    } else {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 2.4), this.materials.limestone);
      ped.position.set(center.x, swTop + 0.7, center.z);
      const sculp = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.45, 0),
        new THREE.MeshStandardMaterial({ color: 0xc98a2c, metalness: 0.75, roughness: 0.25 })
      );
      sculp.position.set(center.x, swTop + 2.55, center.z);
      this.scene.add(ped, sculp);
      this.addBoxCollider(center.x - 1.5, center.x + 1.5, center.z - 1.5, center.z + 1.5, swTop + 3.8, 'Escultura', baseY);
    }

    for (let b = 0; b < 4; b++) {
      const ang = (b * Math.PI) / 2 + 0.4;
      const bx = center.x + Math.cos(ang) * (plazaR - 1.1);
      const bz = center.z + Math.sin(ang) * (plazaR - 1.1);
      this.instancer.add('bench', bx, swTop + 0.28, bz, 1.9, 0.52, 0.65, -ang + Math.PI * 0.5);
    }
    this.addStreetLamp(center.x + plazaR * 0.75, center.z, false, swTop);

    const palette = [0x346b2c, 0x2b5c26, 0x457d38, 0x7b4bb3];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of grassPoly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    const targetTrees = Math.min(22, Math.max(7, Math.round(area / 320)));
    let placed = 0;
    for (let att = 0; att < targetTrees * 6 && placed < targetTrees; att++) {
      const tx = minX + 3 + this.rng() * Math.max(2, maxX - minX - 6);
      const tz = minZ + 3 + this.rng() * Math.max(2, maxZ - minZ - 6);
      if (!pointInPoly(tx, tz, grassPoly)) continue;
      if (Math.hypot(tx - center.x, tz - center.z) < plazaR + 2.2) continue;
      if (walkwaySegs.some((w) => distToSeg2D(tx, tz, w.x1, w.z1, w.x2, w.z2) < 2.6)) continue;

      const sc = 0.85 + this.rng() * 0.48;
      const col = palette[(seed + placed) % palette.length];
      this.addInstancedTree(tx, swTop, tz, sc, col);
      placed++;
    }

    this.parks.push({ poly: innerPoly, center, walkways: walkwaySegs, y: baseY });
    this.pedPlazas.push({ poly: curbPoly, minX, maxX, minZ, maxZ, y: baseY });
  }

  buildSkyscraperLot(lotPoly, origBlockPoly, baseY, seed, swTop) {
    const innerLot = insetPolygon(lotPoly, 2.2);
    if (polySignedArea(innerLot) > 80) {
      this.createPolygonSurfaceMesh(innerLot, this.materials.plazaGranite, swTop + 0.012, 10);
    }
    const domYaw = -this.getDominantEdgeAngle(lotPoly);
    const yaw = this.findStreetAlignedYaw(lotPoly, origBlockPoly, domYaw);
    const fit = this.fitOrientedRectInPoly(lotPoly, yaw, 2.8, baseY);
    if (!fit || fit.w < 9.5 || fit.d < 9.5) return;

    const { cx, cz, w, d } = fit;
    const mat = this.materials.skyscrapers[seed % this.materials.skyscrapers.length];
    const totalH = 40 + ((seed * 13) % 7) * 8.5 + this.rng() * 6;

    const podiumH = 8.0 + (seed % 3) * 1.4;
    const podium = new THREE.Mesh(this.unitBox, this.materials.podiumDark);
    podium.scale.set(w, podiumH, d);
    podium.position.set(cx, swTop + podiumH * 0.5, cz);
    podium.rotation.y = yaw;
    podium.castShadow = true;
    podium.receiveShadow = true;
    this.scene.add(podium);
    this.instancer.add('contactShadow', cx, swTop + 0.018, cz, w + 2.8, 1, d + 2.8, yaw);
    this.addParapetRim(cx, cz, swTop + podiumH, w, d, yaw, 0.55, 0.38, 0x9aa4b2);

    const sb1 = 0.78 + (seed % 3) * 0.05;
    const w1 = Math.max(8.5, w * sb1);
    const d1 = Math.max(8.5, d * sb1);
    const shaft1Top = totalH * (seed % 3 === 0 ? 1.0 : 0.74);
    const shaft1H = shaft1Top - podiumH;

    const tower1 = new THREE.Mesh(this.unitBox, mat);
    tower1.scale.set(w1, shaft1H, d1);
    tower1.position.set(cx, swTop + podiumH + shaft1H * 0.5, cz);
    tower1.rotation.y = yaw;
    tower1.castShadow = true;
    tower1.receiveShadow = true;
    this.scene.add(tower1);

    let topW = w1;
    let topD = d1;
    let topY = swTop + shaft1Top;

    if (shaft1Top < totalH - 3) {
      this.addParapetRim(cx, cz, swTop + shaft1Top, w1, d1, yaw, 0.65, 0.38, 0x8b95a5);
      topW = Math.max(7.2, w1 * 0.76);
      topD = Math.max(7.2, d1 * 0.76);
      const shaft2H = totalH - shaft1Top;
      const tower2 = new THREE.Mesh(this.unitBox, mat);
      tower2.scale.set(topW, shaft2H, topD);
      tower2.position.set(cx, swTop + shaft1Top + shaft2H * 0.5, cz);
      tower2.rotation.y = yaw;
      tower2.castShadow = true;
      tower2.receiveShadow = true;
      this.scene.add(tower2);
      topY = swTop + totalH;
    }

    const crown = new THREE.Mesh(this.unitBox, this.materials.crownGlow);
    crown.scale.set(topW + 0.22, 0.75, topD + 0.22);
    crown.position.set(cx, topY - 0.55, cz);
    crown.rotation.y = yaw;
    this.scene.add(crown);

    const hasHelipad = topW >= 12.5 && topD >= 12.5 && totalH >= 52 && seed % 3 !== 2;
    this.addRooftopEquipment(cx, cz, topY, topW, topD, yaw, seed, {
      skyscraper: true,
      helipad: hasHelipad
    });

    this.addOBBCollider(cx, cz, w, d, yaw, topY + (hasHelipad ? 0.5 : 1.0), 'Arranha-Céus Downtown', baseY, true);
    const mapPalette = ['#4b6cb7', '#3b5278', '#527988', '#606c88'];
    this.buildings.push({
      x: cx,
      z: cz,
      w,
      d,
      yaw,
      helipad: hasHelipad,
      district: 'downtown',
      color: mapPalette[seed % mapPalette.length]
    });
  }

  buildCommercialLot(lotPoly, origBlockPoly, baseY, seed, swTop) {
    const domYaw = -this.getDominantEdgeAngle(lotPoly);
    const yaw = this.findStreetAlignedYaw(lotPoly, origBlockPoly, domYaw);
    const fit = this.fitOrientedRectInPoly(lotPoly, yaw, 2.1, baseY);
    if (!fit || fit.w < 6.5 || fit.d < 6.5) return;

    const { cx, cz, w, d } = fit;
    const floors = 4 + ((seed * 5) % 5);
    const totalH = floors * 3.45 + (seed % 3) * 0.6;
    const mat = this.materials.facades[seed % this.materials.facades.length];

    const hasUpperSetback = floors >= 6 && seed % 2 === 0 && d >= 10.5;
    const mainH = hasUpperSetback ? totalH - 4.2 : totalH;

    const body = new THREE.Mesh(this.unitBox, mat);
    body.scale.set(w, mainH, d);
    body.position.set(cx, swTop + mainH * 0.5, cz);
    body.rotation.y = yaw;
    body.castShadow = true;
    body.receiveShadow = true;
    this.scene.add(body);
    this.instancer.add('contactShadow', cx, swTop + 0.018, cz, w + 2.2, 1, d + 2.2, yaw);

    const awMat = this.materials.awnings[seed % this.materials.awnings.length];
    const awPos = this.localToWorld(cx, cz, yaw, 0, -(d * 0.5 + 0.85));
    if (!this.isInKeepoutZone(awPos.x, awPos.z, 0.2, baseY)) {
      const awning = new THREE.Mesh(this.unitBox, awMat);
      awning.scale.set(w * 0.76, 0.3, 1.75);
      awning.position.set(awPos.x, swTop + 3.55, awPos.z);
      awning.rotation.y = yaw;
      this.scene.add(awning);
    }

    let roofW = w;
    let roofD = d;
    let roofCx = cx;
    let roofCz = cz;
    let topY = swTop + mainH;

    if (hasUpperSetback) {
      this.addParapetRim(cx, cz, swTop + mainH, w, d, yaw, 0.62, 0.35, 0xdad4c6);
      roofW = w * 0.86;
      roofD = d - 2.4;
      const sbCenter = this.localToWorld(cx, cz, yaw, 0, 1.1);
      roofCx = sbCenter.x;
      roofCz = sbCenter.z;
      const sbMesh = new THREE.Mesh(this.unitBox, mat);
      sbMesh.scale.set(roofW, 4.2, roofD);
      sbMesh.position.set(roofCx, swTop + mainH + 2.1, roofCz);
      sbMesh.rotation.y = yaw;
      sbMesh.castShadow = true;
      this.scene.add(sbMesh);
      topY = swTop + totalH;
    }

    const useFlatRoof = floors >= 6 || seed % 3 !== 0;
    if (useFlatRoof) {
      const cap = new THREE.Mesh(this.unitBox, this.materials.flatRoof);
      cap.scale.set(roofW - 0.2, 0.25, roofD - 0.2);
      cap.position.set(roofCx, topY + 0.1, roofCz);
      cap.rotation.y = yaw;
      this.scene.add(cap);
      this.addRooftopEquipment(roofCx, roofCz, topY + 0.2, roofW, roofD, yaw, seed);
    } else {
      const tileRoof = new THREE.Mesh(this.unitBox, this.materials.roof);
      tileRoof.scale.set(roofW + 0.35, 1.35, roofD + 0.35);
      tileRoof.position.set(roofCx, topY + 0.68, roofCz);
      tileRoof.rotation.y = yaw;
      this.scene.add(tileRoof);
      const cp = this.localToWorld(roofCx, roofCz, yaw, roofW * 0.22, roofD * 0.15);
      this.instancer.add('acBody', cp.x, topY + 1.7, cp.z, 1.1, 0.9, 1.0, yaw, 0xc9c2b4);
    }

    this.addOBBCollider(cx, cz, w, d, yaw, topY + 1.2, 'Edifício Comercial', baseY, true);
    const commColors = ['#c47e5a', '#d19858', '#8aa3b8', '#b87664', '#98a892'];
    this.buildings.push({
      x: cx,
      z: cz,
      w,
      d,
      yaw,
      district: 'commercial',
      color: commColors[seed % commColors.length]
    });
  }

  buildResidentialLot(lotPoly, origBlockPoly, baseY, seed, swTop) {
    const gardenPoly = insetPolygon(lotPoly, 2.1);
    if (polySignedArea(gardenPoly) > 70) {
      this.createPolygonSurfaceMesh(gardenPoly, this.materials.parkGrass, swTop + 0.012, 14);
    }

    const domYaw = -this.getDominantEdgeAngle(lotPoly);
    const yaw = this.findStreetAlignedYaw(lotPoly, origBlockPoly, domYaw);
    const fit = this.fitOrientedRectInPoly(lotPoly, yaw, 3.6, baseY);
    if (!fit || fit.w < 6.0 || fit.d < 6.0) return;

    const hw = Math.min(14.5, fit.w * (0.72 + (seed % 3) * 0.08));
    const hd = Math.min(12.5, fit.d * (0.68 + ((seed + 1) % 3) * 0.08));
    const { cx, cz } = fit;
    const h = 4.8 + (seed % 3) * 2.4;
    const mat = this.materials.residential[seed % this.materials.residential.length];

    const house = new THREE.Mesh(this.unitBox, mat);
    house.scale.set(hw, h, hd);
    house.position.set(cx, swTop + h * 0.5, cz);
    house.rotation.y = yaw;
    house.castShadow = true;
    house.receiveShadow = true;
    this.scene.add(house);
    this.instancer.add('contactShadow', cx, swTop + 0.018, cz, hw + 2.0, 1, hd + 2.0, yaw);

    if (fit.w > hw + 4.2 && seed % 2 === 0) {
      const garPos = this.localToWorld(cx, cz, yaw, hw * 0.5 + 1.8, hd * 0.12);
      const gar = new THREE.Mesh(this.unitBox, this.materials.limestone);
      gar.scale.set(3.8, 3.2, hd * 0.65);
      gar.position.set(garPos.x, swTop + 1.6, garPos.z);
      gar.rotation.y = yaw;
      gar.castShadow = true;
      this.scene.add(gar);
    }

    if (seed % 3 !== 0) {
      const roof = new THREE.Mesh(this.unitBox, this.materials.roof);
      roof.scale.set(hw + 0.6, 1.25, hd + 0.6);
      roof.position.set(cx, swTop + h + 0.62, cz);
      roof.rotation.y = yaw;
      this.scene.add(roof);
    } else {
      this.addRooftopEquipment(cx, cz, swTop + h, hw, hd, yaw, seed, { rimColor: 0xe6e1d6 });
    }

    const fencePos = this.localToWorld(cx, cz, yaw, -hw * 0.22, -(fit.d * 0.5 + 1.4));
    if (pointInPoly(fencePos.x, fencePos.z, lotPoly)) {
      this.instancer.add('parapet', fencePos.x, swTop + 0.45, fencePos.z, hw * 0.65, 0.9, 0.32, yaw, 0xe3ddd0);
    }
    const treePos = this.localToWorld(cx, cz, yaw, -fit.w * 0.36, fit.d * 0.34);
    if (pointInPoly(treePos.x, treePos.z, lotPoly)) {
      this.addInstancedTree(treePos.x, swTop, treePos.z, 0.78, seed % 4 === 0 ? 0x7b4bb3 : 0x3b7332);
    }

    this.addOBBCollider(cx, cz, hw, hd, yaw, swTop + h + 1.2, 'Moradia Residencial', baseY);
    this.buildings.push({
      x: cx,
      z: cz,
      w: hw,
      d: hd,
      yaw,
      district: 'residential',
      color: '#d8be98'
    });
  }

  buildIndustrialLot(lotPoly, origBlockPoly, baseY, seed, swTop) {
    const yardPoly = insetPolygon(lotPoly, 2.2);
    if (polySignedArea(yardPoly) > 80) {
      this.createPolygonSurfaceMesh(yardPoly, this.materials.yardConcrete, swTop + 0.012, 16);
    }

    const domYaw = -this.getDominantEdgeAngle(lotPoly);
    const yaw = this.findStreetAlignedYaw(lotPoly, origBlockPoly, domYaw);
    const fit = this.fitOrientedRectInPoly(lotPoly, yaw, 3.2, baseY);
    if (!fit || fit.w < 10 || fit.d < 9) return;

    const whW = Math.min(34, fit.w * 0.84);
    const whD = Math.min(22, fit.d * 0.62);
    const shiftBack = (fit.d - whD) * 0.35;
    const whPos = this.localToWorld(fit.cx, fit.cz, yaw, 0, shiftBack);
    const h = 7.4 + (seed % 4) * 1.65;
    const mat = this.materials.industrial[seed % this.materials.industrial.length];

    const warehouse = new THREE.Mesh(this.unitBox, mat);
    warehouse.scale.set(whW, h, whD);
    warehouse.position.set(whPos.x, swTop + h * 0.5, whPos.z);
    warehouse.rotation.y = yaw;
    warehouse.castShadow = true;
    warehouse.receiveShadow = true;
    this.scene.add(warehouse);
    this.instancer.add('contactShadow', whPos.x, swTop + 0.018, whPos.z, whW + 2.6, 1, whD + 2.6, yaw);

    const flatCap = new THREE.Mesh(this.unitBox, this.materials.flatRoof);
    flatCap.scale.set(whW - 0.2, 0.25, whD - 0.2);
    flatCap.position.set(whPos.x, swTop + h + 0.1, whPos.z);
    flatCap.rotation.y = yaw;
    this.scene.add(flatCap);

    this.addRooftopEquipment(whPos.x, whPos.z, swTop + h + 0.2, whW, whD, yaw, seed, {
      industrial: true,
      rimColor: 0x555b66
    });

    if (seed % 2 === 0 && fit.w > whW + 4) {
      const stackPos = this.localToWorld(whPos.x, whPos.z, yaw, whW * 0.5 + 1.8, 0);
      if (pointInPoly(stackPos.x, stackPos.z, lotPoly)) {
        const stackH = 19 + (seed % 8);
        const stack = new THREE.Mesh(
          new THREE.CylinderGeometry(0.75, 1.25, stackH, 10),
          new THREE.MeshStandardMaterial({ color: 0x8f4638, roughness: 0.85 })
        );
        stack.position.set(stackPos.x, swTop + stackH * 0.5, stackPos.z);
        stack.castShadow = true;
        this.scene.add(stack);
        this.addBoxCollider(stackPos.x - 1.3, stackPos.x + 1.3, stackPos.z - 1.3, stackPos.z + 1.3, swTop + stackH, 'Chaminé', baseY);
      }
    }

    if (fit.d - whD > 7.5) {
      const contPos = this.localToWorld(fit.cx, fit.cz, yaw, -whW * 0.26, -fit.d * 0.32);
      if (pointInPoly(contPos.x, contPos.z, lotPoly) && !this.isInKeepoutZone(contPos.x, contPos.z, 4, baseY)) {
        const contCols = [0xb82929, 0x1e5aa8, 0x2e7d32, 0xd48822];
        this.instancer.add('alleyProp', contPos.x, swTop + 1.45, contPos.z, 7.2, 2.9, 2.6, yaw, contCols[seed % 4]);
        this.addOBBCollider(contPos.x, contPos.z, 7.2, 2.6, yaw, swTop + 3.0, 'Contentor', baseY);
      }
    }

    this.addOBBCollider(whPos.x, whPos.z, whW, whD, yaw, swTop + h + 1.2, 'Armazém Industrial', baseY, true);
    this.buildings.push({
      x: whPos.x,
      z: whPos.z,
      w: whW,
      d: whD,
      yaw,
      district: 'industrial',
      color: '#767b85'
    });
  }

  buildUrbanDistrictsAndBlocks() {
    const allBlocks = [];
    for (const f of this.northGraph.faces) {
      const dist = this.classifyBlockDistrict(f, 0);
      if (dist !== 'RESERVED') allBlocks.push({ ...f, y: 0, district: dist });
    }
    for (const f of this.southGraph.faces) {
      const dist = this.classifyBlockDistrict(f, 10);
      if (dist !== 'RESERVED') allBlocks.push({ ...f, y: 10, district: dist });
    }

    const targetParks = Math.max(5, Math.round(allBlocks.length * 0.135));
    const chosenCenters = [];
    let parksCount = 0;

    for (let i = 0; i < allBlocks.length && parksCount < targetParks; i++) {
      const b = allBlocks[i];
      if (b.district === 'industrial' || b.area < 1850 || b.area > 9600) continue;
      const { x, z } = b.center;
      if (b.y === 0 && Math.abs(x) < 60 && z > -60 && z < 205) continue;
      if (chosenCenters.some((c) => Math.hypot(c.x - x, c.z - z) < 138)) continue;

      b.district = 'park';
      chosenCenters.push({ x, z });
      parksCount++;
    }

    this.urbanBlocks = allBlocks;

    allBlocks.forEach((block, idx) => {
      const seed = 101 + idx * 17;
      if (block.district === 'park') {
        this.buildPolygonPark(block.curbPoly, block.poly, block.y, seed);
        return;
      }

      // Corta becos transitáveis no polígono de passeio (curbPoly) e eleva cada sub-quarteirão a Y = baseY + 0.15!
      const subPolys = this.carveBlockAlleys(block.curbPoly, block.area, block.y, seed, block.district);

      subPolys.forEach((subP, sIdx) => {
        const swTop = this.createExtrudedSidewalkPoly(subP, block.y) || (block.y + this.roadHeights.sidewalk);
        const subSeed = seed + sIdx * 11;
        if (block.district === 'downtown') {
          const lots = this.sliceSubPolyIntoLots(subP, 28, 28, subSeed);
          lots.forEach((lot, lIdx) => this.buildSkyscraperLot(lot, subP, block.y, subSeed + lIdx * 7, swTop));
        } else if (block.district === 'commercial') {
          const lots = this.sliceSubPolyIntoLots(subP, 17.5, 17.5, subSeed);
          lots.forEach((lot, lIdx) => this.buildCommercialLot(lot, subP, block.y, subSeed + lIdx * 5, swTop));
        } else if (block.district === 'residential') {
          const lots = this.sliceSubPolyIntoLots(subP, 22, 22, subSeed);
          lots.forEach((lot, lIdx) => this.buildResidentialLot(lot, subP, block.y, subSeed + lIdx * 7, swTop));
        } else if (block.district === 'industrial') {
          const lots = this.sliceSubPolyIntoLots(subP, 38, 30, subSeed);
          lots.forEach((lot, lIdx) => this.buildIndustrialLot(lot, subP, block.y, subSeed + lIdx * 9, swTop));
        }
      });
    });
  }

  // ==========================================================================
  // PRAÇAS MONUMENTAIS, PONTE 25 DE ABRIL, MARGEM SUL E LOCAIS INTERATIVOS
  // ==========================================================================
  buildPracaDoComercioAndArco() {
    const yellow = this.materials.pombalYellow;
    const roof = this.materials.roof;
    const arcadeDark = new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.9 });

    for (const sx of [-62, 62]) {
      const wing = new THREE.Mesh(this.unitBox, yellow);
      wing.scale.set(14, 15, 58);
      wing.position.set(sx, 7.5, 163);
      wing.castShadow = true;
      wing.receiveShadow = true;
      this.scene.add(wing);

      const cornice = new THREE.Mesh(this.unitBox, this.materials.limestone);
      cornice.scale.set(14.7, 0.65, 58.6);
      cornice.position.set(sx, 14.9, 163);
      this.scene.add(cornice);

      const wingRoof = new THREE.Mesh(this.unitBox, roof);
      wingRoof.scale.set(14.5, 1.4, 58.5);
      wingRoof.position.set(sx, 15.85, 163);
      this.scene.add(wingRoof);

      // Arcadas Pombalinas no piso térreo viradas para o Terreiro do Paço
      const innerX = sx < 0 ? sx + 7.05 : sx - 7.05;
      for (let az = 139; az <= 175; az += 6) {
        const bay = new THREE.Mesh(this.unitBox, arcadeDark);
        bay.scale.set(0.32, 4.6, 3.6);
        bay.position.set(innerX, 2.3, az);
        this.scene.add(bay);
        this.instancer.add('urbanProp', innerX + (sx < 0 ? 0.12 : -0.12), 2.5, az - 2.9, 0.55, 5.0, 0.65, 0, 0xe3ddd0);
      }

      const tower = new THREE.Mesh(this.unitBox, yellow);
      tower.scale.set(16, 21, 16);
      tower.position.set(sx, 10.5, 185);
      tower.castShadow = true;
      this.scene.add(tower);

      const towerCornice = new THREE.Mesh(this.unitBox, this.materials.limestone);
      towerCornice.scale.set(16.8, 0.75, 16.8);
      towerCornice.position.set(sx, 20.9, 185);
      this.scene.add(towerCornice);

      const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(11.5, 5.5, 4), roof);
      towerRoof.rotation.y = Math.PI / 4;
      towerRoof.position.set(sx, 23.9, 185);
      this.scene.add(towerRoof);

      this.addBoxCollider(sx - 8, sx + 8, 130, 193, 22, 'Praça do Comércio');
      this.buildings.push({ x: sx, z: 162, w: 16, d: 63, yaw: 0, color: '#e6b94c' });
    }

    for (const nx of [-37, 37]) {
      const nWing = new THREE.Mesh(this.unitBox, yellow);
      nWing.scale.set(44, 15, 12);
      nWing.position.set(nx, 7.5, 135);
      nWing.castShadow = true;
      this.scene.add(nWing);
      const nCornice = new THREE.Mesh(this.unitBox, this.materials.limestone);
      nCornice.scale.set(44.5, 0.65, 12.6);
      nCornice.position.set(nx, 14.9, 135);
      this.scene.add(nCornice);
      const nRoof = new THREE.Mesh(this.unitBox, roof);
      nRoof.scale.set(44.4, 1.4, 12.4);
      nRoof.position.set(nx, 15.85, 135);
      this.scene.add(nRoof);
      for (let ax = nx - 18; ax <= nx + 18; ax += 6) {
        const bay = new THREE.Mesh(this.unitBox, arcadeDark);
        bay.scale.set(3.6, 4.6, 0.32);
        bay.position.set(ax, 2.3, 141.05);
        this.scene.add(bay);
        this.instancer.add('urbanProp', ax - 2.9, 2.5, 141.15, 0.65, 5.0, 0.55, 0, 0xe3ddd0);
      }
      this.addBoxCollider(nx - 22, nx + 22, 129, 141, 17);
      this.buildings.push({ x: nx, z: 135, w: 44, d: 12, yaw: 0, color: '#e6b94c' });
    }

    // Arco da Rua Augusta detalhado (vão central x ∈ [-7.6, 7.6] livre até Y = 16.5m!)
    const archLeft = new THREE.Mesh(new THREE.BoxGeometry(5.6, 22, 11), this.materials.limestone);
    archLeft.position.set(-10.5, 11, 135);
    archLeft.castShadow = true;
    const archRight = new THREE.Mesh(new THREE.BoxGeometry(5.6, 22, 11), this.materials.limestone);
    archRight.position.set(10.5, 11, 135);
    archRight.castShadow = true;
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(27.5, 9.2, 11.6), this.materials.limestone);
    archTop.position.set(0, 22.1, 135);
    archTop.castShadow = true;
    const archEntab = new THREE.Mesh(new THREE.BoxGeometry(28.8, 1.1, 12.8), this.materials.limestone);
    archEntab.position.set(0, 26.8, 135);
    const archCrown = new THREE.Mesh(new THREE.BoxGeometry(11.5, 5.2, 6.2), this.materials.limestone);
    archCrown.position.set(0, 29.6, 135);
    this.scene.add(archLeft, archRight, archTop, archEntab, archCrown);

    // Abóbada de volta perfeita no vão do Arco (mantendo centro x ∈ [-7.6, 7.6] livre!)
    for (let s = 0; s < 5; s++) {
      const ang = (s / 4) * Math.PI;
      const vx = Math.cos(ang) * 7.5;
      const vy = 15.2 + Math.sin(ang) * 2.5;
      const voussoir = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 11.1), this.materials.limestone);
      voussoir.position.set(vx, vy, 135);
      voussoir.rotation.z = ang - Math.PI * 0.5;
      this.scene.add(voussoir);
    }
    // 6 Colunas clássicas embebidas nas faces Sul e Norte + relógio + estátuas alegóricas no topo
    for (const faceZ of [140.7, 129.3]) {
      for (const cx of [-12.2, -9.2, 9.2, 12.2]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 15.5, 10), this.materials.limestone);
        col.position.set(cx, 9.5, faceZ);
        this.scene.add(col);
      }
    }
    const clockFace = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 0.35, 16),
      new THREE.MeshStandardMaterial({ color: 0xf8f5eb, emissive: 0xffe4a0, emissiveIntensity: 0.45 })
    );
    clockFace.rotation.x = Math.PI / 2;
    clockFace.position.set(0, 21.8, 140.95);
    this.scene.add(clockFace);
    for (const [sx, sy, sh] of [[0, 34.0, 3.6], [-3.4, 33.0, 2.4], [3.4, 33.0, 2.4]]) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, sh, 8), this.materials.limestone);
      st.position.set(sx, sy, 135);
      this.scene.add(st);
    }
    this.addBoxCollider(-13.5, -7.8, 129.5, 140.5, 24);
    this.addBoxCollider(7.8, 13.5, 129.5, 140.5, 24);

    // Estátua Equestre de D. José I refinada
    const pedBase = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.2, 7.2), this.materials.limestone);
    pedBase.position.set(0, 0.6, 162);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(5.2, 5.6, 5.2), this.materials.limestone);
    ped.position.set(0, 3.9, 162);
    ped.castShadow = true;
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x386a58, metalness: 0.68, roughness: 0.36 });
    const horse = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 4.4), bronzeMat);
    horse.position.set(0, 8.2, 162);
    const rider = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 2.4, 8), bronzeMat);
    rider.position.set(0, 10.1, 162.1);
    const horseHead = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.3, 1.1), bronzeMat);
    horseHead.position.set(0, 9.6, 164.1);
    horseHead.rotation.x = 0.3;
    this.scene.add(pedBase, ped, horse, rider, horseHead);
    this.addBoxCollider(-3.2, 3.2, 158.8, 165.2, 11);

    // Cais das Colunas: escadaria em mármore a descer para o Rio Tejo + colunas esculpidas
    for (let st = 0; st < 6; st++) {
      const stepW = 15.5 + st * 0.4;
      const step = new THREE.Mesh(new THREE.BoxGeometry(stepW, 0.32, 1.45), this.materials.limestone);
      step.position.set(0, 0.1 - st * 0.22, 220.8 + st * 1.18);
      step.receiveShadow = true;
      this.scene.add(step);
    }
    for (const cx of [-6.5, 6.5]) {
      const colPed = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.4, 2.1), this.materials.limestone);
      colPed.position.set(cx, 0.2, 224.2);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.78, 6.2, 14), this.materials.limestone);
      col.position.set(cx, 4.3, 224.2);
      col.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.55, 1.65), this.materials.limestone);
      cap.position.set(cx, 7.6, 224.2);
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 10), this.materials.limestone);
      sphere.position.set(cx, 8.35, 224.2);
      this.scene.add(colPed, col, cap, sphere);
    }

    // 2 Pontões de madeira de atracagem na Ribeira das Naus
    for (const px of [-112, 118]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.32, 14), this.materials.woodBoardwalk);
      pier.position.set(px, 0.15, 229);
      pier.receiveShadow = true;
      this.scene.add(pier);
      for (const pz of [225, 231, 235.5]) {
        for (const ox of [-1.8, 1.8]) {
          this.instancer.add('urbanProp', px + ox, -0.5, pz, 0.32, 2.4, 0.32, 0, 0x4f3a26);
        }
      }
    }
  }

  buildRossioAndLiberdade() {
    // Praça do Rossio 3D a Y = 0.15m (recuada das estradas z = -38 e z = +40 para zero sobreposição!)
    const rossioPoly = [
      { x: -68, z: -29.5 },
      { x: -68, z: 31.5 },
      { x: 68, z: 31.5 },
      { x: 68, z: -29.5 }
    ];
    const swY = this.createExtrudedSidewalkPoly(rossioPoly, 0, this.materials.rossioTop, 10.5);

    const colBase = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.5, 5.5), this.materials.limestone);
    colBase.position.set(0, swY + 2.25, 0);
    const colShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 21, 14), this.materials.limestone);
    colShaft.position.set(0, swY + 14.5, 0);
    colShaft.castShadow = true;
    this.scene.add(colBase, colShaft);
    this.addBoxCollider(-3.2, 3.2, -3.2, 3.2, 24);

    for (const fz of [-17, 17]) {
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 1.2, 16), this.materials.limestone);
      basin.position.set(0, swY + 0.6, fz);
      const water = new THREE.Mesh(
        new THREE.CylinderGeometry(3.7, 3.7, 1.25, 16),
        new THREE.MeshStandardMaterial({ color: 0x2c8bb3, roughness: 0.16, metalness: 0.35 })
      );
      water.position.set(0, swY + 0.64, fz);
      const tieredSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, 3.2, 10), this.materials.iron);
      tieredSpout.position.set(0, swY + 2.1, fz);
      this.scene.add(basin, water, tieredSpout);
      this.addBoxCollider(-4.4, 4.4, fz - 4.4, fz + 4.4, 2);
    }

    // Quiosques tradicionais de Lisboa & esplanadas no Rossio
    this.addLisbonKiosk(-46, swY, -14, 0x1b4d36);
    this.addLisbonKiosk(46, swY, 14, 0x6b2226);

    // Pilaretes metálicos perimetrais no Rossio
    for (let px = -60; px <= 60; px += 12) {
      if (Math.abs(px) < 10) continue;
      this.instancer.add('urbanProp', px, swY + 0.42, -28.6, 0.16, 0.84, 0.16, 0, 0x2a2f38);
      this.instancer.add('urbanProp', px, swY + 0.42, 30.6, 0.16, 0.84, 0.16, 0, 0x2a2f38);
    }

    // Separadores centrais arborizados em Y = 0.15m na Av. da Liberdade (jacarandás + palmeiras!)
    for (const [zStart, zEnd] of [
      [-52, -124],
      [-152, -204]
    ]) {
      const zMin = Math.min(zStart, zEnd);
      const zMax = Math.max(zStart, zEnd);
      const len = zMax - zMin;
      const midZ = (zMin + zMax) * 0.5;
      const libWalk = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, this.roadHeights.sidewalk, len),
        this.materials.curbStone
      );
      libWalk.position.set(0, this.roadHeights.sidewalk * 0.5, midZ);
      libWalk.receiveShadow = true;
      this.scene.add(libWalk);
      this.medians.push({ x1: 0, z1: zStart, x2: 0, z2: zEnd, y: 0 });
      let tIdx = 0;
      for (let z = zMax - 6; z >= zMin + 6; z -= 18) {
        if (tIdx % 2 === 0) {
          this.addPalmTree(0, this.roadHeights.sidewalk, z, 1.0);
        } else {
          this.addInstancedTree(0, this.roadHeights.sidewalk, z, 1.05, 0x7b4bb3);
        }
        tIdx++;
      }
    }
  }

  buildMarquesAndParqueEduardoVII() {
    // Anel dedicado da Rotunda do Marquês de Pombal (UVs globais alinhados às retas, Y = 0.02!)
    const ringGeo = this.createWorldUVRingGeometry(0, -242, 15.0, 34.0, 48);
    const roundaboutRoad = new THREE.Mesh(ringGeo, this.materials.asphalt);
    roundaboutRoad.position.set(0, this.roadHeights.intersection, -242);
    roundaboutRoad.receiveShadow = true;
    roundaboutRoad.userData = { roadType: 'roundabout', cx: 0, cz: -242, innerR: 15, outerR: 34 };
    this.scene.add(roundaboutRoad);
    this.roads.push({ x: 0, z: -242, w: 68, d: 68, isCircle: true, y: 0 });

    // Marcações tracejadas circulares no anel da Rotunda (Y = 0.03)
    const markY = this.roadHeights.markings;
    const ringSegments = 36;
    for (let i = 0; i < ringSegments; i++) {
      if (i % 2 !== 0) continue;
      const ang = ((i + 0.5) / ringSegments) * Math.PI * 2;
      const rMid = 24.5;
      const mx = Math.cos(ang) * rMid;
      const mz = -242 + Math.sin(ang) * rMid;
      this.addMarkingOrientedQuad(mx, mz, -Math.sin(ang), Math.cos(ang), 2.2, 0.2, markY, 'white');
    }

    const island = new THREE.Mesh(new THREE.CylinderGeometry(15, 15.2, 0.45, 48), this.materials.parkGrass);
    island.position.set(0, 0.225, -242);
    this.scene.add(island);

    const ped = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 6.2, 10, 12), this.materials.limestone);
    ped.position.set(0, 5, -242);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.8, 24, 12), this.materials.limestone);
    column.position.set(0, 21, -242);
    column.castShadow = true;
    const statue = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 5.2, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x385e4e, metalness: 0.6 })
    );
    statue.position.set(0, 35.5, -242);
    this.scene.add(ped, column, statue);
    this.addBoxCollider(-6.5, 6.5, -248.5, -235.5, 38, 'Marquês de Pombal');

    const edPoly = [
      { x: -12, z: -278 },
      { x: -58, z: -348 },
      { x: 48, z: -368 },
      { x: 10, z: -278 }
    ];
    this.createPolygonSurfaceMesh(edPoly, this.materials.parkGrass, this.roadHeights.plazaOverlay, 18);
    this.parks.push({ poly: edPoly, center: { x: -4, z: -326 }, walkways: [], y: 0 });

    const centralWalk = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 82), this.materials.parkPath);
    centralWalk.rotation.x = -Math.PI / 2;
    centralWalk.position.set(-4, 0.022, -321);
    this.scene.add(centralWalk);

    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x265422, roughness: 0.9 });
    for (const hx of [-18, -9, 2, 11]) {
      const hedge = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.2, 58), hedgeMat);
      hedge.position.set(hx, 0.65, -318);
      this.scene.add(hedge);
    }

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 32, 8), this.materials.iron);
    pole.position.set(-4, 16, -356);
    const flagG = new THREE.Mesh(new THREE.BoxGeometry(4.2, 5.4, 0.15), new THREE.MeshBasicMaterial({ color: 0x006600 }));
    flagG.position.set(-1.7, 29, -356);
    const flagR = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.4, 0.15), new THREE.MeshBasicMaterial({ color: 0xcc0000 }));
    flagR.position.set(3.8, 29, -356);
    this.scene.add(pole, flagG, flagR);
  }

  buildCasteloDeSaoJorge() {
    // Encosta rochosa-verde escalonada do Castelo de São Jorge
    const baseSlope = new THREE.Mesh(new THREE.CylinderGeometry(31, 39, 5.2, 8), this.materials.cliff);
    baseSlope.rotation.y = Math.PI / 8;
    baseSlope.position.set(202, 2.6, 3);
    baseSlope.receiveShadow = true;
    const upperHill = new THREE.Mesh(new THREE.CylinderGeometry(28.5, 32, 3.0, 8), this.materials.parkGrass);
    upperHill.rotation.y = Math.PI / 8;
    upperHill.position.set(202, 6.4, 3);
    upperHill.receiveShadow = true;
    this.scene.add(baseSlope, upperHill);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(44, 15, 42), this.materials.stone);
    wall.position.set(202, 15.0, 3);
    wall.castShadow = true;
    wall.receiveShadow = true;
    this.scene.add(wall);

    // Ameias (merlões) ao longo das muralhas principais
    for (let mx = 182; mx <= 222; mx += 4) {
      this.instancer.add('urbanProp', mx, 23.2, -17.5, 2.1, 1.6, 1.2, 0, 0xb7aa94);
      this.instancer.add('urbanProp', mx, 23.2, 23.5, 2.1, 1.6, 1.2, 0, 0xb7aa94);
    }
    for (let mz = -16; mz <= 22; mz += 4) {
      this.instancer.add('urbanProp', 180.5, 23.2, mz, 1.2, 1.6, 2.1, 0, 0xb7aa94);
      this.instancer.add('urbanProp', 223.5, 23.2, mz, 1.2, 1.6, 2.1, 0, 0xb7aa94);
    }

    // 4 Torres de canto + 2 torres centrais de menagem com ameias
    for (const [tx, tz, th] of [
      [180, -18, 22],
      [224, -18, 22],
      [180, 24, 22],
      [224, 24, 22],
      [194, -4, 27],
      [212, 10, 25]
    ]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(9, th, 9), this.materials.stone);
      t.position.set(tx, 7.5 + th * 0.5, tz);
      t.castShadow = true;
      this.scene.add(t);
      for (const [ox, oz] of [[-3.5, -3.5], [3.5, -3.5], [-3.5, 3.5], [3.5, 3.5], [0, -3.5], [0, 3.5], [-3.5, 0], [3.5, 0]]) {
        this.instancer.add('urbanProp', tx + ox, 7.5 + th + 0.75, tz + oz, 1.4, 1.5, 1.4, 0, 0xb7aa94);
      }
    }

    // Bandeira portuguesa na Torre de Menagem
    const cPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 9, 6), this.materials.iron);
    cPole.position.set(194, 39, -4);
    const cFlagG = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.9, 0.1), new THREE.MeshBasicMaterial({ color: 0x006600 }));
    cFlagG.position.set(194.8, 42.3, -4);
    const cFlagR = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.9, 0.1), new THREE.MeshBasicMaterial({ color: 0xcc0000 }));
    cFlagR.position.set(196.6, 42.3, -4);
    this.scene.add(cPole, cFlagG, cFlagR);

    // Pinheiros-mansos na colina do Castelo
    for (const [px, pz, py] of [[177, 1, 7.6], [178, 12, 7.6], [225, 2, 7.6], [202, -20, 7.6], [204, 26, 7.6]]) {
      this.addPineTree(px, py, pz, 0.92);
    }

    const castleSign = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 4.5),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#3b2f26', '#f5b942', 'CASTELO S. JORGE', 'ALFAMA • LISBOA') })
    );
    castleSign.position.set(179.5, 16, 3);
    castleSign.rotation.y = -Math.PI / 2;
    this.scene.add(castleSign);

    this.addBoxCollider(173, 231, -25, 31, 26, 'Castelo de São Jorge');
    this.buildings.push({ x: 202, z: 3, w: 56, d: 54, yaw: 0, color: '#9e8f76' });
  }

  buildElevadorSantaJusta() {
    // Estrutura neogótica vazada em ferro forjado com cabines de madeira iluminadas
    const cx = -38;
    const cz = 62;
    for (const [ox, oz] of [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, 34, 0.95), this.materials.iron);
      col.position.set(cx + ox, 17, cz + oz);
      col.castShadow = true;
      this.scene.add(col);
    }
    for (let gy = 5; gy <= 30; gy += 6.2) {
      const ring = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.7, 8.2), this.materials.iron);
      ring.position.set(cx, gy, cz);
      this.scene.add(ring);
    }
    // Cabines interiores quentes de madeira + janelas luminosas
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 24, 4.4),
      new THREE.MeshStandardMaterial({ color: 0x5c3a22, emissive: 0xffb85c, emissiveIntensity: 0.35, roughness: 0.65 })
    );
    cabin.position.set(cx, 15, cz);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.8, 11.4), this.materials.iron);
    deck.position.set(cx, 34.4, cz);
    const belvedere = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.5, 4.2, 8), this.materials.iron);
    belvedere.position.set(cx, 37.2, cz);
    const walkway = new THREE.Mesh(new THREE.BoxGeometry(20, 2.2, 4.2), this.materials.iron);
    walkway.position.set(-48, 29, cz);
    this.scene.add(cabin, deck, belvedere, walkway);
    this.addBoxCollider(-42.5, -33.5, 57.5, 66.5, 35, 'Elevador de Santa Justa');
  }

  addHighwayGantry(x, y, z, text, sub, rotY = 0) {
    const g = new THREE.Group();
    const postMat = this.materials.iron;
    for (const sx of [-9.6, 9.6]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 8.5, 6), postMat);
      post.position.set(sx, 4.25, 0);
      g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(20, 0.6, 0.6), postMat);
    bar.position.y = 8.2;
    g.add(bar);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(17.5, 3.8),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#0d5e3a', '#ffffff', text, sub), side: THREE.DoubleSide })
    );
    sign.position.set(0, 7.6, 0.35);
    g.add(sign);

    g.position.set(x, y, z);
    g.rotation.y = rotY;
    this.scene.add(g);
  }

  buildPonte25DeAbrilAndMargemSul() {
    const bx = -224;
    const red = this.materials.bridgeRed;
    const roadMat = new THREE.MeshStandardMaterial({ map: this.textures.asphalt, roughness: 0.86 });

    // Setas com polygonOffset anti-Z-fighting (sem malha 'apron' sobreposta no cruzamento de Alcântara!)
    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0xf5b942,
      polygonOffset: true,
      polygonOffsetFactor: -10,
      polygonOffsetUnits: -10
    });
    for (const az of [121, 127, 134]) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3.2), arrowMat);
      shaft.rotation.x = -Math.PI / 2;
      const baseArrowY = az <= 124 ? this.roadHeights.markings : ((az - 124) / 116) * 28 + 0.04;
      shaft.position.set(bx, baseArrowY, az);
      if (az > 124) shaft.rotation.x = -Math.PI / 2 - Math.atan2(28, 116);
      this.scene.add(shaft);
    }

    this.addHighwayGantry(bx, 0, 124, 'PONTE 25 DE ABRIL • A2 SUL', 'ENTRA AQUI → ALMADA • IC20 • DIVINA GULA', 0);

    const upRun = 116;
    const upRise = 28;
    const upLen = Math.hypot(upRun, upRise);
    const upAngle = Math.atan2(upRise, upRun);
    const upCenterZ = 124 + upRun / 2;
    const upDeck = new THREE.Mesh(new THREE.BoxGeometry(19, 1.2, upLen), roadMat);
    upDeck.position.set(bx, upRise / 2 - 0.6 * Math.cos(upAngle), upCenterZ);
    upDeck.rotation.x = -upAngle;
    upDeck.receiveShadow = true;
    this.scene.add(upDeck);

    const westRail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, upLen), red);
    westRail.position.set(bx - 9.7, upRise / 2 + 0.7, upCenterZ);
    westRail.rotation.x = -upAngle;
    this.scene.add(westRail);

    const e1Run = 59;
    const e1Rise = (e1Run / upRun) * upRise;
    const e1Rail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, Math.hypot(e1Run, e1Rise)), red);
    e1Rail.position.set(bx + 9.7, e1Rise / 2 + 0.7, 124 + e1Run / 2);
    e1Rail.rotation.x = -upAngle;
    this.scene.add(e1Rail);

    const e2Run = 39;
    const e2StartY = ((201 - 124) / upRun) * upRise;
    const e2Rise = upRise - e2StartY;
    const e2Rail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, Math.hypot(e2Run, e2Rise)), red);
    e2Rail.position.set(bx + 9.7, e2StartY + e2Rise / 2 + 0.7, 201 + e2Run / 2);
    e2Rail.rotation.x = -upAngle;
    this.scene.add(e2Rail);

    const sideRun = 60;
    const sideRise = ((192 - 124) / upRun) * upRise;
    const sideLen = Math.hypot(sideRun, sideRise);
    const sideAngle = Math.atan2(sideRise, sideRun);
    const sideCenterX = -154 - sideRun / 2;
    const sideDeck = new THREE.Mesh(new THREE.BoxGeometry(sideLen, 1.1, 14), roadMat);
    sideDeck.position.set(sideCenterX, sideRise / 2 - 0.55 * Math.cos(sideAngle), 192);
    sideDeck.rotation.z = -sideAngle;
    sideDeck.receiveShadow = true;
    this.scene.add(sideDeck);

    for (const sz of [184.8, 199.2]) {
      const sRail = new THREE.Mesh(new THREE.BoxGeometry(sideLen, 1.35, 0.55), red);
      sRail.position.set(sideCenterX, sideRise / 2 + 0.65, sz);
      sRail.rotation.z = -sideAngle;
      this.scene.add(sRail);
    }

    this.addHighwayGantry(-154, 0, 192, '▲ SUBIDA PONTE 25 DE ABRIL ▲', 'ACESSO DIRETO • ALMADA • DIVINA GULA', Math.PI / 2);
    for (const ax of [-152, -160, -170]) {
      const onSlope = ax < -154;
      const ay = onSlope ? ((-154 - ax) / sideRun) * sideRise + 0.04 : this.roadHeights.markings;
      const arr = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), arrowMat);
      arr.rotation.order = 'ZYX';
      arr.rotation.x = -Math.PI / 2;
      if (onSlope) arr.rotation.z = -sideAngle;
      arr.position.set(ax, ay, 192);
      this.scene.add(arr);
    }
    this.addHighwayGantry(-88, 0, 204, '← PONTE 25 DE ABRIL (60m)', 'SEGUE EM FRENTE PELA RIBEIRA DAS NAUS', Math.PI / 2);

    for (const [pz, ph] of [
      [168, 10.2],
      [222, 23.0]
    ]) {
      for (const sx of [-8.8, 8.8]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(1.6, ph, 1.6), this.materials.limestone);
        pil.position.set(bx + sx, ph / 2, pz);
        this.scene.add(pil);
      }
    }

    const mainSpanLen = 285;
    const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(19, 1.8, mainSpanLen), roadMat);
    mainDeck.position.set(bx, 27.1, 382.5);
    mainDeck.receiveShadow = true;
    this.scene.add(mainDeck);

    // Treliça metálica vazada sob o tabuleiro (estritamente abaixo de Y = 26.2m!)
    for (const sx of [-9.5, 9.5]) {
      const botChord = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, mainSpanLen), red);
      botChord.position.set(bx + sx, 22.8, 382.5);
      const topChord = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.75, mainSpanLen), red);
      topChord.position.set(bx + sx, 25.9, 382.5);
      this.scene.add(botChord, topChord);
    }
    for (let z = 244; z <= 520; z += 9.5) {
      this.instancer.add('bridgeTruss', bx, 22.8, z, 19.6, 0.65, 0.65, 0);
      for (const sx of [-9.5, 9.5]) {
        this.instancer.add('bridgeTruss', bx + sx, 24.35, z, 0.55, 3.2, 0.55, 0);
        this.instancer.add('bridgeTruss', bx + sx, 24.35, z + 4.75, 0.42, 0.42, 9.8, 0, null, 0.32, 0);
        this.instancer.add('bridgeTruss', bx + sx, 24.35, z + 4.75, 0.42, 0.42, 9.8, 0, null, -0.32, 0);
      }
    }

    for (const sx of [-9.7, 9.7]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.7, mainSpanLen), red);
      rail.position.set(bx + sx, 28.85, 382.5);
      this.scene.add(rail);
    }
    const centerLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, mainSpanLen),
      new THREE.MeshBasicMaterial({
        color: 0xe6b94c,
        polygonOffset: true,
        polygonOffsetFactor: -10,
        polygonOffsetUnits: -10
      })
    );
    centerLine.rotation.x = -Math.PI / 2;
    centerLine.position.set(bx, 28.03, 382.5);
    this.scene.add(centerLine);

    // Candeeiros quentes ao longo das guardas exteriores do tabuleiro da Ponte 25 de Abril
    for (let lz = 250; lz <= 516; lz += 38) {
      this.addStreetLamp(bx - 9.85, lz, false, 28.0, 0);
      this.addStreetLamp(bx + 9.85, lz, false, 28.0, Math.PI);
    }

    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    for (const tz of [295, 470]) {
      // Caixões de betão na base dos pilares no Tejo
      const caisson = new THREE.Mesh(new THREE.BoxGeometry(28, 10.5, 11.5), this.materials.limestone);
      caisson.position.set(bx, 2.8, tz);
      this.scene.add(caisson);
      this.addBoxCollider(bx - 14, bx + 14, tz - 5.8, tz + 5.8, 8.5, 'Caixão Pilar Ponte', -8);
      for (const sx of [-10.8, 10.8]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(3.8, 115, 4.8), red);
        leg.position.set(bx + sx, 57.5, tz);
        leg.castShadow = true;
        this.scene.add(leg);
        const topLight = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 8), beaconMat);
        topLight.position.set(bx + sx, 115.6, tz);
        this.scene.add(topLight);
        this.addBoxCollider(bx + sx - 2.1, bx + sx + 2.1, tz - 2.6, tz + 2.6, 115, 'Pilar Ponte', -8);
      }
      for (const cy of [25, 46, 74, 104]) {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(24, 3.2, 4.2), red);
        cross.position.set(bx, cy, tz);
        this.scene.add(cross);
      }
      // Travessas diagonais em X características das torres da Ponte 25 de Abril
      for (const [yBot, yTop] of [[10, 24], [31, 45], [48, 73], [76, 103]]) {
        const midY = (yBot + yTop) * 0.5;
        const dy = yTop - yBot;
        const diagLen = Math.hypot(21.0, dy);
        const rollAng = Math.atan2(dy, 21.0);
        this.instancer.add('bridgeTruss', bx, midY, tz, diagLen, 1.35, 2.2, 0, null, 0, rollAng);
        this.instancer.add('bridgeTruss', bx, midY, tz, diagLen, 1.35, 2.2, 0, null, 0, -rollAng);
      }
    }

    const cableMat = new THREE.MeshStandardMaterial({ color: 0xc93b2e, metalness: 0.6 });
    for (const sx of [-10.8, 10.8]) {
      const spanSteps = 14;
      for (let i = 0; i < spanSteps; i++) {
        const t1 = i / spanSteps;
        const t2 = (i + 1) / spanSteps;
        const z1 = 295 + t1 * 175;
        const z2 = 295 + t2 * 175;
        const y1 = 34 + Math.pow((t1 - 0.5) * 2, 2) * 76;
        const y2 = 34 + Math.pow((t2 - 0.5) * 2, 2) * 76;
        const len = Math.hypot(z2 - z1, y2 - y1);
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, len, 6), cableMat);
        seg.position.set(bx + sx, (y1 + y2) / 2, (z1 + z2) / 2);
        seg.rotation.x = Math.atan2(z2 - z1, y2 - y1);
        this.scene.add(seg);

        const dropH = y1 - 28;
        if (dropH > 2) {
          const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, dropH, 5), cableMat);
          drop.position.set(bx + sx, 28 + dropH / 2, z1);
          this.scene.add(drop);
        }
      }
    }

    const dnLen = Math.hypot(65, 18);
    const dnAngle = Math.atan2(18, 65);
    const dnDeck = new THREE.Mesh(new THREE.BoxGeometry(19, 1.2, dnLen), roadMat);
    dnDeck.position.set(bx, 19 - 0.6 * Math.cos(dnAngle), 557.5);
    dnDeck.rotation.x = dnAngle;
    dnDeck.receiveShadow = true;
    this.scene.add(dnDeck);
    for (const sx of [-9.7, 9.7]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, dnLen), red);
      rail.position.set(bx + sx, 19 + 0.7, 557.5);
      rail.rotation.x = dnAngle;
      this.scene.add(rail);
    }

    // Planalto da Margem Sul (terreno base em Y = 10.0m, termina em x = -462 onde começa a praia)
    const msY = 10;
    const msBase = new THREE.Mesh(
      new THREE.BoxGeometry(412, 14, 325),
      this.cityFloorMat
    );
    msBase.position.set(-256, msY - 7, 738);
    msBase.receiveShadow = true;
    this.scene.add(msBase);

    // Arribas naturais de Almada viradas ao Rio Tejo (com abertura em x ∈ [-186, -166] para a rampa de Cacilhas)
    this.createCliffStrip(-462, 575.5, -240, 575.5, msY, -1.8, 0, -21.5, 14);
    this.createCliffStrip(-208, 575.5, -187, 575.5, msY, -1.8, 0, -20.5, 3);
    this.createCliffStrip(-165, 575.5, -120, 575.5, msY, -1.8, 0, -20.5, 6);
    this.createCliffStrip(-94, 575.5, -50, 575.5, msY, -1.8, 0, -20.0, 5);
    // Encosta oriental de Almada
    this.createCliffStrip(-50, 575.5, -50, 900.5, msY, -1.8, 19.0, 0, 14);

    // Pedregulhos e vegetação costeira ao longo do topo das Arribas de Almada
    for (let cx = -445; cx <= -65; cx += 24) {
      if (Math.abs(cx + 224) < 22 || (cx > -190 && cx < -162) || (cx > -122 && cx < -92)) continue;
      this.instancer.add('cliffRockProp', cx, msY - 1.2, 569 + Math.sin(cx * 0.2) * 2.5, 2.8 + (Math.abs(cx) % 3), 2.1, 2.4, cx * 0.3);
    }

    // Praia da Costa da Caparica (areal com dunas de x=-462..-506 + declive submerso contínuo até x=-546)
    const beachGeo = new THREE.PlaneGeometry(84, 325, 24, 44);
    beachGeo.rotateX(-Math.PI / 2);
    const bPos = beachGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const worldX = -504 + bPos.getX(i); // -546 .. -462
      const lz = bPos.getZ(i);
      let y;
      if (worldX >= -506) {
        const tWest = (-462 - worldX) / 56;
        y = msY + 0.012 - tWest * 1.75;
        if (tWest > 0.04 && tWest < 0.22) {
          y += Math.sin(((tWest - 0.04) / 0.18) * Math.PI) * (0.28 + 0.16 * Math.sin(lz * 0.09));
        }
      } else {
        const tDeep = (-506 - worldX) / 40;
        y = 8.625 - tDeep * (8.625 - 5.4);
      }
      bPos.setY(i, y);
    }
    beachGeo.computeVertexNormals();
    const caparicaBeach = new THREE.Mesh(beachGeo, this.materials.beachSand);
    caparicaBeach.position.set(-504, 0, 738);
    caparicaBeach.receiveShadow = true;
    this.scene.add(caparicaBeach);

    // Molhe Norte de São João da Caparica — veda transição Atlântico (y=8.65) vs Tejo (y=-1.15)
    const pontaoNorte = new THREE.Mesh(new THREE.BoxGeometry(190, 13.0, 6.0), this.materials.stone);
    pontaoNorte.position.set(-555, 4.0, 578);
    pontaoNorte.receiveShadow = true;
    this.scene.add(pontaoNorte);
    this.addBoxCollider(-650, -462, 575, 581, 11.2, 'Molhe Norte Caparica', -3);

    // Passadiço de madeira da Costa da Caparica (x = -467, z = 615..858)
    const passadicoY = msY - ((467 - 462) / 56) * 1.75 + 0.14;
    const passadico = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 243), this.materials.woodBoardwalk);
    passadico.position.set(-467, passadicoY - 0.11, 736.5);
    passadico.receiveShadow = true;
    this.scene.add(passadico);
    for (let pz = 618; pz <= 856; pz += 7) {
      this.instancer.add('urbanProp', -465.5, passadicoY + 0.25, pz, 0.14, 0.65, 0.14, 0, 0x7b5c3e);
      this.instancer.add('urbanProp', -468.5, passadicoY + 0.25, pz, 0.14, 0.65, 0.14, 0, 0x7b5c3e);
    }
    // 3 acessos transversais em madeira para o areal
    for (const az of [652, 735, 818]) {
      const rampW = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.18, 2.8), this.materials.woodBoardwalk);
      rampW.position.set(-473.2, passadicoY - 0.22, az);
      rampW.rotation.z = 0.032;
      rampW.receiveShadow = true;
      this.scene.add(rampW);
    }

    // Dois Pontões de Pedra da Costa da Caparica (quebra-mares icónicos a entrar no Atlântico!)
    for (const gz of [675, 795]) {
      const groyne = new THREE.Mesh(new THREE.BoxGeometry(48, 2.2, 6.2), this.materials.stone);
      groyne.position.set(-514, 8.85, gz);
      groyne.receiveShadow = true;
      groyne.castShadow = true;
      this.scene.add(groyne);
      for (let gx = -492; gx >= -538; gx -= 4.2) {
        const offZ = ((Math.abs(Math.round(gx)) % 3) - 1) * 2.2;
        this.instancer.add('cliffRockProp', gx, 9.2 + Math.sin(gx * 0.4) * 0.25, gz + offZ, 1.9, 1.35, 2.0, gx * 0.5);
      }
      this.addBoxCollider(-538, -490, gz - 3.3, gz + 3.3, msY + 1.5, 'Pontão da Caparica', 5);
    }

    // Guarda-sóis, espreguiçadeiras e 2 Apoios de Praia na Costa da Caparica
    const umbColors = [0xd6453a, 0x1e73b8, 0xe8b236, 0x2c8c58, 0xd8c38a, 0xe06d2c];
    let umbIdx = 0;
    for (const [zA, zB] of [[632, 662], [696, 774], [812, 850]]) {
      for (let uz = zA; uz <= zB; uz += 11) {
        for (const ux of [-479, -489]) {
          const sandH = msY - ((-462 - ux) / 56) * 1.75;
          const jx = Math.sin(uz * 0.37 + ux) * 1.4;
          const px = ux + jx;
          this.instancer.add('urbanProp', px, sandH + 1.1, uz, 0.1, 2.2, 0.1, 0, 0x6b4c32);
          this.instancer.add('umbrellaCanopy', px, sandH + 2.25, uz, 1.05, 1.0, 1.05, uz * 0.3, umbColors[umbIdx % umbColors.length]);
          this.instancer.add('urbanProp', px + 1.15, sandH + 0.18, uz + 0.6, 1.7, 0.14, 0.72, 0.1, 0xf2eee4);
          this.instancer.add('contactShadow', px, sandH + 0.025, uz, 3.6, 1, 3.6, 0);
          umbIdx++;
        }
      }
    }
    for (const [bxBar, bzBar, title] of [[-471.5, 702, 'BAR PRAIA NORTE'], [-471.5, 828, 'CAPARICA SURF BAR']]) {
      const bh = msY - ((-462 - bxBar) / 56) * 1.75;
      const barDeck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.45, 10.5), this.materials.woodBoardwalk);
      barDeck.position.set(bxBar, bh + 0.2, bzBar);
      const barHut = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 3.2, 6.2),
        new THREE.MeshStandardMaterial({ color: 0x8f6b47, roughness: 0.85 })
      );
      barHut.position.set(bxBar + 0.8, bh + 1.9, bzBar);
      barHut.castShadow = true;
      const barRoof = new THREE.Mesh(
        new THREE.BoxGeometry(6.4, 0.55, 8.6),
        new THREE.MeshStandardMaterial({ color: 0xc9a96e, roughness: 0.92 })
      );
      barRoof.position.set(bxBar + 0.3, bh + 3.7, bzBar);
      const barGlow = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.35, 5.8),
        this.materials.crownGlow
      );
      barGlow.position.set(bxBar - 1.45, bh + 3.2, bzBar);
      const barSign = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 1.4),
        new THREE.MeshBasicMaterial({ map: this.textures.signTex('#214b63', '#f7d16c', title, 'COSTA DA CAPARICA') })
      );
      barSign.position.set(bxBar - 1.5, bh + 3.85, bzBar);
      barSign.rotation.y = -Math.PI / 2;
      this.scene.add(barDeck, barHut, barRoof, barGlow, barSign);
      this.instancer.add('contactShadow', bxBar, bh + 0.025, bzBar, 9.2, 1, 12.2, 0);
      this.addBoxCollider(bxBar - 1.6, bxBar + 3.1, bzBar - 3.2, bzBar + 3.2, bh + 4.2, title, bh);
    }

    // Cais e Rampa Ribeirinha de Almada / Cacilhas — acesso ao Rio Tejo na margem sul
    const cRamp = {
      name: 'Cais de Cacilhas',
      minX: -186,
      maxX: -166,
      zStart: 531.5,
      yStart: -3.2,
      zEnd: 575.5,
      yEnd: msY,
      isSouthBank: true
    };
    this.waterAccessRamps.push(cRamp);
    const cRun = cRamp.zEnd - cRamp.zStart;
    const cRise = cRamp.yEnd - cRamp.yStart;
    const cLen = Math.hypot(cRun, cRise);
    const cAngle = Math.atan2(cRise, cRun);
    const cDeck = new THREE.Mesh(new THREE.BoxGeometry(20, 1.0, cLen), this.materials.limestone);
    cDeck.position.set(-176, (cRamp.yStart + cRamp.yEnd) * 0.5 - 0.5 * Math.cos(cAngle), (cRamp.zStart + cRamp.zEnd) * 0.5);
    cDeck.rotation.x = -cAngle;
    cDeck.receiveShadow = true;
    this.scene.add(cDeck);

    for (const cx of [-186, -166]) {
      const cRail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.2, cLen), this.materials.stone);
      cRail.position.set(cx, (cRamp.yStart + cRamp.yEnd) * 0.5 + 0.5, (cRamp.zStart + cRamp.zEnd) * 0.5);
      cRail.rotation.x = -cAngle;
      this.scene.add(cRail);
    }

    const cSign = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 3.0),
      new THREE.MeshBasicMaterial({
        map: this.textures.signTex('#144a75', '#ffffff', 'CAIS DE CACILHAS • ALMADA', 'ACESSO A PÉ • RIO TEJO'),
        side: THREE.DoubleSide
      })
    );
    cSign.position.set(-176, msY + 4.4, 574.5);
    cSign.rotation.y = Math.PI;
    this.scene.add(cSign);
    for (const px of [-183.5, -168.5]) {
      const cPost = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 5.2, 8), this.materials.iron);
      cPost.position.set(px, msY + 2.6, 574.5);
      this.scene.add(cPost);
    }

    const tollRoof = new THREE.Mesh(
      new THREE.BoxGeometry(44, 1.8, 10),
      new THREE.MeshStandardMaterial({ color: 0xe6e8ee, roughness: 0.5 })
    );
    tollRoof.position.set(bx, msY + 6.8, 604);
    this.scene.add(tollRoof);
    const vvSign = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 3.0),
      new THREE.MeshBasicMaterial({
        map: this.textures.signTex('#107a3d', '#ffffff', 'PORTAGENS • VIA VERDE', 'BEM-VINDO À MARGEM SUL • ALMADA'),
        side: THREE.DoubleSide
      })
    );
    vvSign.position.set(bx, msY + 7.2, 598.8);
    this.scene.add(vvSign);
    for (const tx of [-244, -236, -212, -204]) {
      const booth = new THREE.Mesh(new THREE.BoxGeometry(1.6, 6.2, 5.5), this.materials.limestone);
      booth.position.set(tx, msY + 3.1, 604);
      this.scene.add(booth);
      this.addBoxCollider(tx - 0.85, tx + 0.85, 601.2, 606.8, msY + 7, 'Portagem', msY);
    }

    this.addHighwayGantry(-262, msY, 667, 'IC20 OESTE • CAPARICA', 'MONTE DA CAPARICA • FCT NOVA • DIVINA GULA', Math.PI / 2);
    this.addHighwayGantry(-342, msY, 672, 'SAÍDA: MONTE DA CAPARICA', 'FCT NOVA • RUA MOV. FORÇAS ARMADAS (DIVINA GULA)', Math.PI / 2);

    // Santuário Nacional de Cristo Rei: pórtico de 4 pilares inclinados em arco + miradouro + estátua esculpida
    const crX = -125;
    const crZ = 602;
    const crBasePlinth = new THREE.Mesh(new THREE.BoxGeometry(18, 2.2, 18), this.materials.limestone);
    crBasePlinth.position.set(crX, msY + 1.1, crZ);
    this.scene.add(crBasePlinth);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(3.5, 55, 3.5), this.materials.limestone);
      pillar.position.set(crX + sx * 5.0, msY + 28.5, crZ + sz * 5.0);
      pillar.rotation.z = sx * 0.045;
      pillar.rotation.x = -sz * 0.045;
      pillar.castShadow = true;
      this.scene.add(pillar);
    }
    const crCore = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.4, 54, 10), this.materials.limestone);
    crCore.position.set(crX, msY + 28, crZ);
    const crArchN = new THREE.Mesh(new THREE.BoxGeometry(11.6, 8.2, 2.8), this.materials.limestone);
    crArchN.position.set(crX, msY + 49, crZ - 3.9);
    const crArchS = new THREE.Mesh(new THREE.BoxGeometry(11.6, 8.2, 2.8), this.materials.limestone);
    crArchS.position.set(crX, msY + 49, crZ + 3.9);
    const crArchW = new THREE.Mesh(new THREE.BoxGeometry(2.8, 8.2, 11.6), this.materials.limestone);
    crArchW.position.set(crX - 3.9, msY + 49, crZ);
    const crArchE = new THREE.Mesh(new THREE.BoxGeometry(2.8, 8.2, 11.6), this.materials.limestone);
    crArchE.position.set(crX + 3.9, msY + 49, crZ);
    const crGallery = new THREE.Mesh(new THREE.BoxGeometry(13.2, 2.4, 13.2), this.materials.limestone);
    crGallery.position.set(crX, msY + 55.6, crZ);
    const crUplight = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.35, 8.5), this.materials.crownGlow);
    crUplight.position.set(crX, msY + 56.9, crZ);
    // Estátua esculpida com manto e braços estendidos virados a Lisboa
    const crRobe = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 4.1, 18.5, 12), this.materials.limestone);
    crRobe.position.set(crX, msY + 66.2, crZ);
    crRobe.castShadow = true;
    const crShoulders = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 3.6), this.materials.limestone);
    crShoulders.position.set(crX, msY + 74.8, crZ);
    const crArms = new THREE.Mesh(new THREE.BoxGeometry(28.0, 2.6, 2.5), this.materials.limestone);
    crArms.position.set(crX, msY + 75.2, crZ);
    const crHead = new THREE.Mesh(new THREE.SphereGeometry(1.75, 10, 10), this.materials.limestone);
    crHead.position.set(crX, msY + 78.6, crZ);
    this.scene.add(crCore, crArchN, crArchS, crArchW, crArchE, crGallery, crUplight, crRobe, crShoulders, crArms, crHead);
    this.addBoxCollider(-134, -116, 593, 611, msY + 80, 'Cristo Rei', msY);
    this.buildings.push({ x: crX, z: crZ, w: 18, d: 18, yaw: 0, color: '#e6dfc8' });

    // Pinheiros-mansos nas arribas de Almada e Palmeiras ao longo da Costa da Caparica!
    for (let px = -438; px <= -76; px += 38) {
      if (Math.abs(px + 224) < 28 || Math.abs(px + 125) < 22) continue;
      this.addPineTree(px, msY, 581, 1.05);
    }
    for (let pz = 626; pz <= 852; pz += 28) {
      const palmH = msY - ((464 - 462) / 56) * 1.75;
      this.addPalmTree(-463.5, palmH, pz, 0.98);
    }

    const fctLawn = new THREE.Mesh(new THREE.PlaneGeometry(88, 44), this.materials.parkGrass);
    fctLawn.rotation.x = -Math.PI / 2;
    fctLawn.position.set(-296, msY + this.roadHeights.plazaOverlay, 774);
    this.scene.add(fctLawn);

    const fctEdif = new THREE.Mesh(this.unitBox, this.materials.facades[2]);
    fctEdif.scale.set(46, 15, 18);
    fctEdif.position.set(-298, msY + 7.5, 768);
    fctEdif.castShadow = true;
    this.scene.add(fctEdif);
    this.addRooftopEquipment(-298, 768, msY + 15, 46, 18, 0, 77);
    this.addBoxCollider(-321, -275, 759, 777, msY + 16, 'FCT NOVA', msY);
    this.buildings.push({ x: -298, z: 768, w: 46, d: 18, yaw: 0, color: '#3b82f6' });

    const fctSign = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 4),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#004b87', '#ffffff', 'FCT NOVA', 'CAMPUS MONTE DA CAPARICA') })
    );
    fctSign.position.set(-321.2, msY + 8, 768);
    fctSign.rotation.y = -Math.PI / 2;
    this.scene.add(fctSign);

    const dgx = -384;
    const dgz = 826;
    const dgMain = new THREE.Mesh(
      new THREE.BoxGeometry(24, 9.5, 15),
      new THREE.MeshStandardMaterial({ color: 0x3b261e, roughness: 0.72 })
    );
    dgMain.position.set(dgx, msY + 4.75, dgz);
    dgMain.castShadow = true;
    const dgTrim = new THREE.Mesh(
      new THREE.BoxGeometry(24.6, 1.4, 15.6),
      new THREE.MeshStandardMaterial({ color: 0xe68a2e, roughness: 0.5 })
    );
    dgTrim.position.set(dgx, msY + 9.6, dgz);
    const dgWindow = new THREE.Mesh(
      new THREE.BoxGeometry(18, 3.8, 0.35),
      new THREE.MeshStandardMaterial({ color: 0xffe4a0, emissive: 0xffb84d, emissiveIntensity: 0.75 })
    );
    dgWindow.position.set(dgx, msY + 2.4, dgz - 7.55);
    this.scene.add(dgMain, dgTrim, dgWindow);
    this.addRooftopEquipment(dgx, dgz, msY + 10.3, 24, 15, 0, 93);
    this.addBoxCollider(dgx - 12, dgx + 12, dgz - 7.5, dgz + 7.5, msY + 11, 'Divina Gula', msY);
    this.buildings.push({ x: dgx, z: dgz, w: 24, d: 15, yaw: 0, color: '#f59e0b' });

    const dgSign = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 4.4),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#2b150d', '#f5b942', 'DIVINA GULA', 'MONTE DA CAPARICA • HAMBÚRGUERES & BAR') })
    );
    dgSign.position.set(dgx, msY + 7.2, dgz - 7.7);
    dgSign.rotation.y = Math.PI;
    this.scene.add(dgSign);

    const dgPad = new THREE.Mesh(
      new THREE.CylinderGeometry(2.0, 2.0, 0.28, 22),
      new THREE.MeshBasicMaterial({ color: 0x38d353, transparent: true, opacity: 0.88 })
    );
    dgPad.position.set(this.divinaGulaPos.x, msY + 0.24, this.divinaGulaPos.z);
    this.scene.add(dgPad);
    this.animatedMeshes.push({ type: 'marker', mesh: dgPad });
  }

  addPayNSprayBay(px, pz, baseY = 0) {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xa6947a, roughness: 0.85 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 7.6, 15), wallMat);
    back.position.set(px + 8, baseY + 3.8, pz);
    const north = new THREE.Mesh(new THREE.BoxGeometry(16, 7.6, 2.2), wallMat);
    north.position.set(px, baseY + 3.8, pz - 7.2);
    const south = new THREE.Mesh(new THREE.BoxGeometry(16, 7.6, 2.2), wallMat);
    south.position.set(px, baseY + 3.8, pz + 7.2);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 1.2, 16.5), new THREE.MeshStandardMaterial({ color: 0xb3382c }));
    roof.position.set(px, baseY + 8.2, pz);
    this.scene.add(back, north, south, roof);

    this.addBoxCollider(px + 6.9, px + 9.1, pz - 7.5, pz + 7.5, baseY + 8, 'PNS', baseY);
    this.addBoxCollider(px - 8, px + 8, pz - 8.3, pz - 6.1, baseY + 8, 'PNS', baseY);
    this.addBoxCollider(px - 8, px + 8, pz + 6.1, pz + 8.3, baseY + 8, 'PNS', baseY);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(13.5, 3.6),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#f5b942', '#b31b1b', "PAY 'N' SPRAY", 'PINTAR • REPARAR • LIMPAR PSP') })
    );
    sign.position.set(px - 8.1, baseY + 6.5, pz);
    sign.rotation.y = -Math.PI / 2;
    this.scene.add(sign);

    const pad = new THREE.Mesh(
      new THREE.CircleGeometry(4.6, 22),
      new THREE.MeshBasicMaterial({
        color: 0xf5b942,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3
      })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(px, baseY + 0.05, pz);
    this.scene.add(pad);
  }

  buildInteractiveShopsAndLandmarks() {
    for (const pns of this.payNSprays) {
      this.addPayNSprayBay(pns.x, pns.z, pns.y || 0);
    }

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(12, 0.8, 16), new THREE.MeshStandardMaterial({ color: 0x1e5aa8 }));
    canopy.position.set(-194, 5.4, 140);
    this.scene.add(canopy);
    for (const gz of [135, 140, 145]) {
      const pump = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 2.3, 1.2),
        new THREE.MeshStandardMaterial({ color: 0xd92b2b, roughness: 0.4, metalness: 0.3 })
      );
      pump.position.set(-194, 1.15, gz);
      pump.castShadow = true;
      this.scene.add(pump);
      this.fuelPumps.push({ x: -194, z: gz, mesh: pump, exploded: false });
    }

    const contCols = [0xb82929, 0x1e5aa8, 0x2e7d32];
    [
      [-174, 152],
      [-174, 144],
      [-174, 136]
    ].forEach(([cx, cz], i) => {
      const cMesh = new THREE.Mesh(new THREE.BoxGeometry(11, 4.2, 4.4), new THREE.MeshStandardMaterial({ color: contCols[i % 3], roughness: 0.7 }));
      cMesh.position.set(cx, 2.1, cz);
      cMesh.castShadow = true;
      this.scene.add(cMesh);
      this.addBoxCollider(cx - 5.5, cx + 5.5, cz - 2.2, cz + 2.2, 4.5);
    });

    this.missionStartMarker = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 0.3, 22),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b, transparent: true, opacity: 0.88 })
    );
    this.missionStartMarker.position.set(this.groveMarkerPos.x, 0.32, this.groveMarkerPos.z);
    this.scene.add(this.missionStartMarker);
    this.animatedMeshes.push({ type: 'marker', mesh: this.missionStartMarker });

    const cjHouse = new THREE.Mesh(this.unitBox, this.materials.facades[5]);
    cjHouse.scale.set(16, 14, 28);
    cjHouse.position.set(102, 7.15, 172);
    cjHouse.castShadow = true;
    this.scene.add(cjHouse);
    this.addRooftopEquipment(102, 172, 14.15, 16, 28, 0, 55);
    this.addBoxCollider(94, 110, 158, 186, 15, 'Base Grove');
    this.buildings.push({ x: 102, z: 172, w: 16, d: 28, yaw: 0, color: '#3f8f54' });

    const cjSign = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 3.2),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#1e6b34', '#f5b942', 'BASE GROVE • LISBOA', 'MISSÕES [M]') })
    );
    cjSign.position.set(93.8, 5.8, 176);
    cjSign.rotation.y = -Math.PI / 2;
    this.scene.add(cjSign);

    const ammuSign = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 3.4),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#8c1d18', '#ffdf3b', 'AMMU-NATION', 'CHIADO • ARMAS [B]') })
    );
    ammuSign.position.set(-67.5, 5.8, 68);
    ammuSign.rotation.y = -Math.PI / 2;
    this.scene.add(ammuSign);
    const ammuPad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 1.6, 0.24, 20),
      new THREE.MeshBasicMaterial({ color: 0xf5b942, transparent: true, opacity: 0.85 })
    );
    ammuPad.position.set(this.ammuNationPos.x, 0.3, this.ammuNationPos.z);
    this.scene.add(ammuPad);
    this.animatedMeshes.push({ type: 'marker', mesh: ammuPad });

    const cbSign = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 3.4),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#1e5c3a', '#ffdf3b', 'PASTELARIA ROSSIO', 'COMBO $25 • VIDA 100%') })
    );
    cbSign.position.set(42, 5.8, -6);
    cbSign.rotation.y = -Math.PI / 2;
    this.scene.add(cbSign);
    const cbPad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 1.6, 0.24, 20),
      new THREE.MeshBasicMaterial({ color: 0x38d353, transparent: true, opacity: 0.85 })
    );
    cbPad.position.set(this.cluckinBellPos.x, 0.3, this.cluckinBellPos.z);
    this.scene.add(cbPad);
    this.animatedMeshes.push({ type: 'marker', mesh: cbPad });

    const pspBld = new THREE.Mesh(this.unitBox, this.materials.skyscrapers[4]);
    pspBld.scale.set(24, 22, 26);
    pspBld.position.set(-106, 11.15, -92);
    pspBld.castShadow = true;
    this.scene.add(pspBld);
    this.addRooftopEquipment(-106, -92, 22.15, 24, 26, 0, 32, { skyscraper: true, helipad: true });
    this.addBoxCollider(-118, -94, -105, -79, 23, 'Comando PSP', 0);
    this.buildings.push({ x: -106, z: -92, w: 24, d: 26, yaw: 0, helipad: true, color: '#2b508c' });

    const pspSign = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 3.8),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#163166', '#ffffff', 'P.S.P. LISBOA', 'ESQUADRA CENTRAL') })
    );
    pspSign.position.set(-93.8, 7.5, -92);
    pspSign.rotation.y = Math.PI / 2;
    this.scene.add(pspSign);

    const hospBld = new THREE.Mesh(this.unitBox, this.materials.facades[3]);
    hospBld.scale.set(24, 24, 28);
    hospBld.position.set(106, 12.15, -92);
    hospBld.castShadow = true;
    this.scene.add(hospBld);
    this.addRooftopEquipment(106, -92, 24.15, 24, 28, 0, 44, { skyscraper: true, helipad: true });
    this.addBoxCollider(94, 118, -106, -78, 25, 'Hospital São José', 0);
    this.buildings.push({ x: 106, z: -92, w: 24, d: 28, yaw: 0, helipad: true, color: '#d9d4c7' });

    const hospSign = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 3.8),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#ffffff', '#c9182b', 'HOSPITAL SÃO JOSÉ', '+ EMERGÊNCIA INEM +') })
    );
    hospSign.position.set(93.8, 7.5, -92);
    hospSign.rotation.y = -Math.PI / 2;
    this.scene.add(hospSign);
  }

  buildTramsAndFerries() {
    const createTram = (axis, x, z, minC, maxC) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(2.3, 2.5, 8.6),
        new THREE.MeshStandardMaterial({ color: 0xf2c21a, roughness: 0.35, metalness: 0.25 })
      );
      body.position.y = 1.65;
      body.castShadow = true;
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(2.34, 0.75, 8.65),
        new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.5 })
      );
      top.position.y = 2.65;
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.36, 0.85, 7.6),
        new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffc864, emissiveIntensity: 0.5 })
      );
      stripe.position.y = 2.05;
      const panto = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.3, 1.2), this.materials.iron);
      panto.position.y = 3.55;
      g.add(body, top, stripe, panto);
      if (axis === 'ew') g.rotation.y = Math.PI / 2;
      g.position.set(x, this.roadHeights.straightRoad, z);
      this.scene.add(g);
      this.trams.push({ mesh: g, axis, x, z, dir: 1, minC, maxC, speed: 9.5 });
    };

    createTram('ew', -60, 40, -145, 150);
    createTram('ns', 78, -20, -125, 185);

    for (let i = 0; i < 2; i++) {
      const fg = new THREE.Group();
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(22, 3.2, 8.5),
        new THREE.MeshStandardMaterial({ color: 0xe66424, roughness: 0.45, metalness: 0.18 })
      );
      hull.position.y = 1.2;
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(15.5, 3.2, 7.2),
        new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.42 })
      );
      cabin.position.y = 4.2;
      const winBand = new THREE.Mesh(
        new THREE.BoxGeometry(14.2, 1.15, 7.32),
        new THREE.MeshStandardMaterial({ color: 0x26394d, emissive: 0xffd584, emissiveIntensity: 0.65, roughness: 0.2 })
      );
      winBand.position.y = 4.4;
      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 1.9, 5.2),
        new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.4 })
      );
      bridge.position.set(0, 6.6, 0);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 3.6, 6), this.materials.iron);
      mast.position.set(0, 8.8, 0);
      const wake = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 6.4),
        new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.34, depthWrite: false })
      );
      wake.rotation.x = -Math.PI / 2;
      wake.position.set(i === 0 ? -18 : 18, 0.08, 0);
      fg.add(hull, cabin, winBand, bridge, mast, wake);
      fg.position.set(i === 0 ? -100 : 120, -0.6, 285 + i * 65);
      this.scene.add(fg);
      this.ferries.push({ mesh: fg, wake, dir: i === 0 ? 1 : -1, speed: 6 + i * 2 });
    }

    // Terminal fluvial de Cacilhas na Margem Sul (entre as arribas em x = -107)
    const cacPier = new THREE.Mesh(new THREE.BoxGeometry(16, 1.2, 16), this.materials.woodBoardwalk);
    cacPier.position.set(-107, 0.2, 567);
    const cacRoof = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.7, 9),
      new THREE.MeshStandardMaterial({ color: 0x1e4a73, roughness: 0.5 })
    );
    cacRoof.position.set(-107, 5.2, 571);
    const cacSign = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 2.4),
      new THREE.MeshBasicMaterial({ map: this.textures.signTex('#e66424', '#ffffff', 'CAIS DE CACILHAS', 'TRANSTEJO • ALMADA') })
    );
    cacSign.position.set(-107, 5.4, 566.4);
    cacSign.rotation.y = Math.PI;
    this.scene.add(cacPier, cacRoof, cacSign);

    // 6 Veleiros e embarcações ancoradas junto à Ribeira das Naus / Terreiro do Paço
    const boatHullColors = [0xf4f5f7, 0x1e3f66, 0xa82828, 0xf2eee4, 0x265c4b, 0xd4a448];
    const boatSpots = [
      [-155, 244, 0.35],
      [-86, 248, -0.4],
      [-32, 242, 0.2],
      [38, 246, -0.25],
      [96, 244, 0.55],
      [164, 249, -0.5]
    ];
    boatSpots.forEach(([bx, bz, byaw], bi) => {
      const bg = new THREE.Group();
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 1.3, 9.2),
        new THREE.MeshStandardMaterial({ color: boatHullColors[bi % boatHullColors.length], roughness: 0.42 })
      );
      hull.position.y = 0.25;
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 1.15, 4.2),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
      );
      cabin.position.set(0, 1.35, -0.4);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 9.2, 6), this.materials.limestone);
      mast.position.set(0, 5.2, 0.6);
      const sail = new THREE.Mesh(
        new THREE.ConeGeometry(2.1, 6.8, 3),
        new THREE.MeshStandardMaterial({ color: 0xfaf7ef, roughness: 0.85, side: THREE.DoubleSide })
      );
      sail.scale.set(0.18, 1.0, 1.0);
      sail.position.set(0, 5.4, -0.6);
      bg.add(hull, cabin, mast, sail);
      bg.position.set(bx, -1.05, bz);
      bg.rotation.y = byaw;
      this.scene.add(bg);
      this.addOBBCollider(bx, bz, 3.2, 9.2, byaw, 3.5, 'Veleiro', -2);
      this.animatedMeshes.push({ type: 'boat', mesh: bg, baseY: -1.05, phase: bi * 1.15 });
    });
  }

  sampleRampProfile(r, s) {
    const ss = Math.max(0, Math.min(r.l, s));
    if (ss <= r.bevelLen) {
      const u = ss / r.bevelLen;
      const slope = r.tanAngle * u;
      const elevation = 0.5 * r.bevelLen * r.tanAngle * u * u;
      return { elevation, y: r.baseY + elevation, slope, pitch: Math.atan(slope) };
    }
    const bevelRise = 0.5 * r.bevelLen * r.tanAngle;
    const elevation = Math.min(r.height, bevelRise + (ss - r.bevelLen) * r.tanAngle);
    return { elevation, y: r.baseY + elevation, slope: r.tanAngle, pitch: r.angleRad };
  }

  createRampGeometry(r) {
    const hw = r.w / 2;
    const hl = r.l / 2;
    const sList = [];
    const bevelSegs = 8;
    const mainSegs = 4;
    for (let i = 0; i <= bevelSegs; i++) sList.push((r.bevelLen * i) / bevelSegs);
    for (let i = 1; i <= mainSegs; i++) sList.push(r.bevelLen + ((r.l - r.bevelLen) * i) / mainSegs);

    const pos = [];
    const uv = [];
    const tri = (a, b, c) => {
      for (const v of [a, b, c]) {
        pos.push(v.x, v.y, v.z);
        uv.push(v.u, v.v);
      }
    };
    const V = (x, y, z, u, v) => ({ x, y, z, u, v });
    const TEX = 2.4;

    for (let i = 0; i < sList.length - 1; i++) {
      const s0 = sList[i];
      const s1 = sList[i + 1];
      const e0 = this.sampleRampProfile(r, s0).elevation;
      const e1 = this.sampleRampProfile(r, s1).elevation;
      const z0 = hl - s0;
      const z1 = hl - s1;

      const TL0 = V(-hw, e0, z0, 0, s0 / TEX);
      const TR0 = V(hw, e0, z0, 1, s0 / TEX);
      const TL1 = V(-hw, e1, z1, 0, s1 / TEX);
      const TR1 = V(hw, e1, z1, 1, s1 / TEX);
      tri(TL0, TR0, TR1);
      tri(TL0, TR1, TL1);

      const BL0 = V(-hw, 0, z0, s0 / TEX, 0);
      const BL1 = V(-hw, 0, z1, s1 / TEX, 0);
      const SL0 = V(-hw, e0, z0, s0 / TEX, e0 / TEX);
      const SL1 = V(-hw, e1, z1, s1 / TEX, e1 / TEX);
      tri(SL0, BL1, BL0);
      tri(SL0, SL1, BL1);

      const BR0 = V(hw, 0, z0, s0 / TEX, 0);
      const BR1 = V(hw, 0, z1, s1 / TEX, 0);
      const SR0 = V(hw, e0, z0, s0 / TEX, e0 / TEX);
      const SR1 = V(hw, e1, z1, s1 / TEX, e1 / TEX);
      tri(SR0, BR0, BR1);
      tri(SR0, BR1, SR1);
    }

    const eTop = this.sampleRampProfile(r, r.l).elevation;
    const bTL = V(-hw, eTop, -hl, 0, eTop / TEX);
    const bTR = V(hw, eTop, -hl, 1, eTop / TEX);
    const bBL = V(-hw, 0, -hl, 0, 0);
    const bBR = V(hw, 0, -hl, 1, 0);
    tri(bTL, bBR, bBL);
    tri(bTL, bTR, bBR);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    return geo;
  }

  addRampContextProps(group, r) {
    const hw = r.w / 2;
    const hl = r.l / 2;
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.6 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.6 });
    const addCone = (lx, lz) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.72, 8), coneMat);
      cone.position.set(lx, 0.36, lz);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.12, 8), whiteMat);
      band.position.set(lx, 0.38, lz);
      group.add(cone, band);
    };
    const addBarrier = (lx, lz) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 2.4), coneMat);
      b.position.set(lx, 0.62, lz);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 2.4), whiteMat);
      stripe.position.set(lx, 0.68, lz);
      const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 0.1), this.materials.iron);
      leg1.position.set(lx, 0.2, lz - 0.9);
      const leg2 = leg1.clone();
      leg2.position.z = lz + 0.9;
      group.add(b, stripe, leg1, leg2);
    };
    const addSign = (lx, lz, title, sub) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), this.materials.iron);
      post.position.set(lx, 1.3, lz);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(2.8, 0.9),
        new THREE.MeshBasicMaterial({ map: this.textures.signTex('#d9731a', '#111111', title, sub), side: THREE.DoubleSide })
      );
      sign.position.set(lx, 2.5, lz);
      group.add(post, sign);
    };

    if (r.context === 'roadworks') {
      for (let k = 0; k < 4; k++) {
        const lz = hl + 1.4 + k * 1.7;
        const off = hw + 0.5 + k * 0.28;
        addCone(-off, lz);
        addCone(off, lz);
      }
      for (const sx of [-1, 1]) {
        addBarrier(sx * (hw + 0.7), hl - 1.4);
        addBarrier(sx * (hw + 0.7), -hl + 1.4);
      }
      addSign(hw + 1.7, hl + 3.5, 'OBRAS', 'RAMPA DE TRABALHO');
    } else if (r.context === 'docks') {
      addCone(-(hw + 0.5), hl + 1.2);
      addCone(hw + 0.5, hl + 1.2);
      addSign(hw + 1.6, hl + 3.2, 'DOCAS', 'CARGA & DESCARGA');
    } else {
      addCone(-(hw + 0.5), hl + 1.2);
      addCone(hw + 0.5, hl + 1.2);
      addSign(hw + 1.5, hl + 3.0, 'SALTO', 'RAMPA ACROBÁTICA');
    }
  }

  addStuntRamp(id, name, x, z, w, angleDeg, yaw, height, baseY = null, context = 'roadworks') {
    const resolvedBaseY = baseY !== null ? baseY : this.getStaticSurfaceHeight(x, z);
    const clampedW = Math.max(3.2, Math.min(4.8, w));
    const clampedDeg = Math.max(12, Math.min(22, angleDeg));
    const angleRad = (clampedDeg * Math.PI) / 180;
    const tanAngle = Math.tan(angleRad);
    const run = height / tanAngle;
    const bevelLen = Math.min(1.7, 0.35 * run);
    const l = run + 0.5 * bevelLen;

    const r = { id, name, x, z, w: clampedW, l, yaw, height, baseY: resolvedBaseY, angleDeg: clampedDeg, angleRad, tanAngle, bevelLen, context };

    const group = new THREE.Group();
    const rampMesh = new THREE.Mesh(
      this.createRampGeometry(r),
      new THREE.MeshStandardMaterial({ map: this.textures.rampStripes, roughness: 0.75 })
    );
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    group.add(rampMesh);

    const startP = this.sampleRampProfile(r, bevelLen);
    const dz = r.l - bevelLen;
    const dy = r.height - startP.elevation;
    const railLen = Math.hypot(dz, dy);
    const railTilt = Math.atan2(dy, dz);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe6b94c, roughness: 0.6 });
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, railLen), railMat);
      rail.position.set(sx * (clampedW / 2 - 0.06), startP.elevation + dy / 2 + 0.07, l / 2 - bevelLen - dz / 2);
      rail.rotation.x = railTilt;
      group.add(rail);
    }

    const baseLine = new THREE.Mesh(
      new THREE.PlaneGeometry(clampedW, 0.28),
      new THREE.MeshBasicMaterial({
        color: 0xf5c518,
        polygonOffset: true,
        polygonOffsetFactor: -10,
        polygonOffsetUnits: -10
      })
    );
    baseLine.rotation.x = -Math.PI / 2;
    baseLine.position.set(0, 0.015, l / 2 + 0.3);
    group.add(baseLine);

    this.addRampContextProps(group, r);

    group.position.set(x, resolvedBaseY, z);
    group.rotation.y = yaw;
    this.scene.add(group);
    this.ramps.push(r);
  }

  buildStuntRamps() {
    this.addStuntRamp(1, 'Salto da Praça do Comércio', 24, 174, 4.2, 16.5, 0, 2.0, 0, 'alley');
    this.addStuntRamp(2, 'Salto da Ribeira das Naus', -18, 204, 3.8, 16, Math.PI / 2, 1.95, this.roadHeights.straightRoad, 'roadworks');
    this.addStuntRamp(3, 'Salto do IC20 (Caparica)', -298, 668, 3.8, 15.5, Math.PI / 2, 1.9, 10 + this.roadHeights.straightRoad, 'roadworks');
    this.addStuntRamp(4, 'Salto da Av. da Liberdade', 6.4, -96, 3.6, 15.5, 0, 1.85, this.roadHeights.straightRoad, 'roadworks');
    this.addStuntRamp(5, 'Salto Diagonal Almirante Reis', 148, -195, 3.8, 16.5, -0.48, 2.0, null, 'roadworks');
    this.addStuntRamp(6, 'Salto das Docas de Alcântara', -167.5, 152, 3.8, 16, 0, 1.9, null, 'docks');
  }

  addStreetLamp(x, z, withPointLight = false, baseY = null, yaw = 0) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 7.2, 6), this.materials.iron);
    pole.position.y = 3.6;
    g.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.14), this.materials.iron);
    arm.position.set(0.52, 7.22, 0);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.34, 8), this.materials.iron);
    cap.position.set(1.05, 7.36, 0);
    g.add(arm, cap);

    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffeba8, emissive: 0xffc864, emissiveIntensity: 0.4 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), bulbMat);
    bulb.position.set(1.05, 7.05, 0);
    g.add(bulb);

    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(3.6, 7.2, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd280,
        transparent: true,
        opacity: 0.085,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    cone.position.set(1.05, 3.55, 0);
    cone.visible = false;
    g.add(cone);

    let pointLight = null;
    if (withPointLight) {
      pointLight = new THREE.PointLight(0xffcb78, 0.3, 30);
      pointLight.position.set(1.05, 6.9, 0);
      g.add(pointLight);
    }

    const sy = baseY !== null ? baseY : this.getStaticSurfaceHeight(x, z);
    g.position.set(x, sy, z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.instancer.add('contactShadow', x, sy + 0.018, z, 1.45, 1, 1.45, 0);
    this.streetLights.push({ bulbMat, cone, pointLight });
  }

  addTrafficLight(x, z, axis) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 6.1, 6), this.materials.iron);
    pole.position.y = 3.05;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.16, 0.16), this.materials.iron);
    arm.position.set(-1.1, 5.95, 0);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.65, 0.62), new THREE.MeshStandardMaterial({ color: 0x16171c }));
    box.position.set(-2.15, 5.25, 0);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.82), new THREE.MeshStandardMaterial({ color: 0x101116 }));
    hood.position.set(-2.15, 6.12, 0.12);
    const redMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff2222, emissiveIntensity: 0.1 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0x554400, emissive: 0xffcc22, emissiveIntensity: 0.1 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x005511, emissive: 0x22ee55, emissiveIntensity: 2.0 });
    const r = new THREE.Mesh(new THREE.SphereGeometry(0.19, 6, 6), redMat);
    r.position.set(-2.15, 5.75, 0.27);
    const y = new THREE.Mesh(new THREE.SphereGeometry(0.19, 6, 6), yellowMat);
    y.position.set(-2.15, 5.25, 0.27);
    const gr = new THREE.Mesh(new THREE.SphereGeometry(0.19, 6, 6), greenMat);
    gr.position.set(-2.15, 4.75, 0.27);
    g.add(pole, arm, box, hood, r, y, gr);
    if (axis === 'ew') g.rotation.y = Math.PI / 2;
    g.position.set(x, this.getStaticSurfaceHeight(x, z), z);
    this.scene.add(g);
    this.trafficLights.push({ axis, redMat, yellowMat, greenMat });
  }

  addFireHydrant(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.25, 0.92, 8),
      new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.45 })
    );
    body.position.y = 0.46;
    const jetMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.55, 5.2, 8),
      new THREE.MeshBasicMaterial({ color: 0x99e6ff, transparent: true, opacity: 0.65 })
    );
    jetMesh.position.y = 2.6;
    jetMesh.visible = false;
    g.add(body, jetMesh);
    const hyY = this.getStaticSurfaceHeight(x, z);
    g.position.set(x, hyY, z);
    this.scene.add(g);
    this.instancer.add('contactShadow', x, hyY + 0.018, z, 0.95, 1, 0.95, 0);
    this.hydrants.push({ x, z, mesh: g, body, jetMesh, broken: false, sprayTimer: 0 });
  }

  buildStreetFurnitureAndLights() {
    // Passeio marítimo ribeirinho 3D ao longo da Ribeira das Naus (Y = 0.15)
    this.createExtrudedSidewalkPoly([
      { x: -290, z: 215.5 },
      { x: -290, z: 220.2 },
      { x: 290, z: 220.2 },
      { x: 290, z: 215.5 }
    ], 0);

    let sigCount = 0;
    for (const n of this.northGraph.nodes) {
      if (n.adj.length < 4) continue;
      if (Math.hypot(n.x, n.z + 242) < 38) continue;
      if (Math.abs(n.x) < 10 && Math.abs(n.z - 122) < 10) continue;
      sigCount++;
      if (sigCount > 18) break;
      this.addTrafficLight(n.x + 8.6, n.z + 8.6, 'ns');
      this.addTrafficLight(n.x - 8.6, n.z - 8.6, 'ew');
      this.addFireHydrant(n.x - 8.8, n.z + 9.2);
    }

    for (let x = -280; x <= 280; x += 52) {
      this.addStreetLamp(x, 217, x === 0 || x === 104 || x === -156);
      if (Math.abs(x) > 48) {
        if ((Math.abs(x) / 52) % 2 === 0) {
          this.addPalmTree(x + 18, this.roadHeights.sidewalk, 217.6, 0.96);
        } else {
          this.addInstancedTree(x + 18, this.roadHeights.sidewalk, 217.5, 0.9, 0x366d2e);
        }
      }
    }

    // Quiosques ribeirinhos & pilaretes na Ribeira das Naus
    this.addLisbonKiosk(-50, this.roadHeights.sidewalk, 217.8, 0x1b4d36);
    this.addLisbonKiosk(52, this.roadHeights.sidewalk, 217.8, 0x234466);
    for (let bx = -270; bx <= 270; bx += 14) {
      if (Math.abs(bx) < 12) continue;
      this.instancer.add('urbanProp', bx, this.roadHeights.sidewalk + 0.4, 216.0, 0.16, 0.8, 0.16, 0, 0x2a2f38);
    }

    // Abrigos de paragem de autocarro/elétrico (Carris) em passeios largos
    const shelterSpots = [
      [-86, 217.2, 0],
      [96, 217.2, 0],
      [-16, -92, Math.PI / 2],
      [16, -92, -Math.PI / 2],
      [-430, 742, Math.PI / 2],
      [-350, 796, 0]
    ];
    for (const [sx, sz, syaw] of shelterSpots) {
      const baseY = sz > 580 ? 10 : 0;
      if (this.isInKeepoutZone(sx, sz, 2.5, baseY)) continue;
      const shY = this.getStaticSurfaceHeight(sx, sz, baseY);
      this.instancer.add('urbanProp', sx, shY + 2.45, sz, 4.2, 0.16, 1.5, syaw, 0x2c3440);
      this.instancer.add('urbanProp', sx, shY + 1.25, sz, 4.0, 2.3, 0.12, syaw, 0x7aa2bf);
      this.instancer.add('urbanProp', sx, shY + 0.45, sz, 2.6, 0.45, 0.52, syaw, 0x6b482b);
    }

    // Pinheiros-mansos no Parque Eduardo VII
    for (const [ex, ez] of [[-28, -305], [-38, -335], [22, -312], [32, -342]]) {
      this.addPineTree(ex, 0.02, ez, 1.05);
    }

    this.addStreetLamp(70, -290, true);
    this.addStreetLamp(-110, -240, true);
    this.addStreetLamp(-372, 800, true);
  }

  buildPedestrianNavigationSystem() {
    this.crosswalks = [];
    this.pedPlazas.push(
      { minX: -53, maxX: 53, minZ: 142, maxZ: 194, y: 0 },
      { minX: -54, maxX: 54, minZ: -29, maxZ: 29, y: 0 },
      { minX: -290, maxX: 290, minZ: 215.5, maxZ: 219.8, y: 0 },
      { minX: -400, maxX: -366, minZ: 813, maxZ: 817.5, y: 10 },
      { minX: -346, maxX: -262, minZ: 749, maxZ: 796, y: 10 }
    );

    const nodes = [];
    const edges = [];
    const sidewalkEdges = [];

    const addNode = (x, z, y = 0, tag = 'sidewalk') => {
      if (!this.isValidPedestrianSpawn(x, z, y)) return null;
      for (const existing of nodes) {
        if (Math.abs(existing.y - y) < 2 && Math.hypot(existing.x - x, existing.z - z) < 3.2) {
          return existing;
        }
      }
      const node = { id: nodes.length, x, z, y, tag, neighbors: [] };
      nodes.push(node);
      return node;
    };

    const linkNodes = (a, b, type, crossAxis = null) => {
      if (!a || !b || a === b) return;
      if (a.neighbors.some((nb) => nb.node === b)) return;
      if (this.isLineBlocked(a.x, a.z, b.x, b.z, a.y)) return;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 1.5 || len > 135) return;

      if (type === 'sidewalk') {
        for (let s = 1; s <= 7; s++) {
          const t = s / 8;
          const sx = a.x + (b.x - a.x) * t;
          const sz = a.z + (b.z - a.z) * t;
          if (!this.isPedestrianWalkable(sx, sz, a.y, false)) return;
        }
      } else if (type === 'crosswalk') {
        const pad = 2.2;
        this.crosswalks.push({
          minX: Math.min(a.x, b.x) - pad,
          maxX: Math.max(a.x, b.x) + pad,
          minZ: Math.min(a.z, b.z) - pad,
          maxZ: Math.max(a.z, b.z) + pad,
          axis: crossAxis || 'ew',
          y: a.y
        });
      }

      const edge = { a, b, type, crossAxis, len };
      edges.push(edge);
      if (type === 'sidewalk') sidewalkEdges.push(edge);
      a.neighbors.push({ node: b, type, crossAxis, len });
      b.neighbors.push({ node: a, type, crossAxis, len });
    };

    for (const block of this.urbanBlocks || []) {
      const sidewalkRing = insetPolygon(block.poly, -1.05);
      const ringNodes = [];
      for (const pt of sidewalkRing) {
        const n = addNode(pt.x, pt.z, block.y, 'sidewalk');
        if (n) ringNodes.push(n);
      }
      for (let i = 0; i < ringNodes.length; i++) {
        linkNodes(ringNodes[i], ringNodes[(i + 1) % ringNodes.length], 'sidewalk');
      }
    }

    for (const pk of this.parks) {
      const cNode = addNode(pk.center.x, pk.center.z, pk.y, 'plaza');
      for (const w of pk.walkways) {
        const edgeNode = addNode(w.x1, w.z1, pk.y, 'plaza');
        linkNodes(edgeNode, cNode, 'sidewalk');
      }
    }

    const plazaChains = [
      [[-36, 150, 0], [36, 150, 0], [36, 184, 0], [-36, 184, 0], [-36, 150, 0]],
      [[-32, -22, 0], [32, -22, 0], [32, 22, 0], [-32, 22, 0], [-32, -22, 0]],
      [[-400, 815, 10], [-370, 815, 10]],
      [[-346, 794, 10], [-346, 754, 10]]
    ];
    for (const ch of plazaChains) {
      let prev = null;
      for (const [px, pz, py] of ch) {
        const cur = addNode(px, pz, py, 'plaza');
        if (prev && cur) linkNodes(prev, cur, 'sidewalk');
        prev = cur || prev;
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        if (Math.abs(a.y - b.y) > 2) continue;
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        if (d >= 11 && d <= 29) {
          if (a.neighbors.filter((e) => e.type === 'crosswalk').length >= 2) continue;
          if (b.neighbors.filter((e) => e.type === 'crosswalk').length >= 2) continue;
          const crossAxis = Math.abs(b.x - a.x) > Math.abs(b.z - a.z) ? 'ew' : 'ns';
          linkNodes(a, b, 'crosswalk', crossAxis);
        }
      }
    }

    this.pedGraph = { nodes, edges, sidewalkEdges };
  }

  pickTrafficSpawn(nearX, nearZ, nearY = 0) {
    const targetY = nearZ >= 580 || nearY >= 6 ? 10 : 0;
    const pool = this.trafficNetwork.directedEdges.filter((de) => {
      if (Math.abs(de.y - targetY) > 3 || de.len < 22) return false;
      const mx = (de.uNode.x + de.vNode.x) * 0.5;
      const mz = (de.uNode.z + de.vNode.z) * 0.5;
      const d = Math.hypot(mx - nearX, mz - nearZ);
      return d >= 38 && d <= 265;
    });
    if (pool.length === 0) return null;

    const weighted = [];
    for (const de of pool) {
      weighted.push(de);
      if (de.tier === 'avenue') weighted.push(de, de);
    }
    const edge = weighted[Math.floor(Math.random() * weighted.length)];
    const laneOffset = edge.lanes[Math.floor(Math.random() * edge.lanes.length)];
    const t = 0.22 + Math.random() * 0.56;
    const x = edge.uNode.x + edge.ux * (edge.len * t) + edge.rnx * laneOffset;
    const z = edge.uNode.z + edge.uz * (edge.len * t) + edge.rnz * laneOffset;
    return { edge, laneOffset, x, z, y: edge.y + this.roadHeights.straightRoad, yaw: edge.yaw };
  }

  pickNextTrafficEdge(curEdge, prevLaneOffset = 3.1) {
    if (!curEdge || !curEdge.nextEdges || curEdge.nextEdges.length === 0) return null;
    const weighted = [];
    for (const ne of curEdge.nextEdges) {
      const dot = curEdge.ux * ne.ux + curEdge.uz * ne.uz;
      weighted.push(ne);
      if (dot > 0.65) weighted.push(ne, ne, ne);
      else if (ne.tier === 'avenue') weighted.push(ne);
    }
    const nextEdge = weighted[Math.floor(Math.random() * weighted.length)];
    const laneOffset =
      nextEdge.lanes.length > 1 && prevLaneOffset > 4.5
        ? nextEdge.lanes[1]
        : nextEdge.lanes[Math.floor(Math.random() * nextEdge.lanes.length)];
    return { edge: nextEdge, laneOffset };
  }

  findNearestTrafficEdge(x, z, y = 0) {
    let best = null;
    let bestDist = Infinity;
    for (const de of this.trafficNetwork.directedEdges) {
      if (Math.abs(de.y - y) > 5) continue;
      const d = distToSeg2D(x, z, de.uNode.x, de.uNode.z, de.vNode.x, de.vNode.z);
      if (d < bestDist) {
        bestDist = d;
        best = de;
      }
    }
    return best;
  }

  isInsideCollider(x, z, radius = 0.55, y = 0) {
    for (const c of this.colliders) {
      if (y > c.height + 0.5) continue;
      if (x + radius <= c.minX || x - radius >= c.maxX || z + radius <= c.minZ || z - radius >= c.maxZ) continue;
      if (!c.isOBB) return true;

      const dx = x - c.cx;
      const dz = z - c.cz;
      const lx = dx * c.cos - dz * c.sin;
      const lz = dx * c.sin + dz * c.cos;
      if (Math.abs(lx) < c.hw + radius && Math.abs(lz) < c.hd + radius) return true;
    }
    return false;
  }

  isOnCrosswalk(x, z, y = 0) {
    for (const cw of this.crosswalks) {
      if (Math.abs(y - cw.y) > 3) continue;
      if (x >= cw.minX && x <= cw.maxX && z >= cw.minZ && z <= cw.maxZ) return cw;
    }
    return null;
  }

  isInPedestrianPlaza(x, z, y = 0) {
    for (const pl of this.pedPlazas) {
      if (Math.abs(y - pl.y) > 3) continue;
      if (x < pl.minX || x > pl.maxX || z < pl.minZ || z > pl.maxZ) continue;
      if (!pl.poly || pointInPoly(x, z, pl.poly)) return true;
    }
    return false;
  }

  isOnRoadAsphalt(x, z, y = 0, margin = 0.2) {
    if (x >= -234.5 && x <= -213.5 && z >= 124 && z <= 590 && (z >= 218 || y >= 4)) return true;
    if (x >= -214.5 && x <= -152 && z >= 184.5 && z <= 199.5) return true;

    for (const r of this.roads) {
      const ry = r.y || 0;
      if (Math.abs(y - ry) > 4) continue;
      if (r.isCircle) {
        const dist = Math.hypot(x - r.x, z - r.z);
        if (dist >= 14.5 - margin && dist <= r.w * 0.5 + margin) return true;
        continue;
      }
      if (r.tier === 'alley') continue;
      if (r.isSegment) {
        const d = distToSeg2D(x, z, r.x1, r.z1, r.x2, r.z2);
        if (d <= r.asphaltHalfW + margin) return true;
      }
    }
    return false;
  }

  getPedestrianArea(x, z, y = 0) {
    if (z > 219.5 && z < 588.5) return 'blocked';
    if (z <= 219.5 && (x < -368 || x > 368 || z < -408)) return 'blocked';
    if (z >= 588.5 && (x < -466 || x > -95 || z > 858)) return 'blocked';

    if (this.isInsideCollider(x, z, 0.55, y)) return 'blocked';
    if (this.isInPedestrianPlaza(x, z, y)) return 'plaza';

    if (this.isOnRoadAsphalt(x, z, y, 0.18)) {
      if (this.isOnCrosswalk(x, z, y)) return 'crosswalk';
      return 'road';
    }
    return 'sidewalk';
  }

  isValidPedestrianSpawn(x, z, y = 0) {
    const area = this.getPedestrianArea(x, z, y);
    return area === 'sidewalk' || area === 'plaza';
  }

  isPedestrianWalkable(x, z, y = 0, allowCrosswalk = true) {
    const area = this.getPedestrianArea(x, z, y);
    if (area === 'sidewalk' || area === 'plaza') return true;
    if (allowCrosswalk && area === 'crosswalk') return true;
    return false;
  }

  findNearestPedestrianPoint(x, z, y = 0, maxRadius = 34) {
    if (this.isValidPedestrianSpawn(x, z, y)) return { x, z, y: this.getGroundHeight(x, z, y).y };
    for (let rad = 1.6; rad <= maxRadius; rad += 2.0) {
      const steps = 16;
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const cx = x + Math.cos(ang) * rad;
        const cz = z + Math.sin(ang) * rad;
        const gy = this.getGroundHeight(cx, cz, y).y;
        if (this.isValidPedestrianSpawn(cx, cz, gy)) {
          return { x: cx, z: cz, y: gy };
        }
      }
    }
    const node = this.findNearestPedNode(x, z, y);
    return node ? { x: node.x, z: node.z, y: this.getGroundHeight(node.x, node.z, node.y).y } : null;
  }

  findNearestPedNode(x, z, y = 0) {
    let best = null;
    let bestDist = Infinity;
    for (const n of this.pedGraph.nodes) {
      if (Math.abs(n.y - y) > 5) continue;
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  getRandomPedestrianSpawnNear(px, pz, py = 0, minDist = 30, maxDist = 115) {
    const edges = this.pedGraph.sidewalkEdges;
    if (edges.length === 0) return null;

    const candidates = [];
    for (const e of edges) {
      if (Math.abs(e.a.y - py) > 5) continue;
      const mx = (e.a.x + e.b.x) * 0.5;
      const mz = (e.a.z + e.b.z) * 0.5;
      const d = Math.hypot(mx - px, mz - pz);
      if (d <= maxDist + e.len * 0.5 && d >= Math.max(0, minDist - e.len * 0.5)) {
        candidates.push(e);
      }
    }

    const pool = candidates.length > 0 ? candidates : edges.filter((e) => Math.abs(e.a.y - py) <= 5);
    for (let attempt = 0; attempt < 24; attempt++) {
      const edge = pool[Math.floor(Math.random() * pool.length)];
      if (!edge) break;
      const t = 0.12 + Math.random() * 0.76;
      const sx = edge.a.x + (edge.b.x - edge.a.x) * t;
      const sz = edge.a.z + (edge.b.z - edge.a.z) * t;
      const sy = this.getGroundHeight(sx, sz, edge.a.y).y;
      const distP = Math.hypot(sx - px, sz - pz);
      if (distP >= minDist && distP <= maxDist && this.isValidPedestrianSpawn(sx, sz, edge.a.y)) {
        return { x: sx, z: sz, y: sy, nodeA: edge.a, nodeB: edge.b };
      }
    }
    return null;
  }

  buildWaypointBeacon() {
    const geo = new THREE.CylinderGeometry(1.1, 2.2, 105, 14, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf5b942,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.waypointBeacon = new THREE.Mesh(geo, mat);
    this.waypointBeacon.position.set(this.groveMarkerPos.x, 52.5, this.groveMarkerPos.z);
    this.scene.add(this.waypointBeacon);
    this.animatedMeshes.push({ type: 'beacon', mesh: this.waypointBeacon });
  }

  setWaypointBeacon(target) {
    if (!target) {
      this.waypointBeacon.visible = false;
      return;
    }
    this.waypointBeacon.visible = true;
    const gy = target.z > 580 ? 10 : 0;
    this.waypointBeacon.position.set(target.x, gy + 52.5, target.z);
    this.waypointBeacon.material.color.set(target.color || '#f5b942');
  }

  update(dt, playerX, playerZ) {
    this.gameHour = (this.gameHour + dt * 0.025) % 24;
    this.applyLightingForHour(this.gameHour);

    this.skyDome.position.set(playerX, 0, playerZ);
    this.sunLight.position.set(playerX - 115, 140, playerZ + 100);
    this.sunLight.target.position.set(playerX, 0, playerZ);
    this.sunLight.target.updateMatrixWorld();

    this.trafficClock = (this.trafficClock + dt) % 14;
    const nsGreen = this.trafficClock < 5.5;
    const nsYellow = this.trafficClock >= 5.5 && this.trafficClock < 7.0;
    const ewGreen = this.trafficClock >= 7.0 && this.trafficClock < 12.5;
    const ewYellow = this.trafficClock >= 12.5;
    this.trafficLightState = { nsGreen, nsYellow, ewGreen, ewYellow };

    for (const tl of this.trafficLights) {
      const green = tl.axis === 'ns' ? nsGreen : ewGreen;
      const yellow = tl.axis === 'ns' ? nsYellow : ewYellow;
      const red = !green && !yellow;
      tl.redMat.emissiveIntensity = red ? 2.2 : 0.08;
      tl.yellowMat.emissiveIntensity = yellow ? 2.2 : 0.08;
      tl.greenMat.emissiveIntensity = green ? 2.2 : 0.08;
    }

    for (const tr of this.trams) {
      if (tr.axis === 'ew') {
        tr.x += tr.dir * tr.speed * dt;
        if (tr.x > tr.maxC || tr.x < tr.minC) tr.dir *= -1;
      } else {
        tr.z += tr.dir * tr.speed * dt;
        if (tr.z > tr.maxC || tr.z < tr.minC) tr.dir *= -1;
      }
      tr.mesh.position.set(tr.x, this.roadHeights.straightRoad, tr.z);
    }

    for (const f of this.ferries) {
      f.mesh.position.x += f.dir * f.speed * dt;
      if (f.mesh.position.x > 340 || f.mesh.position.x < -340) {
        f.dir *= -1;
        if (f.wake) f.wake.position.x = -f.dir * 18;
      }
    }

    for (const c of this.clouds) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 520) c.mesh.position.x = -520;
    }

    const t = performance.now() * 0.001;
    this.tejoWaterY = -1.15 + Math.sin(t * 1.45) * 0.08;
    this.atlanticWaterY = 8.65 + Math.sin(t * 1.45) * 0.12;
    for (const wm of this.waterMaterials) {
      wm.uniforms.uTime.value = t;
    }
    for (const item of this.animatedMeshes) {
      if (item.type === 'ocean') {
        item.mesh.position.y = this.tejoWaterY;
      } else if (item.type === 'atlantic') {
        item.mesh.position.y = this.atlanticWaterY;
      } else if (item.type === 'boat') {
        item.mesh.position.y = item.baseY + Math.sin(t * 1.45 + item.phase) * 0.12;
        item.mesh.rotation.z = Math.sin(t * 1.2 + item.phase) * 0.045;
        item.mesh.rotation.x = Math.cos(t * 0.95 + item.phase) * 0.025;
      } else if (item.type === 'marker') {
        item.mesh.rotation.y += dt * 2.2;
        item.mesh.scale.setScalar(1 + Math.sin(t * 4) * 0.07);
      } else if (item.type === 'beacon') {
        item.mesh.rotation.y += dt * 1.4;
      }
    }

    for (const hy of this.hydrants) {
      if (hy.broken && hy.jetMesh) {
        hy.sprayTimer += dt;
        hy.jetMesh.visible = hy.sprayTimer < 14;
        hy.jetMesh.scale.y = 0.85 + Math.sin(t * 22 + hy.x) * 0.22;
      }
    }
  }

  isTrafficLightGreen(axis) {
    return axis === 'ns' ? this.trafficLightState.nsGreen : this.trafficLightState.ewGreen;
  }

  getFormattedClock() {
    const h = Math.floor(this.gameHour) % 24;
    const m = Math.floor((this.gameHour - Math.floor(this.gameHour)) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  isOnLisbonWaterRamp(x) {
    for (const r of this.waterAccessRamps) {
      if (!r.isSouthBank && x >= r.minX + 0.5 && x <= r.maxX - 0.5) return true;
    }
    return false;
  }

  getWaterLevel(x, z) {
    if (z >= 578 && z <= 860 && x <= -462) {
      return this.atlanticWaterY;
    }
    if (z >= 220 && z < 576 && x >= -430 && x <= 430) {
      return this.tejoWaterY;
    }
    return null;
  }

  findNearestClimbLedge(x, z, waterY) {
    if (waterY === null || x < -366 || x > 366) return null;
    if (z >= 224.0 && z <= 226.0 && !this.isOnLisbonWaterRamp(x)) {
      return { x, y: 0.55, z: 221.6 };
    }
    return null;
  }

  getGroundHeight(x, z, currentY = 0) {
    // 1. Rampas de Salto Acrobático (perfil parabólico sampleRampProfile)
    for (const r of this.ramps) {
      const dx = x - r.x;
      const dz = z - r.z;
      const cos = Math.cos(-r.yaw);
      const sin = Math.sin(-r.yaw);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= r.w / 2 + 0.3 && Math.abs(lz) <= r.l / 2 + 0.3) {
        const s = r.l / 2 - lz;
        const prof = this.sampleRampProfile(r, s);
        if (Math.abs(currentY - prof.y) < 5.5) {
          return {
            y: prof.y,
            onRamp: true,
            rampId: r.id,
            rampName: r.name,
            rampYaw: r.yaw,
            rampPitch: prof.pitch,
            slopeFactor: prof.slope
          };
        }
      }
    }

    // 2A. Rampa Direta da Ribeira das Naus -> Ponte 25 de Abril
    if (x >= -214.5 && x <= -153 && z >= 185 && z <= 199) {
      const sideRise = ((192 - 124) / 116) * 28;
      const t = Math.max(0, Math.min(1, (-154 - x) / 60));
      const rampY = t * sideRise;
      if (x >= -165 || currentY >= rampY - 4.5) {
        return { y: rampY, onRamp: false, onBridge: true, bridgePitch: 0 };
      }
    }

    // 2B. Tabuleiro e Viadutos da Ponte 25 de Abril
    if (x >= -234.5 && x <= -213.5 && z >= 124 && z <= 590) {
      let bridgeY = 28;
      let bridgePitch = 0;
      if (z < 240) {
        bridgeY = ((z - 124) / 116) * 28;
        bridgePitch = Math.atan2(28, 116);
      } else if (z > 525) {
        bridgeY = 28 - ((z - 525) / 65) * 18;
        bridgePitch = -Math.atan2(18, 65);
      }
      if (z <= 138 || (z >= 578 && currentY >= 5.5) || currentY >= bridgeY - 5.5) {
        return { y: bridgeY, onRamp: false, onBridge: true, bridgePitch };
      }
    }

    // 2C. Rampas de Acesso à Água (3 em Lisboa + Cais de Cacilhas em Almada)
    for (const r of this.waterAccessRamps) {
      if (x >= r.minX && x <= r.maxX && z >= r.zStart && z <= r.zEnd) {
        const t = Math.max(0, Math.min(1, (z - r.zStart) / (r.zEnd - r.zStart)));
        const rampY = r.yStart + t * (r.yEnd - r.yStart);
        if (!r.isSouthBank || currentY >= rampY - 2.2) {
          return { y: rampY, onRamp: false };
        }
      }
    }

    // 2D. Paredão de Lisboa e Leito do Rio Tejo
    if (z >= 219.9 && z <= 224.1 && !this.isOnLisbonWaterRamp(x)) {
      return { y: 0.5, onRamp: false };
    }
    if (z > 224.1 && z < 575.5) {
      let bedY = -6.5;
      if (z < 236) {
        const t = (z - 224.1) / (236 - 224.1);
        bedY = -2.6 + t * (-6.5 - -2.6);
      } else if (z > 564) {
        const t = (z - 564) / (575.5 - 564);
        bedY = -6.5 + t * (-3.2 - -6.5);
      }
      return { y: bedY, onRamp: false };
    }

    // 2E. Praia inclinada e Passadiço da Costa da Caparica + Fundo do Oceano Atlântico
    if (z >= 575.5 && z <= 902 && x < -462) {
      if (x >= -506) {
        const beachT = Math.max(0, Math.min(1, (-462 - x) / 56));
        let beachY = 10.0 - beachT * 1.75;
        if (x >= -468.6 && x <= -465.4 && z >= 615 && z <= 858) {
          beachY += 0.14;
        }
        return { y: beachY, onRamp: false };
      }
      if (x >= -546) {
        const tDeep = (-506 - x) / 40;
        return { y: 8.625 - tDeep * (8.625 - 5.4), onRamp: false };
      }
      return { y: 5.4, onRamp: false };
    }

    const baseGround = z >= 575.5 ? 10 : 0;

    // 3. Aterragem em Helipontos / Telhados de Arranha-céus
    if (currentY > baseGround + 6) {
      let highestRoof = baseGround;
      for (const c of this.rooftopPads) {
        if (currentY < c.height - 2.0) continue;
        if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
        const dx = x - c.cx;
        const dz = z - c.cz;
        const lx = dx * c.cos - dz * c.sin;
        const lz = dx * c.sin + dz * c.cos;
        if (Math.abs(lx) <= c.hw && Math.abs(lz) <= c.hd && c.height > highestRoof) {
          highestRoof = c.height;
        }
      }
      if (highestRoof > baseGround) {
        return { y: highestRoof, onRamp: false };
      }
    }

    // 4. Hierarquia Y estrita ao nível do solo (terreno +0.00, estradas +0.02, passeios 3D +0.15)
    return { y: this.getStaticSurfaceHeight(x, z, baseGround), onRamp: false };
  }

  getZoneName(x, z) {
    if (z >= 576 && x < -505) return 'Oceano Atlântico — Costa da Caparica';
    if (z >= 530 && z <= 582 && x >= -192 && x <= -160) return 'Cais de Cacilhas — Almada';
    if (z > 224 && z < 576 && (x < -240 || x > -208)) return 'Rio Tejo — Estuário Lisboa & Almada';
    if (z >= 222 && z <= 585 && x >= -240 && x <= -208) return 'Ponte 25 de Abril — Rio Tejo';
    if (z > 580) {
      if (Math.hypot(x - this.divinaGulaPos.x, z - this.divinaGulaPos.z) < 35) return 'Divina Gula — Monte da Caparica';
      if (x < -446) return 'Praia da Costa da Caparica';
      if (z < 630 && x > -180) return 'Santuário de Cristo Rei — Almada';
      if (z < 635 && x >= -260 && x <= -185) return 'Portagens da Ponte 25 de Abril (A2)';
      if (x > -210) return 'Zona Comercial — Almada & Pragal';
      if (z >= 648 && z <= 692) return 'IC20 — Via Rápida da Caparica';
      if (x > -348 && z > 725) return 'Campus FCT NOVA — Monte da Caparica';
      return 'Zona Residencial — Monte da Caparica';
    }
    if (Math.abs(x) < 68 && z >= 124 && z <= 198) return 'Praça do Comércio (Terreiro do Paço)';
    if (Math.abs(x) < 58 && z >= -34 && z <= 36) return 'Praça do Rossio — Zona Comercial';
    if (Math.abs(x) < 32 && z < -36 && z > -212) return 'Avenida da Liberdade (Boulevard)';
    if (Math.hypot(x, z + 242) < 42) return 'Rotunda do Marquês de Pombal';
    if (x > -65 && x < 55 && z < -275) return 'Parque Eduardo VII — Centro';
    if (z < -145 && x >= -215 && x <= 215) return 'Centro Financeiro (Downtown)';
    if (x > 65 && z < -45 && x < 235) return 'Avenida Almirante Reis — Zona Mista';
    if (x >= 165 && z >= -34 && z <= 42 && x <= 245) return 'Castelo de São Jorge — Alfama';
    if (x > 190 && z >= -42) return 'Zona Industrial & Portuária — Oriente';
    if (x < -205 && z >= 85) return 'Zona Industrial — Docas de Alcântara';
    if (x < -195 && z < 85) return 'Zona Residencial — Estrela & Lapa';
    if (x > 195 && z < -42) return 'Zona Residencial — Colinas da Graça';
    if (x <= -30 && z >= 35 && z < 124) return 'Chiado & Bairro Alto — Zona Comercial';
    return 'Baixa & Alfama — Zona Comercial / Mista';
  }

  segmentHitsCollider2D(x1, z1, x2, z2, c) {
    if (Math.max(x1, x2) < c.minX || Math.min(x1, x2) > c.maxX) return false;
    if (Math.max(z1, z2) < c.minZ || Math.min(z1, z2) > c.maxZ) return false;

    let ax = x1 - c.cx;
    let az = z1 - c.cz;
    let bx = x2 - c.cx;
    let bz = z2 - c.cz;
    if (c.isOBB) {
      const lax = ax * c.cos - az * c.sin;
      const laz = ax * c.sin + az * c.cos;
      const lbx = bx * c.cos - bz * c.sin;
      const lbz = bx * c.sin + bz * c.cos;
      ax = lax;
      az = laz;
      bx = lbx;
      bz = lbz;
    }

    const dx = bx - ax;
    const dz = bz - az;
    let tmin = 0;
    let tmax = 1;

    if (Math.abs(dx) < 1e-6) {
      if (ax < -c.hw || ax > c.hw) return false;
    } else {
      const inv = 1 / dx;
      let t1 = (-c.hw - ax) * inv;
      let t2 = (c.hw - ax) * inv;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }

    if (Math.abs(dz) < 1e-6) {
      if (az < -c.hd || az > c.hd) return false;
    } else {
      const inv = 1 / dz;
      let t1 = (-c.hd - az) * inv;
      let t2 = (c.hd - az) * inv;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }

    return true;
  }

  isLineBlocked(x1, z1, x2, z2, y = 0) {
    for (const c of this.colliders) {
      if (y > c.height + 0.5) continue;
      if (this.segmentHitsCollider2D(x1, z1, x2, z2, c)) return true;
    }
    return false;
  }

  resolveCircleCollision(x, z, radius, y = 0, options = {}) {
    let rx = x;
    let rz = z;
    let collided = false;
    let nx = 0;
    let nz = 0;

    const onBridgeCorridor = x >= -234.5 && x <= -213.5;

    if (options.keepOnLand) {
      if (rz <= 217) {
        rx = Math.max(-368, Math.min(368, rx));
        rz = Math.max(-408, rz);
      } else if (rz < 588) {
        const highEnoughForBridge = rz > 480 ? y >= 8.5 : y >= 14;
        if (onBridgeCorridor && highEnoughForBridge) {
          const minBx = -233.3 + radius;
          const maxBx = -214.7 - radius;
          if (rx < minBx) {
            rx = minBx;
            nx = 1;
          } else if (rx > maxBx) {
            rx = maxBx;
            nx = -1;
          }
        } else {
          if (rz < 400) {
            rz = 217;
            nz = -1;
          } else {
            rz = 588;
            nz = 1;
          }
        }
      } else {
        rx = Math.max(-468, Math.min(-95, rx));
        rz = Math.min(858, rz);
      }
    } else {
      // Limites exteriores com água aberta (Rio Tejo & Oceano Atlântico)
      if (rz < 575.5) {
        rx = Math.max(-368, Math.min(368, rx));
        rz = Math.max(-408, rz);

        // Guardas laterais da Ponte 25 de Abril (só travam à altura do tabuleiro; saltar acima permite mergulhar!)
        if (onBridgeCorridor && rz >= 148) {
          let bridgeY = 28;
          if (rz < 240) {
            bridgeY = ((rz - 124) / 116) * 28;
          } else if (rz > 525) {
            bridgeY = 28 - ((rz - 525) / 65) * 18;
          }
          if (y >= bridgeY - 4.0 && y < bridgeY + 1.35) {
            const minBx = -233.3 + radius;
            const maxBx = -214.7 - radius;
            if (rx < minBx) {
              rx = minBx;
              nx = 1;
            } else if (rx > maxBx && (rz < 184.5 || rz > 199.5)) {
              rx = maxBx;
              nx = -1;
            }
          }
        }

        // Face do paredão de Lisboa vista da água (fora das 3 rampas)
        if (y < -0.15 && !this.isOnLisbonWaterRamp(rx) && rz > 218 && rz < 224.1 + radius) {
          rz = 224.1 + radius;
          nz = 1;
        }
      } else {
        // Margem Sul & Oceano Atlântico
        rx = Math.max(-625, Math.min(-95, rx));
        rz = Math.min(858, rz);
        if (rx < -462 && rz < 581 + radius) {
          rz = 581 + radius;
          nz = 1;
        }
      }

      // Falésia/Arriba de Almada vista da água (fora do corredor da rampa de Cacilhas)
      if (y < 8.8 && rx >= -462) {
        const inCacilhas = rx >= -185.4 && rx <= -166.6;
        if (!inCacilhas && rz > 575.5 - radius && rz < 586) {
          rz = 575.5 - radius;
          nz = -1;
        }
      }

      // Impede atravessar lateralmente por baixo do Cais de Cacilhas
      if (rz >= 541 && rz <= 575.5) {
        const t = Math.max(0, Math.min(1, (rz - 531.5) / (575.5 - 531.5)));
        const rampY = -3.2 + t * 13.2;
        if (y < rampY - 1.2 && rx > -186 - radius && rx < -166 + radius) {
          if (Math.abs(rx - -186) < Math.abs(rx - -166)) {
            rx = -186 - radius;
            nx = -1;
          } else {
            rx = -166 + radius;
            nx = 1;
          }
        }
      }

      // Guardas laterais da rampa da Ribeira das Naus (mantém compatibilidade com condução)
      if (rx >= -214.5 && rx <= -162 && rz >= 184 && rz <= 200 && y >= 2.2) {
        const sideRise = ((192 - 124) / 116) * 28;
        const rampY = Math.max(0, Math.min(1, (-154 - rx) / 60)) * sideRise;
        if (y < rampY + 1.35) {
          const minRz = 185.4 + radius;
          const maxRz = 198.6 - radius;
          if (rz < minRz) {
            rz = minRz;
            nz = 1;
          } else if (rz > maxRz) {
            rz = maxRz;
            nz = -1;
          }
        }
      }
    }

    if (options.keepOnLand && rz >= 148 && rz <= 220 && onBridgeCorridor && y >= 5.2) {
      const minBx = -233.3 + radius;
      const maxBx = -214.7 - radius;
      if (rx < minBx) {
        rx = minBx;
        nx = 1;
      } else if (rx > maxBx && (rz < 184.5 || rz > 199.5)) {
        rx = maxBx;
        nx = -1;
      }
    }

    if (options.keepOnLand && rx >= -214.5 && rx <= -162 && rz >= 184 && rz <= 200 && y >= 2.2) {
      const minRz = 185.4 + radius;
      const maxRz = 198.6 - radius;
      if (rz < minRz) {
        rz = minRz;
        nz = 1;
      } else if (rz > maxRz) {
        rz = maxRz;
        nz = -1;
      }
    }

    // Colisão suave com os cascos dos Cacilheiros (ferries) quando ao nível da água
    if (!options.keepOnLand && y < 3.5) {
      for (const f of this.ferries) {
        const fx = f.mesh.position.x;
        const fz = f.mesh.position.z;
        const hw = 11.0;
        const hd = 4.25;
        const clx = Math.max(-hw, Math.min(rx - fx, hw));
        const clz = Math.max(-hd, Math.min(rz - fz, hd));
        const dlx = rx - fx - clx;
        const dlz = rz - fz - clz;
        const dSq = dlx * dlx + dlz * dlz;
        if (dSq < radius * radius) {
          collided = true;
          if (dSq > 0.0001) {
            const d = Math.sqrt(dSq);
            nx = dlx / d;
            nz = dlz / d;
            rx += nx * (radius - d);
            rz += nz * (radius - d);
          } else {
            nz = rz >= fz ? 1 : -1;
            rz = fz + nz * (hd + radius);
          }
        }
      }
    }

    if (rx !== x || rz !== z) {
      collided = true;
      if (nx === 0 && nz === 0) {
        const ddx = rx - x;
        const ddz = rz - z;
        const dl = Math.hypot(ddx, ddz) || 1;
        nx = ddx / dl;
        nz = ddz / dl;
      }
    }

    for (const c of this.colliders) {
      if (y >= c.height - 0.35) continue;
      if (rx + radius <= c.minX || rx - radius >= c.maxX || rz + radius <= c.minZ || rz - radius >= c.maxZ) continue;

      const dx = rx - c.cx;
      const dz = rz - c.cz;
      const lx = c.isOBB ? dx * c.cos - dz * c.sin : dx;
      const lz = c.isOBB ? dx * c.sin + dz * c.cos : dz;

      const clx = Math.max(-c.hw, Math.min(lx, c.hw));
      const clz = Math.max(-c.hd, Math.min(lz, c.hd));
      const dlx = lx - clx;
      const dlz = lz - clz;
      const distSq = dlx * dlx + dlz * dlz;

      if (distSq < radius * radius) {
        collided = true;
        let lnx = 0;
        let lnz = 0;
        let push = 0;

        if (distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          push = radius - dist;
          lnx = dlx / dist;
          lnz = dlz / dist;
        } else {
          const dLeft = Math.abs(lx + c.hw);
          const dRight = Math.abs(c.hw - lx);
          const dTop = Math.abs(lz + c.hd);
          const dBot = Math.abs(c.hd - lz);
          const m = Math.min(dLeft, dRight, dTop, dBot);
          if (m === dLeft) {
            lnx = -1;
            push = dLeft + radius;
          } else if (m === dRight) {
            lnx = 1;
            push = dRight + radius;
          } else if (m === dTop) {
            lnz = -1;
            push = dTop + radius;
          } else {
            lnz = 1;
            push = dBot + radius;
          }
        }

        const wnx = c.isOBB ? lnx * c.cos + lnz * c.sin : lnx;
        const wnz = c.isOBB ? -lnx * c.sin + lnz * c.cos : lnz;
        rx += wnx * push;
        rz += wnz * push;
        nx = wnx;
        nz = wnz;
      }
    }

    return { x: rx, z: rz, collided, nx, nz };
  }

  clipCameraPosition(tx, ty, tz, cx, cy, cz) {
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const px = tx + (cx - tx) * f;
      const py = ty + (cy - ty) * f;
      const pz = tz + (cz - tz) * f;
      for (const c of this.colliders) {
        if (py >= c.height) continue;
        if (px <= c.minX - 0.3 || px >= c.maxX + 0.3 || pz <= c.minZ - 0.3 || pz >= c.maxZ + 0.3) continue;
        const dx = px - c.cx;
        const dz = pz - c.cz;
        const lx = c.isOBB ? dx * c.cos - dz * c.sin : dx;
        const lz = c.isOBB ? dx * c.sin + dz * c.cos : dz;
        if (Math.abs(lx) < c.hw + 0.3 && Math.abs(lz) < c.hd + 0.3) {
          const safeF = Math.max(0.25, (i - 1) / steps);
          return {
            x: tx + (cx - tx) * safeF,
            y: ty + (cy - ty) * safeF,
            z: tz + (cz - tz) * safeF
          };
        }
      }
    }
    return { x: cx, y: cy, z: cz };
  }
}
