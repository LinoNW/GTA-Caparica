import * as THREE from '../libs/three.module.js';

export const WEAPONS = [
  { id: 'fist', name: 'Punhos', icon: '✊', damage: 28, range: 2.9, cooldown: 0.34, ammo: Infinity, maxAmmo: Infinity, auto: false, spread: 0 },
  { id: 'bat', name: 'Taco de Basebol', icon: '🏏', damage: 58, range: 3.5, cooldown: 0.44, ammo: Infinity, maxAmmo: Infinity, auto: false, spread: 0 },
  { id: 'pistol', name: 'Pistola 9mm', icon: '🔫', damage: 40, range: 80, cooldown: 0.26, ammo: 80, maxAmmo: 250, auto: false, spread: 0.014 },
  { id: 'smg', name: 'Micro-SMG', icon: '💥', damage: 25, range: 68, cooldown: 0.09, ammo: 180, maxAmmo: 600, auto: true, spread: 0.038 },
  { id: 'ak47', name: 'AK-47', icon: '🎯', damage: 45, range: 95, cooldown: 0.115, ammo: 0, maxAmmo: 450, auto: true, spread: 0.024 },
  { id: 'rpg', name: 'Bazuca RPG', icon: '🚀', damage: 240, range: 130, cooldown: 1.1, ammo: 0, maxAmmo: 20, auto: false, spread: 0.004 }
];

export const VEHICLE_SPECS = {
  greenwood: { name: 'Greenwood (Grove)', maxSpeed: 36, accel: 26, turn: 2.55, grip: 7.4, health: 240, color: 0x326e40, w: 2.1, h: 1.35, d: 4.7 },
  lowrider: { name: 'Savanna Lowrider', maxSpeed: 40, accel: 29, turn: 2.75, grip: 6.8, health: 240, color: 0x1e66b8, w: 2.15, h: 1.2, d: 4.85, isLowrider: true },
  infernus: { name: 'Infernus Supercar', maxSpeed: 54, accel: 40, turn: 2.95, grip: 8.6, health: 220, color: 0xd92626, w: 2.2, h: 1.05, d: 4.7, isSports: true },
  sabre: { name: 'Sabre Turbo', maxSpeed: 46, accel: 35, turn: 2.8, grip: 5.8, health: 250, color: 0xd97a1e, w: 2.15, h: 1.25, d: 4.75, isMuscle: true },
  bmx: { name: 'BMX', maxSpeed: 22, accel: 21, turn: 3.4, grip: 10.0, health: 120, color: 0xcc2222, w: 0.75, h: 1.0, d: 1.8, isBike: true },
  ballas: { name: 'Ballas Tahoma', maxSpeed: 38, accel: 27, turn: 2.6, grip: 7.2, health: 220, color: 0x6b2c91, w: 2.1, h: 1.35, d: 4.65, isBallas: true },
  police: { name: 'PSP Lisboa Cruiser', maxSpeed: 44, accel: 33, turn: 2.8, grip: 7.8, health: 280, color: 0x1a3f82, w: 2.15, h: 1.38, d: 4.75, isPolice: true },
  taxi: { name: 'Táxi de Lisboa', maxSpeed: 35, accel: 24, turn: 2.55, grip: 7.5, health: 220, color: 0x1a1c20, w: 2.1, h: 1.38, d: 4.65, isLisbonTaxi: true },
  ambulance: { name: 'Ambulância INEM', maxSpeed: 34, accel: 22, turn: 2.2, grip: 7.0, health: 320, color: 0xf4c41c, w: 2.35, h: 2.15, d: 5.3, isAmbulance: true }
};

const SPEECH_LINES = {
  grove: ['Lisboa é nossa!', 'Tamos juntos, CJ!', 'Grove Street 4 Life!', 'Bora pela Baixa, mano!'],
  ballas: ['Rua errada, otário!', 'Ballas mandam na Baixa!', 'Apanhem o CJ!', 'Sai de Lisboa!'],
  vagos: ['Sai do nosso território!', 'Vagos na zona!', 'Vais pagar por isso!'],
  police: ['PSP! Mãos no ar!', 'Pára o veículo já!', 'Pedimos reforços na Baixa!', 'Alto! Polícia!'],
  swat: ['GOE / SWAT em posição!', 'Alvo armado! Abrir fogo!', 'Neutralizar suspeito!'],
  civilianFlee: ['Socorro!!', 'Chamem a PSP!', 'Este gajo é maluco!', 'Foge!!'],
  carjack: ['Ei! O meu carro!', 'Ladrão! Sai daí!', 'O meu seguro não cobre isto!']
};

export class EntityManager {
  constructor(scene, world, sound, ui) {
    this.scene = scene;
    this.world = world;
    this.sound = sound;
    this.ui = ui;

    this.vehicles = [];
    this.npcs = [];
    this.pickups = [];
    this.projectiles = [];
    this.particles = [];
    this.skidMarks = [];

    this.fireTimer = 0;
    this.pnsCooldown = 0;
    this.cluckCooldown = 0;
    this.policeSpawnTimer = 0;
    this.respawnTimer = 0;
    this.ambientTimer = 0;
    this.skidTimer = 0;
    this.squadShootTimer = 0;

    // Luz dinâmica do clarão do disparo
    this.muzzleLight = new THREE.PointLight(0xffbb44, 0, 14);
    this.scene.add(this.muzzleLight);
    this.muzzleTimer = 0;

    this.initVisualAssets();

    this.player = this.createPlayer();
    this.spawnInitialWorldEntities();
  }

  initVisualAssets() {
    // 1. Textura Gaussiana de soft contact shadow para veículos (chassis + reforço junto às 4 rodas)
    const vCanvas = document.createElement('canvas');
    vCanvas.width = 128;
    vCanvas.height = 256;
    const vCtx = vCanvas.getContext('2d');
    vCtx.clearRect(0, 0, 128, 256);

    const drawSoftOval = (ctx, cx, cy, rx, ry, alpha) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx, ry);
      const g = ctx.createRadialGradient(0, 0, 0.12, 0, 0, 1);
      g.addColorStop(0.0, `rgba(0,0,0,${alpha})`);
      g.addColorStop(0.48, `rgba(0,0,0,${alpha * 0.62})`);
      g.addColorStop(0.82, `rgba(0,0,0,${alpha * 0.18})`);
      g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawSoftOval(vCtx, 64, 128, 56, 118, 0.72);
    drawSoftOval(vCtx, 64, 128, 42, 96, 0.56);
    for (const [wx, wy] of [
      [34, 62],
      [94, 62],
      [34, 194],
      [94, 194]
    ]) {
      drawSoftOval(vCtx, wx, wy, 18, 28, 0.36);
    }
    this.vehicleShadowTex = new THREE.CanvasTexture(vCanvas);
    this.vehicleShadowTex.wrapS = THREE.ClampToEdgeWrapping;
    this.vehicleShadowTex.wrapT = THREE.ClampToEdgeWrapping;
    this.vehicleShadowTex.encoding = THREE.LinearEncoding;

    // 2. Textura Gaussiana de soft contact shadow sob pés de jogador e NPCs
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 64;
    pCanvas.height = 64;
    const pCtx = pCanvas.getContext('2d');
    pCtx.clearRect(0, 0, 64, 64);
    const pGrad = pCtx.createRadialGradient(32, 32, 3, 32, 32, 30);
    pGrad.addColorStop(0.0, 'rgba(0,0,0,0.88)');
    pGrad.addColorStop(0.45, 'rgba(0,0,0,0.52)');
    pGrad.addColorStop(0.78, 'rgba(0,0,0,0.16)');
    pGrad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    pCtx.fillStyle = pGrad;
    pCtx.fillRect(0, 0, 64, 64);
    this.pedShadowTex = new THREE.CanvasTexture(pCanvas);
    this.pedShadowTex.wrapS = THREE.ClampToEdgeWrapping;
    this.pedShadowTex.wrapT = THREE.ClampToEdgeWrapping;
    this.pedShadowTex.encoding = THREE.LinearEncoding;

    // 3. RoughnessMap + NormalMap lineares subtis para pintura automóvel (micro-verniz, desgaste e pó rodoviário)
    const rCanvas = document.createElement('canvas');
    rCanvas.width = 128;
    rCanvas.height = 128;
    const rCtx = rCanvas.getContext('2d');
    rCtx.fillStyle = 'rgb(196,196,196)';
    rCtx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 64; i++) {
      const v = i % 2 === 0 ? 168 + (i % 24) : 216 + (i % 28);
      rCtx.fillStyle = `rgba(${v},${v},${v},0.35)`;
      rCtx.fillRect((i * 29) % 128, (i * 47) % 128, 16 + (i % 18), 14 + (i % 14));
    }
    // Faixa inferior mais fosca simulando pó/salpicos rodoviários nas embaladeiras
    const dustBand = rCtx.createLinearGradient(0, 92, 0, 128);
    dustBand.addColorStop(0, 'rgba(246,246,246,0.0)');
    dustBand.addColorStop(1, 'rgba(246,246,246,0.58)');
    rCtx.fillStyle = dustBand;
    rCtx.fillRect(0, 92, 128, 36);
    this.vehiclePaintRoughTex = new THREE.CanvasTexture(rCanvas);
    this.vehiclePaintRoughTex.wrapS = THREE.RepeatWrapping;
    this.vehiclePaintRoughTex.wrapT = THREE.RepeatWrapping;
    this.vehiclePaintRoughTex.encoding = THREE.LinearEncoding;

    const nCanvas = document.createElement('canvas');
    nCanvas.width = 128;
    nCanvas.height = 128;
    const nCtx = nCanvas.getContext('2d');
    nCtx.fillStyle = '#808080';
    nCtx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1600; i++) {
      const v = 112 + ((i * 37) % 34);
      nCtx.fillStyle = `rgb(${v},${v},${v})`;
      nCtx.fillRect((i * 19) % 128, (i * 53) % 128, 2, 2);
    }
    const src = nCtx.getImageData(0, 0, 128, 128).data;
    const out = nCtx.createImageData(128, 128);
    const dst = out.data;
    const sampleH = (x, y) => src[((((y + 128) & 127) * 128) + ((x + 128) & 127)) * 4] / 255;
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const dX = sampleH(x + 1, y) - sampleH(x - 1, y);
        const dY = sampleH(x, y + 1) - sampleH(x, y - 1);
        const nx = -dX * 1.1;
        const ny = dY * 1.1;
        const inv = 1.0 / Math.hypot(nx, ny, 1.0);
        const idx = (y * 128 + x) * 4;
        dst[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
        dst[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
        dst[idx + 2] = Math.round((1.0 * inv * 0.5 + 0.5) * 255);
        dst[idx + 3] = 255;
      }
    }
    nCtx.putImageData(out, 0, 0);
    this.vehiclePaintNormalTex = new THREE.CanvasTexture(nCanvas);
    this.vehiclePaintNormalTex.wrapS = THREE.RepeatWrapping;
    this.vehiclePaintNormalTex.wrapT = THREE.RepeatWrapping;
    this.vehiclePaintNormalTex.encoding = THREE.LinearEncoding;

    this.vehicleShadowGeo = new THREE.PlaneGeometry(1, 1);
    this.vehicleShadowGeo.rotateX(-Math.PI / 2);
    this.pedShadowGeo = new THREE.PlaneGeometry(1, 1);
    this.pedShadowGeo.rotateX(-Math.PI / 2);

    this.npcShadowMat = new THREE.MeshBasicMaterial({
      map: this.pedShadowTex,
      color: 0x05070c,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
  }

  createHumanoidMesh(shirtColor, pantsColor, skinColor = 0x5c3a24, options = {}) {
    const group = new THREE.Group();
    const scale = options.scale || 1.0;

    const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.85 });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: shirtColor,
      roughnessMap: this.vehiclePaintRoughTex,
      roughness: 0.92
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: pantsColor,
      roughnessMap: this.vehiclePaintRoughTex,
      roughness: 0.96
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: options.shoeColor || 0xeaeaea,
      roughnessMap: this.vehiclePaintRoughTex,
      roughness: 0.78
    });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x161414, roughness: 0.9 });

    // Tronco
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.74, 0.35), shirtMat);
    torso.position.y = 1.22;
    torso.castShadow = true;
    group.add(torso);

    // Colete tático / detalhe para SWAT ou Boss
    if (options.vestColor) {
      const vest = new THREE.Mesh(
        new THREE.BoxGeometry(0.66, 0.56, 0.4),
        new THREE.MeshStandardMaterial({ color: options.vestColor, roughness: 0.6 })
      );
      vest.position.y = 1.24;
      group.add(vest);
    }

    // Cabeça
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), skinMat);
    head.position.y = 1.81;
    head.castShadow = true;
    group.add(head);

    // Óculos escuros para gangues / bosses
    if (options.sunglasses) {
      const shades = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.09, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.2, metalness: 0.6 })
      );
      shades.position.set(0, 1.83, -0.19);
      group.add(shades);
    }

    // Cabelo / Boné / Capacete SWAT
    const hair = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, options.helmet ? 0.22 : 0.14, 0.42),
      options.hatColor ? new THREE.MeshStandardMaterial({ color: options.hatColor, roughness: 0.6 }) : hairMat
    );
    hair.position.y = options.helmet ? 1.98 : 1.99;
    group.add(hair);

    if (options.bandanaColor) {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.41, 0.08, 0.41),
        new THREE.MeshStandardMaterial({ color: options.bandanaColor })
      );
      band.position.y = 1.89;
      group.add(band);
    }

    // Braços
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.42, 1.52, 0);
    const lArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.64, 0.2), options.longSleeves ? shirtMat : skinMat);
    lArmMesh.position.y = -0.28;
    lArmMesh.castShadow = true;
    leftArm.add(lArmMesh);
    group.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.42, 1.52, 0);
    const rArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.64, 0.2), options.longSleeves ? shirtMat : skinMat);
    rArmMesh.position.y = -0.28;
    rArmMesh.castShadow = true;
    rightArm.add(rArmMesh);

    const gunMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.14, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x1c1d22, metalness: 0.6, roughness: 0.4 })
    );
    gunMesh.position.set(0, -0.52, -0.22);
    gunMesh.visible = !!options.hasGun;
    rightArm.add(gunMesh);
    group.add(rightArm);

    // Pernas
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.16, 0.86, 0);
    const lLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), pantsMat);
    lLegMesh.position.y = -0.36;
    lLegMesh.castShadow = true;
    const lShoe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.34), shoeMat);
    lShoe.position.set(0, -0.76, -0.04);
    leftLeg.add(lLegMesh, lShoe);
    group.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.16, 0.86, 0);
    const rLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), pantsMat);
    rLegMesh.position.y = -0.36;
    rLegMesh.castShadow = true;
    const rShoe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.34), shoeMat);
    rShoe.position.set(0, -0.76, -0.04);
    rightLeg.add(rLegMesh, rShoe);
    group.add(rightLeg);

    // Jetpack acoplável (CJ)
    const jetpack = new THREE.Group();
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x8d99ae, metalness: 0.65, roughness: 0.35 });
    const tankL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.56, 8), tankMat);
    tankL.position.set(-0.14, 1.25, 0.24);
    const tankR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.56, 8), tankMat);
    tankR.position.set(0.14, 1.25, 0.24);
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8800 });
    const flameL = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 6), flameMat);
    flameL.rotation.x = Math.PI;
    flameL.position.set(-0.14, 0.8, 0.24);
    const flameR = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 6), flameMat);
    flameR.rotation.x = Math.PI;
    flameR.position.set(0.14, 0.8, 0.24);
    jetpack.add(tankL, tankR, flameL, flameR);
    jetpack.visible = false;
    group.add(jetpack);

    group.scale.setScalar(scale);

    return {
      group,
      parts: { leftArm, rightArm, leftLeg, rightLeg, gunMesh, jetpack, flameL, flameR }
    };
  }

  createPlayer() {
    const start = this.world.playerStartPos || { x: 80, z: 184 };
    const { group, parts } = this.createHumanoidMesh(0xf2f2f2, 0x2b4b7c, 0x623c24, { hasGun: true });
    group.rotation.order = 'YXZ';
    group.position.set(start.x, 0, start.z);

    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.pedShadowTex,
      color: 0x05070c,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
    const contactShadow = new THREE.Mesh(this.pedShadowGeo, contactShadowMat);
    contactShadow.scale.set(1.35, 1, 1.35);
    contactShadow.position.y = 0.024;
    group.add(contactShadow);

    this.scene.add(group);

    return {
      mesh: group,
      parts,
      contactShadow,
      contactShadowMat,
      x: start.x,
      y: 0,
      z: start.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      onGround: true,
      isSwimming: false,
      isUnderwater: false,
      oxygen: 100,
      maxOxygen: 100,
      infiniteOxygen: false,
      swimPhase: 0,
      swimStrokeTimer: 0,
      rippleTimer: 0,
      canClimbLedge: null,
      health: 100,
      maxHealth: 100,
      armor: 50,
      maxArmor: 100,
      money: 500,
      respect: 0,
      wantedLevel: 0,
      wantedDecayTimer: 0,
      policeSpotted: false,
      evadeProgress: 0,
      lastKnownX: start.x,
      lastKnownZ: start.z,
      godMode: false,
      hasJetpack: false,
      jetpackActive: false,
      currentWeapon: 2,
      weapons: WEAPONS.map((w) => ({ ...w })),
      vehicle: null,
      isDead: false,
      isBusted: false,
      bustedTimer: 0,
      walkPhase: 0
    };
  }

  updatePlayerJetpackMesh() {
    this.player.parts.jetpack.visible = this.player.hasJetpack;
  }

  spawnVehicle(type, x, z, yaw = 0, extra = {}) {
    const spec = VEHICLE_SPECS[type] || VEHICLE_SPECS.greenwood;
    const group = new THREE.Group();
    const wheels = [];
    const frontWheelPivots = [];
    let bodyMat = null;
    let tailMat = null;
    let sirenBar = null;
    let headlightCones = [];
    let chassisGroup = new THREE.Group();
    group.add(chassisGroup);

    if (spec.isBike) {
      bodyMat = new THREE.MeshStandardMaterial({
        color: spec.color,
        metalness: 0.52,
        roughness: 0.42,
        roughnessMap: this.vehiclePaintRoughTex,
        normalMap: this.vehiclePaintNormalTex,
        normalScale: new THREE.Vector2(0.06, 0.06),
        envMapIntensity: 1.1
      });
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.35), bodyMat);
      frame.position.y = 0.66;
      chassisGroup.add(frame);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.09, 0.09), new THREE.MeshStandardMaterial({ color: 0xd8dce3, metalness: 0.78, roughness: 0.24, envMapIntensity: 1.2 }));
      handle.position.set(0, 1.02, -0.5);
      chassisGroup.add(handle);
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.72, 6), new THREE.MeshStandardMaterial({ color: 0xd8dce3, metalness: 0.78, roughness: 0.24, envMapIntensity: 1.2 }));
      fork.position.set(0, 0.68, -0.56);
      chassisGroup.add(fork);

      const wheelGeo = new THREE.TorusGeometry(0.32, 0.06, 6, 16);
      const wheelMat = new THREE.MeshStandardMaterial({
        color: 0x18181c,
        roughness: 0.88,
        normalMap: this.vehiclePaintNormalTex,
        normalScale: new THREE.Vector2(0.16, 0.16)
      });
      for (const wz of [-0.64, 0.64]) {
        const pivot = new THREE.Group();
        pivot.position.set(0, 0.34, wz);
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.rotation.y = Math.PI / 2;
        pivot.add(w);
        group.add(pivot);
        wheels.push(w);
        if (wz < 0) frontWheelPivots.push(pivot);
      }
    } else {
      bodyMat = new THREE.MeshStandardMaterial({
        color: extra.color || spec.color,
        roughness: 0.34,
        roughnessMap: this.vehiclePaintRoughTex,
        normalMap: this.vehiclePaintNormalTex,
        normalScale: new THREE.Vector2(0.07, 0.07),
        metalness: 0.48,
        envMapIntensity: 1.2
      });

      const lowerH = spec.isAmbulance ? spec.h * 0.42 : spec.h * 0.54;
      const lower = new THREE.Mesh(new THREE.BoxGeometry(spec.w, lowerH, spec.d), bodyMat);
      lower.position.y = 0.35 + lowerH / 2;
      lower.castShadow = true;
      lower.receiveShadow = true;
      chassisGroup.add(lower);

      if (spec.isAmbulance) {
        // Caixa traseira da ambulância com faixas vermelhas
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(spec.w, 1.45, spec.d * 0.66),
          new THREE.MeshStandardMaterial({
            color: 0xf4f6fa,
            roughness: 0.42,
            roughnessMap: this.vehiclePaintRoughTex,
            normalMap: this.vehiclePaintNormalTex,
            normalScale: new THREE.Vector2(0.06, 0.06),
            envMapIntensity: 0.95
          })
        );
        box.position.set(0, 1.55, 0.78);
        box.castShadow = true;
        chassisGroup.add(box);
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(spec.w + 0.04, 0.26, spec.d * 0.66),
          new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.38, metalness: 0.15 })
        );
        stripe.position.set(0, 1.35, 0.78);
        chassisGroup.add(stripe);
        const cab = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.9, 0.85, spec.d * 0.28), bodyMat);
        cab.position.set(0, 1.32, -1.35);
        chassisGroup.add(cab);
      } else if (spec.isLowrider) {
        const interior = new THREE.Mesh(
          new THREE.BoxGeometry(spec.w * 0.82, 0.35, spec.d * 0.46),
          new THREE.MeshStandardMaterial({ color: 0xdec59b, roughness: 0.82 })
        );
        interior.position.set(0, 0.96, 0.12);
        chassisGroup.add(interior);
      } else {
        const cabinColor = spec.isPolice ? 0xf2f4f8 : spec.isLisbonTaxi ? 0x1d7a46 : (extra.color || spec.color);
        const cabin = new THREE.Mesh(
          new THREE.BoxGeometry(spec.w * 0.84, spec.h * 0.48, spec.d * (spec.isSports ? 0.42 : 0.5)),
          new THREE.MeshStandardMaterial({
            color: cabinColor,
            roughness: 0.34,
            roughnessMap: this.vehiclePaintRoughTex,
            normalMap: this.vehiclePaintNormalTex,
            normalScale: new THREE.Vector2(0.07, 0.07),
            metalness: 0.45,
            envMapIntensity: 1.2
          })
        );
        cabin.position.set(0, 0.35 + lowerH + spec.h * 0.22, spec.isSports ? 0.22 : 0.14);
        cabin.castShadow = true;
        chassisGroup.add(cabin);
      }

      // Spoiler no Infernus & Faixa racing no Sabre Turbo
      if (spec.isSports) {
        const wing = new THREE.Mesh(
          new THREE.BoxGeometry(spec.w * 0.94, 0.1, 0.38),
          new THREE.MeshStandardMaterial({ color: 0x16171c, metalness: 0.6, roughness: 0.32 })
        );
        wing.position.set(0, 1.18, spec.d * 0.44);
        chassisGroup.add(wing);
      } else if (spec.isMuscle) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.45, 0.03, spec.d * 0.98),
          new THREE.MeshStandardMaterial({ color: 0x16171c, roughness: 0.4 })
        );
        stripe.position.set(0, 0.36 + lowerH, 0);
        chassisGroup.add(stripe);
      }

      // Para-brisas com reflexo IBL realista
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x152230,
        roughness: 0.08,
        metalness: 0.85,
        envMapIntensity: 1.45
      });
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.78, 0.46, 0.08), glassMat);
      windshield.position.set(0, 0.35 + lowerH + 0.2, -spec.d * 0.14);
      windshield.rotation.x = -0.38;
      chassisGroup.add(windshield);

      // Para-choques cromados
      const chromeMat = new THREE.MeshStandardMaterial({
        color: 0xd0d6de,
        metalness: 0.86,
        roughness: 0.2,
        envMapIntensity: 1.35
      });
      const fb = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.08, 0.19, 0.18), chromeMat);
      fb.position.set(0, 0.38, -spec.d * 0.5);
      const rb = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.08, 0.19, 0.18), chromeMat);
      rb.position.set(0, 0.38, spec.d * 0.5);
      chassisGroup.add(fb, rb);

      // Faróis + Cones de luz noturnos + Lanternas de travão
      const headMat = new THREE.MeshStandardMaterial({ color: 0xfff8d6, emissive: 0xffeaa0, emissiveIntensity: 1.1 });
      tailMat = new THREE.MeshStandardMaterial({ color: 0x881111, emissive: 0xff2222, emissiveIntensity: 0.5 });

      const coneGeo = new THREE.ConeGeometry(1.6, 9.5, 10, 1, true);
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xfff3c4,
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });

      for (const sx of [-spec.w * 0.34, spec.w * 0.34]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.08), headMat);
        hl.position.set(sx, 0.66, -spec.d * 0.51);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.08), tailMat);
        tl.position.set(sx, 0.68, spec.d * 0.51);
        chassisGroup.add(hl, tl);

        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.rotation.x = Math.PI / 2;
        cone.position.set(sx, 0.62, -spec.d * 0.5 - 4.7);
        cone.visible = false;
        chassisGroup.add(cone);
        headlightCones.push(cone);
      }

      if (spec.isPolice || spec.isAmbulance) {
        if (spec.isPolice) {
          const whiteDoor = new THREE.Mesh(
            new THREE.BoxGeometry(spec.w + 0.03, lowerH * 0.95, spec.d * 0.42),
            new THREE.MeshStandardMaterial({
              color: 0xf4f6f9,
              roughness: 0.38,
              roughnessMap: this.vehiclePaintRoughTex,
              normalMap: this.vehiclePaintNormalTex,
              normalScale: new THREE.Vector2(0.06, 0.06),
              envMapIntensity: 1.05
            })
          );
          whiteDoor.position.set(0, 0.35 + lowerH / 2, 0.06);
          chassisGroup.add(whiteDoor);
        }
        sirenBar = new THREE.Group();
        const rL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.26), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
        rL.position.x = -0.38;
        const bL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.26), new THREE.MeshBasicMaterial({ color: 0x2277ff }));
        bL.position.x = 0.38;
        sirenBar.add(rL, bL);
        sirenBar.position.set(0, spec.isAmbulance ? 2.38 : 1.76, spec.isAmbulance ? -1.2 : 0.1);
        chassisGroup.add(sirenBar);
      } else if (type === 'taxi') {
        const sign = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.24, 0.3), new THREE.MeshBasicMaterial({ color: 0xfff2a6 }));
        sign.position.set(0, 1.74, 0.14);
        chassisGroup.add(sign);
      }

      // 4 Rodas (dianteiras com pivô de direção!)
      const wheelGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.28, 14);
      const wheelMat = new THREE.MeshStandardMaterial({
        color: 0x16161a,
        roughness: 0.9,
        normalMap: this.vehiclePaintNormalTex,
        normalScale: new THREE.Vector2(0.18, 0.18)
      });
      const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10);
      const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4dae3, metalness: 0.88, roughness: 0.18, envMapIntensity: 1.3 });
      const wx = spec.w * 0.49;
      const wz = spec.d * 0.32;
      for (const [px, pz, isFront] of [
        [-wx, -wz, true],
        [wx, -wz, true],
        [-wx, wz, false],
        [wx, wz, false]
      ]) {
        const pivot = new THREE.Group();
        pivot.position.set(px, 0.39, pz);
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.rotation.z = Math.PI / 2;
        w.add(new THREE.Mesh(rimGeo, rimMat));
        pivot.add(w);
        group.add(pivot);
        wheels.push(w);
        if (isFront) frontWheelPivots.push(pivot);
      }
    }

    // Soft Contact Shadow dinâmica filha de group (limpeza automática ao remover o veículo da cena!)
    const shadowBaseW = spec.isBike ? 0.95 : spec.w * 1.36;
    const shadowBaseD = spec.isBike ? 2.15 : spec.d * 1.22;
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.vehicleShadowTex,
      color: 0x05070c,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
    const contactShadow = new THREE.Mesh(this.vehicleShadowGeo, contactShadowMat);
    contactShadow.scale.set(shadowBaseW, 1, shadowBaseD);
    contactShadow.position.y = 0.028;
    group.add(contactShadow);

    const gInfo = this.world.getGroundHeight(x, z, 0);
    group.position.set(x, gInfo.y, z);
    group.rotation.y = yaw;
    this.scene.add(group);

    const vehicle = {
      type,
      name: spec.name,
      spec,
      mesh: group,
      chassisGroup,
      contactShadow,
      contactShadowMat,
      shadowBaseW,
      shadowBaseD,
      bodyMat,
      tailMat,
      sirenBar,
      headlightCones,
      wheels,
      frontWheelPivots,
      x,
      y: gInfo.y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw,
      speed: 0,
      lateralSpeed: 0,
      steerAngle: 0,
      pitch: 0,
      roll: 0,
      suspOffset: 0,
      suspVel: 0,
      airborne: false,
      jumpStartX: x,
      jumpStartZ: z,
      jumpedRampName: '',
      isDrifting: false,
      health: spec.health,
      maxHealth: spec.health,
      hydraulicsPhase: 0,
      exploded: false,
      aiPolice: !!extra.aiPolice,
      aiTraffic: !!extra.aiTraffic,
      trafficEdge: extra.trafficEdge || null,
      trafficLaneOffset: extra.trafficLaneOffset || 3.1,
      trafficAxis: extra.trafficAxis || 'ns',
      trafficDir: extra.trafficDir || -1,
      trafficLaneCoord: extra.trafficLaneCoord || x,
      aiDriveTarget: null,
      aiChasePlayer: false,
      smokeTimer: 0,
      honkCooldown: 0
    };
    this.vehicles.push(vehicle);
    return vehicle;
  }

  spawnNPC(faction, x, z, options = {}) {
    // 1. VALIDAÇÃO DE SPAWN PEDONAL: garante que nenhum NPC nasce no meio da estrada!
    const rawY = this.world.getGroundHeight(x, z, options.y || 0).y;
    let sx = x;
    let sz = z;
    let sy = rawY;

    if (!options.allowRoad && !this.world.isValidPedestrianSpawn(sx, sz, sy)) {
      const valid = this.world.findNearestPedestrianPoint(sx, sz, sy, 36);
      if (!valid) return null; // Aborta spawn se não existir zona pedonal válida por perto
      sx = valid.x;
      sz = valid.z;
      sy = valid.y;
    }

    let shirt = 0xc9c9c9;
    let pants = 0x333842;
    let skin = 0x7a4e32;
    let bandana = null;
    let hat = null;
    let vest = null;
    let helmet = false;
    let sunglasses = false;
    let longSleeves = false;
    let hasGun = false;
    let health = 80;
    let scale = 1.0;

    if (faction === 'grove') {
      shirt = 0x26853f;
      pants = 0x222328;
      bandana = 0x1c6930;
      sunglasses = Math.random() < 0.5;
      hasGun = true;
      health = 125;
    } else if (faction === 'ballas') {
      shirt = 0x7630a8;
      pants = 0x1d1c24;
      bandana = 0x5c1f87;
      sunglasses = Math.random() < 0.5;
      hasGun = true;
      health = 105;
    } else if (faction === 'vagos') {
      shirt = 0xd99b26;
      pants = 0x292522;
      bandana = 0xf5b942;
      hasGun = true;
      health = 100;
    } else if (faction === 'boss') {
      shirt = 0x581c87;
      pants = 0x141418;
      bandana = 0xf5b942;
      vest = 0x26262e;
      sunglasses = true;
      hasGun = true;
      health = 340;
      scale = 1.18;
    } else if (faction === 'police') {
      shirt = 0x1e355e;
      pants = 0x141f33;
      hat = 0x141f33;
      longSleeves = true;
      hasGun = true;
      health = 120;
    } else if (faction === 'swat') {
      shirt = 0x1b1d24;
      pants = 0x14151a;
      hat = 0x111217;
      vest = 0x2c303a;
      helmet = true;
      longSleeves = true;
      hasGun = true;
      health = 185;
    } else if (faction === 'medic') {
      shirt = 0xf2f4f8;
      pants = 0x1f3a60;
      longSleeves = true;
      health = 80;
    } else {
      const colors = [0xd4a373, 0x457b9d, 0xe76f51, 0x8d99ae, 0xe9c46a, 0x2a9d8f, 0xe63946];
      shirt = colors[Math.floor(Math.random() * colors.length)];
      skin = Math.random() > 0.45 ? 0x8a5a3c : 0xdcb494;
      longSleeves = Math.random() < 0.35;
    }

    const { group, parts } = this.createHumanoidMesh(shirt, pants, skin, {
      bandanaColor: bandana,
      hatColor: hat,
      vestColor: vest,
      helmet,
      sunglasses,
      longSleeves,
      hasGun,
      scale
    });
    const contactShadow = new THREE.Mesh(this.pedShadowGeo, this.npcShadowMat);
    contactShadow.scale.set(1.28, 1, 1.28);
    contactShadow.position.y = 0.024;
    group.add(contactShadow);

    group.position.set(sx, sy, sz);
    this.scene.add(group);

    // Associa imediatamente o NPC ao nó pedonal mais próximo para navegar só nos passeios!
    const startNode = options.navNode || this.world.findNearestPedNode(sx, sz, sy);
    const initialTarget = options.navTarget || this.pickNextPedestrianEdge(startNode, null, false);

    const npc = {
      faction,
      mesh: group,
      parts,
      contactShadow,
      x: sx,
      y: sy,
      z: sz,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.random() * Math.PI * 2,
      health,
      maxHealth: health,
      dead: false,
      deadTimer: 0,
      ragdollTumble: 0,
      recruited: false,
      inPlayerCar: false,
      shootCooldown: 0.4 + Math.random() * 0.8,
      strafeDir: Math.random() < 0.5 ? 1 : -1,
      strafeTimer: 1.5 + Math.random() * 2,
      navNode: startNode,
      navPrevNode: null,
      navTargetNode: initialTarget ? initialTarget.node : startNode,
      navEdgeType: initialTarget ? initialTarget.type : 'sidewalk',
      navCrossAxis: initialTarget ? initialTarget.crossAxis : null,
      waitTimer: 0,
      walkPhase: 0,
      fleeTimer: 0,
      hostileToPlayer: false,
      speech: '',
      speechTimer: 0,
      missionTag: false,
      bossName: ''
    };
    this.npcs.push(npc);
    return npc;
  }

  // Escolhe a próxima aresta válida no Grafo Pedonal (passeios + passadeiras respeitando semáforos!)
  pickNextPedestrianEdge(currentNode, prevNode, fleeingFromPlayer = false) {
    if (!currentNode || !currentNode.neighbors || currentNode.neighbors.length === 0) return null;

    const p = this.player;
    const candidates = currentNode.neighbors.filter((edge) => {
      // Se for passadeira, só atravessa quando o semáforo permite (trânsito perpendicular parado!)
      if (edge.type === 'crosswalk' && !fleeingFromPlayer) {
        // crossAxis 'ew' atravessa estrada NS -> seguro quando NS está vermelho (!nsGreen)
        // crossAxis 'ns' atravessa estrada EW -> seguro quando EW está vermelho (!ewGreen)
        const carAxis = edge.crossAxis === 'ew' ? 'ns' : 'ew';
        if (this.world.isTrafficLightGreen(carAxis)) return false;
      }
      return true;
    });

    const pool = candidates.length > 0 ? candidates : currentNode.neighbors.filter((e) => e.type === 'sidewalk');
    if (pool.length === 0) return null;

    // Em fuga, escolhe o nó de passeio que mais afasta o NPC do jogador!
    if (fleeingFromPlayer) {
      let best = pool[0];
      let bestDist = -1;
      for (const e of pool) {
        const d = Math.hypot(e.node.x - p.x, e.node.z - p.z);
        if (d > bestDist) {
          bestDist = d;
          best = e;
        }
      }
      return best;
    }

    // Evita inversão de marcha imediata se existirem outras opções
    const nonBack = pool.filter((e) => e.node !== prevNode);
    const finalPool = nonBack.length > 0 ? nonBack : pool;

    // Dá preferência 3x maior a continuar pelo passeio do que a atravessar passadeiras
    const weighted = [];
    for (const e of finalPool) {
      weighted.push(e);
      if (e.type === 'sidewalk') weighted.push(e, e);
    }
    return weighted[Math.floor(Math.random() * weighted.length)];
  }

  npcSay(npc, poolOrText, duration = 3.2) {
    if (Array.isArray(poolOrText)) {
      npc.speech = poolOrText[Math.floor(Math.random() * poolOrText.length)];
    } else {
      npc.speech = poolOrText;
    }
    npc.speechTimer = duration;
  }

  spawnPickup(kind, x, z, value = 100) {
    const group = new THREE.Group();
    const colorMap = { health: 0x38d353, armor: 0x3a86ff, money: 0x2d9b44, ammo: 0xf5b942, ak47: 0xf59e0b, rpg: 0xef4444 };
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(kind === 'money' ? 0.65 : 0.85, kind === 'money' ? 0.35 : 0.72, 0.38),
      new THREE.MeshStandardMaterial({ color: colorMap[kind] || 0xf5b942, emissive: colorMap[kind] || 0xf5b942, emissiveIntensity: 0.35 })
    );
    group.add(mesh);
    const gInfo = this.world.getGroundHeight(x, z, 0);
    group.position.set(x, gInfo.y + 0.9, z);
    this.scene.add(group);

    this.pickups.push({ kind, x, y: gInfo.y, z, value, mesh: group, collected: false });
  }

  spawnTrafficCar(nearX, nearZ) {
    const types = ['taxi', 'greenwood', 'sabre', 'ballas', 'infernus', 'lowrider', 'ambulance'];
    const type = types[Math.floor(Math.random() * types.length)];
    const spot = this.world.pickTrafficSpawn(nearX, nearZ, this.player.y);
    if (!spot) return null;

    const { x, z, yaw, edge, laneOffset } = spot;
    if (Math.hypot(x - this.player.x, z - this.player.z) < 32) return null;
    for (const v of this.vehicles) {
      if (Math.hypot(v.x - x, v.z - z) < 11) return null;
    }

    const palette = [0x3b82f6, 0xe63946, 0xf4a261, 0x2a9d8f, 0xe5e7eb, 0x2b2d42, 0x7c3aed];
    const color = type === 'taxi' || type === 'ambulance' || type === 'ballas' ? null : palette[Math.floor(Math.random() * palette.length)];
    return this.spawnVehicle(type, x, z, yaw, {
      aiTraffic: true,
      trafficEdge: edge,
      trafficLaneOffset: laneOffset,
      trafficAxis: edge.signalAxis || 'ns',
      color
    });
  }

  spawnInitialWorldEntities() {
    // Carros estacionados no pátio da base do CJ (fora da faixa de rodagem!)
    this.spawnVehicle('greenwood', 85, 176, 0);
    this.spawnVehicle('bmx', 90, 190, -Math.PI * 0.25);
    this.spawnVehicle('lowrider', 85, 162, 0);
    this.spawnVehicle('sabre', 91, 152, Math.PI);

    // Carros estacionados pela cidade (Praça do Comércio, Chiado, PSP, Hospital, Alcântara, Downtown)
    this.spawnVehicle('taxi', -22, 192, Math.PI / 2);
    this.spawnVehicle('taxi', 26, 192, -Math.PI / 2);
    this.spawnVehicle('infernus', -82.5, 58, 0);        // Chiado
    this.spawnVehicle('police', -88, -82, 0);           // Esquadra Central PSP
    this.spawnVehicle('ambulance', 88, -82, Math.PI);   // Hospital de São José
    this.spawnVehicle('sabre', -206, 154, 0);           // Docas de Alcântara
    this.spawnVehicle('infernus', 42, -295, -0.35);     // Centro Financeiro (Downtown)

    // Carros estacionados na Margem Sul (Almada, FCT NOVA & Divina Gula!)
    this.spawnVehicle('sabre', -372, 800, Math.PI / 2);     // Em frente ao Divina Gula!
    this.spawnVehicle('taxi', -352, 760, 0);                // Campus FCT NOVA
    this.spawnVehicle('infernus', -164, 636, Math.PI / 2);  // Almada / Pragal
    this.spawnVehicle('greenwood', -214, 630, Math.PI);     // Portagens Almada

    // 24 veículos em trânsito real pelas avenidas de 4 faixas, diagonais, curvas e ruas secundárias
    for (let i = 0; i < 24; i++) {
      this.spawnTrafficCar(this.player.x, this.player.z);
    }

    // Estudantes e clientes na esplanada do Divina Gula & FCT NOVA
    for (const [mx, mz] of [
      [-378, 815], [-390, 815], [-368, 796], [-330, 772], [-345, 758], [-170, 650]
    ]) {
      const npc = this.spawnNPC('civilian', mx, mz, { y: 10 });
      if (npc) {
        npc.speech = mx < -360 ? 'Bora ao Divina Gula!' : 'FCT NOVA!';
        npc.speechTimer = 4;
      }
    }

    // Aliados Grove nos passeios junto à base
    for (const [gx, gz] of [
      [89, 178], [71, 186], [89, 162], [71, 168]
    ]) {
      this.spawnNPC('grove', gx, gz);
    }

    // Ballas nos passeios do Marquês, Downtown e Bairro Alto
    for (const [bx, bz] of [
      [-168, 10], [-150, -18], [38, -225], [-38, -225], [95, -285]
    ]) {
      this.spawnNPC('ballas', bx, bz);
    }

    // Vagos na Zona Industrial Oriental e Santa Apolónia
    for (const [vx, vz] of [
      [238, 62], [258, -18], [172, 92], [310, 65]
    ]) {
      this.spawnNPC('vagos', vx, vz);
    }

    // Médicos e 24 peões gerados EXCLUSIVAMENTE nos passeios e parques validados!
    this.spawnNPC('medic', 90, -86);
    for (let i = 0; i < 24; i++) {
      const spot = this.world.getRandomPedestrianSpawnNear(this.player.x, this.player.z, 0, 12, 290);
      if (spot) {
        this.spawnNPC('civilian', spot.x, spot.z, {
          y: spot.y,
          navNode: spot.nodeA,
          navTarget: { node: spot.nodeB, type: 'sidewalk', crossAxis: null }
        });
      }
    }

    // Pickups estratégicos pelos vários distritos e becos
    this.spawnPickup('health', 90, 174, 100);
    this.spawnPickup('armor', 90, 192, 100);
    this.spawnPickup('ak47', 168, 24, 120);   // Junto ao Castelo de São Jorge
    this.spawnPickup('rpg', -232, 152, 6);    // Debaixo da Ponte 25 de Abril!
    this.spawnPickup('armor', -90, -84, 100); // Esquadra PSP
    this.spawnPickup('health', 90, -84, 100); // Hospital de São José
  }

  getRecruitedSquad() {
    return this.npcs.filter((n) => !n.dead && n.faction === 'grove' && n.recruited);
  }

  recruitNearbyGrove() {
    if (this.player.vehicle || this.player.isDead) return;
    const currentSquad = this.getRecruitedSquad().length;
    if (currentSquad >= 3) {
      this.ui.showNotification('GROVE SQUAD COMPLETO (3/3)\nOs teus manos já estão prontos para o combate!');
      return;
    }
    let added = 0;
    for (const npc of this.npcs) {
      if (npc.dead || npc.faction !== 'grove' || npc.recruited) continue;
      if (Math.hypot(npc.x - this.player.x, npc.z - this.player.z) < 14) {
        npc.recruited = true;
        this.npcSay(npc, SPEECH_LINES.grove, 3.5);
        added++;
        if (currentSquad + added >= 3) break;
      }
    }
    if (added > 0) {
      this.sound.playPickupSound();
      this.ui.showNotification(`GROVE STREET SQUAD (${currentSquad + added}/3)\nMano recrutado! Eles entram no teu carro e fazem drive-by!`);
    }
  }

  addWanted(stars) {
    this.setWanted(Math.min(6, this.player.wantedLevel + stars));
  }

  setWanted(stars) {
    this.player.wantedLevel = Math.max(0, Math.min(6, stars));
    if (this.player.wantedLevel > 0) {
      this.player.policeSpotted = true;
      this.player.evadeProgress = 0;
      this.player.lastKnownX = this.player.x;
      this.player.lastKnownZ = this.player.z;
    } else {
      this.player.policeSpotted = false;
      this.player.evadeProgress = 0;
    }
  }

  clearWanted() {
    this.player.wantedLevel = 0;
    this.player.wantedDecayTimer = 0;
    this.player.policeSpotted = false;
    this.player.evadeProgress = 0;
  }

  tryEnterOrExitVehicle() {
    const p = this.player;
    if (p.isDead || p.isBusted) return;

    if (p.vehicle) {
      this.exitVehicle();
      return;
    }

    let best = null;
    let bestDist = 4.8;
    for (const v of this.vehicles) {
      if (v.exploded) continue;
      const d = Math.hypot(v.x - p.x, v.z - p.z);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }

    if (best) {
      // Se for carro de trânsito com condutor IA, arranca o condutor para fora (e ele foge para o passeio!)
      if (best.aiTraffic) {
        best.aiTraffic = false;
        const driverX = best.x - Math.cos(best.yaw) * 2.4;
        const driverZ = best.z + Math.sin(best.yaw) * 2.4;
        const driver = this.spawnNPC(best.spec.isBallas ? 'ballas' : 'civilian', driverX, driverZ, { allowRoad: true, y: best.y });
        if (driver) {
          this.npcSay(driver, SPEECH_LINES.carjack, 3.5);
          if (Math.random() < 0.35 || best.spec.isBallas) {
            driver.hostileToPlayer = true;
          } else {
            driver.fleeTimer = 8;
          }
        }
      }
      best.aiPolice = false;
      best.aiDriveTarget = null;
      best.aiChasePlayer = false;

      p.vehicle = best;
      p.hasJetpack = false;
      p.jetpackActive = false;
      this.updatePlayerJetpackMesh();
      p.mesh.visible = false;
      if (p.contactShadow) p.contactShadow.visible = false;

      // Manos da Grove recrutados entram no carro (se não for BMX)!
      if (!best.spec.isBike) {
        for (const homie of this.getRecruitedSquad()) {
          if (Math.hypot(homie.x - p.x, homie.z - p.z) < 22) {
            homie.inPlayerCar = true;
            homie.mesh.visible = false;
          }
        }
        this.sound.startRadio();
        this.ui.showRadioBanner();
      }

      if (best.spec.isPolice && p.wantedLevel < 2) {
        this.setWanted(2);
        this.ui.showNotification('Roubaste uma viatura da PSP!\nNível de Procurado: ★★');
      }
    }
  }

  exitVehicle() {
    const p = this.player;
    if (!p.vehicle) return;
    const v = p.vehicle;
    const exitX = v.x - Math.cos(v.yaw) * 2.4;
    const exitZ = v.z + Math.sin(v.yaw) * 2.4;
    const res = this.world.resolveCircleCollision(exitX, exitZ, 0.55, v.y);
    const gInfo = this.world.getGroundHeight(res.x, res.z, v.y);
    const waterY = this.world.getWaterLevel(res.x, res.z);
    p.x = res.x;
    p.z = res.z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    if (waterY !== null && waterY - gInfo.y >= 0.95) {
      p.y = waterY;
      p.onGround = false;
      p.isSwimming = true;
      p.isUnderwater = false;
      this.sound.playWaterSplash(0.7);
      this.spawnWaterSplash(p.x, waterY, p.z, 6, 0.8);
    } else {
      p.y = Math.max(gInfo.y, v.y);
      p.isSwimming = false;
      p.isUnderwater = false;
      p.canClimbLedge = null;
    }
    p.vehicle = null;
    p.mesh.visible = true;
    p.mesh.position.set(p.x, p.y, p.z);

    // Manos da Grove saem do carro ao lado do CJ
    let idx = 0;
    for (const homie of this.getRecruitedSquad()) {
      if (homie.inPlayerCar) {
        homie.inPlayerCar = false;
        const side = idx % 2 === 0 ? 1 : -1;
        const hx = v.x + Math.cos(v.yaw) * 2.5 * side;
        const hz = v.z - Math.sin(v.yaw) * 2.5 * side + idx * 1.1;
        const hRes = this.world.resolveCircleCollision(hx, hz, 0.5, v.y);
        homie.x = hRes.x;
        homie.z = hRes.z;
        homie.y = p.y;
        homie.mesh.position.set(homie.x, homie.y, homie.z);
        homie.mesh.visible = true;
        idx++;
      }
    }

    this.sound.stopRadio();
    this.sound.updateEngineSound(0, false);
  }

  selectWeapon(index) {
    if (index < 0 || index >= this.player.weapons.length) return;
    const w = this.player.weapons[index];
    if (w.ammo <= 0 && w.maxAmmo !== Infinity) return;
    this.player.currentWeapon = index;
  }

  cycleWeapon(dir) {
    const len = this.player.weapons.length;
    for (let step = 1; step <= len; step++) {
      const idx = (this.player.currentWeapon + dir * step + len) % len;
      const w = this.player.weapons[idx];
      if (w.ammo > 0 || w.maxAmmo === Infinity) {
        this.player.currentWeapon = idx;
        return;
      }
    }
  }

  fireWeapon(cameraYaw, cameraPitch) {
    const p = this.player;
    if (p.isDead || p.isBusted || p.vehicle || p.isSwimming) return;
    if (this.fireTimer > 0) return;

    const w = p.weapons[p.currentWeapon];
    if (w.ammo <= 0 && w.maxAmmo !== Infinity) {
      p.currentWeapon = 0;
      return;
    }

    this.fireTimer = w.cooldown;
    if (w.ammo !== Infinity) w.ammo -= 1;

    p.yaw = cameraYaw;
    this.sound.playGunshot(w.id);
    p.parts.rightArm.rotation.x = -Math.PI * 0.55;

    const dirX = -Math.sin(cameraYaw) * Math.cos(cameraPitch);
    const dirY = -Math.sin(cameraPitch);
    const dirZ = -Math.cos(cameraYaw) * Math.cos(cameraPitch);

    if (w.id === 'fist' || w.id === 'bat') {
      for (const npc of this.npcs) {
        if (npc.dead || npc.inPlayerCar) continue;
        if (Math.hypot(npc.x - p.x, npc.z - p.z) <= w.range) {
          this.damageNPC(npc, w.damage, true, dirX * 9, 4.5, dirZ * 9);
          this.sound.playHitSound();
        }
      }
      for (const v of this.vehicles) {
        if (!v.exploded && Math.hypot(v.x - p.x, v.z - p.z) <= w.range + 1.6) {
          this.damageVehicle(v, w.damage * 0.65, true);
        }
      }
      return;
    }

    // Clarão do disparo
    this.muzzleLight.position.set(p.x + dirX * 0.9, p.y + 1.5, p.z + dirZ * 0.9);
    this.muzzleLight.intensity = 4.5;
    this.muzzleTimer = 0.06;

    if (w.id === 'rpg') {
      const rocket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.14, 0.9, 6),
        new THREE.MeshBasicMaterial({ color: 0xffaa00 })
      );
      rocket.rotation.x = Math.PI / 2;
      const startPos = new THREE.Vector3(p.x, p.y + 1.45, p.z);
      rocket.position.copy(startPos);
      this.scene.add(rocket);
      this.projectiles.push({
        kind: 'rocket',
        mesh: rocket,
        x: startPos.x,
        y: startPos.y,
        z: startPos.z,
        vx: dirX * 62,
        vy: dirY * 62,
        vz: dirZ * 62,
        life: 3.8,
        fromPlayer: true
      });
      return;
    }

    // Hitscan com dispersão
    const fx = dirX + (Math.random() - 0.5) * w.spread;
    const fy = dirY + (Math.random() - 0.5) * w.spread;
    const fz = dirZ + (Math.random() - 0.5) * w.spread;
    const len = Math.hypot(fx, fy, fz) || 1;
    const ux = fx / len;
    const uy = fy / len;
    const uz = fz / len;

    const origin = new THREE.Vector3(p.x, p.y + 1.45, p.z);
    let hitDist = w.range;
    let hitNpc = null;
    let hitVehicle = null;
    let hitPump = null;

    for (const npc of this.npcs) {
      if (npc.dead || npc.inPlayerCar) continue;
      const toX = npc.x - origin.x;
      const toY = npc.y + 1.05 - origin.y;
      const toZ = npc.z - origin.z;
      const proj = toX * ux + toY * uy + toZ * uz;
      if (proj > 0 && proj < hitDist) {
        const cx = origin.x + ux * proj - npc.x;
        const cy = origin.y + uy * proj - (npc.y + 1.05);
        const cz = origin.z + uz * proj - npc.z;
        if (cx * cx + cz * cz < 0.8 && Math.abs(cy) < 1.2) {
          hitDist = proj;
          hitNpc = npc;
          hitVehicle = null;
          hitPump = null;
        }
      }
    }

    for (const v of this.vehicles) {
      if (v.exploded) continue;
      const toX = v.x - origin.x;
      const toY = v.y + 0.9 - origin.y;
      const toZ = v.z - origin.z;
      const proj = toX * ux + toY * uy + toZ * uz;
      if (proj > 0 && proj < hitDist) {
        const cx = origin.x + ux * proj - v.x;
        const cz = origin.z + uz * proj - v.z;
        if (cx * cx + cz * cz < 3.6) {
          hitDist = proj;
          hitVehicle = v;
          hitNpc = null;
          hitPump = null;
        }
      }
    }

    // Bombas de gasolina explosivas!
    for (const fp of this.world.fuelPumps) {
      if (fp.exploded) continue;
      const toX = fp.x - origin.x;
      const toY = 1.1 - origin.y;
      const toZ = fp.z - origin.z;
      const proj = toX * ux + toY * uy + toZ * uz;
      if (proj > 0 && proj < hitDist) {
        const cx = origin.x + ux * proj - fp.x;
        const cz = origin.z + uz * proj - fp.z;
        if (cx * cx + cz * cz < 1.4) {
          hitDist = proj;
          hitPump = fp;
          hitNpc = null;
          hitVehicle = null;
        }
      }
    }

    const endPoint = new THREE.Vector3(origin.x + ux * hitDist, origin.y + uy * hitDist, origin.z + uz * hitDist);
    this.spawnTracer(origin, endPoint, 0xffdd77);

    if (hitNpc) {
      this.damageNPC(hitNpc, w.damage, true, ux * 5, 2.2, uz * 5);
      this.spawnSpark(endPoint.x, endPoint.y, endPoint.z, 0xc80000);
    } else if (hitVehicle) {
      this.damageVehicle(hitVehicle, w.damage, true);
      this.spawnSpark(endPoint.x, endPoint.y, endPoint.z, 0xffaa33);
    } else if (hitPump) {
      this.detonateFuelPump(hitPump, true);
    }

    this.alertNearbyWorld(p.x, p.z);
  }

  detonateFuelPump(fp, byPlayer = false) {
    if (fp.exploded) return;
    fp.exploded = true;
    fp.mesh.visible = false;
    this.triggerExplosion(fp.x, 1.2, fp.z, 15, 200, byPlayer);
    // Explosão em cadeia nas bombas vizinhas!
    setTimeout(() => {
      for (const other of this.world.fuelPumps) {
        if (!other.exploded && Math.hypot(other.x - fp.x, other.z - fp.z) < 8) {
          this.detonateFuelPump(other, byPlayer);
        }
      }
    }, 280);
  }

  spawnTracer(start, end, color = 0xffdd77) {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.particles.push({ mesh: line, life: 0.08, isLine: true });
  }

  alertNearbyWorld(x, z) {
    for (const npc of this.npcs) {
      if (npc.dead || npc.inPlayerCar) continue;
      if (npc.faction === 'civilian' && Math.hypot(npc.x - x, npc.z - z) < 34) {
        npc.fleeTimer = 7;
        if (Math.random() < 0.35 && npc.speechTimer <= 0) {
          this.npcSay(npc, SPEECH_LINES.civilianFlee, 2.8);
        }
      }
    }
  }

  damageNPC(npc, amount, byPlayer = false, kbX = 0, kbY = 0, kbZ = 0) {
    if (npc.dead) return;
    npc.health -= amount;

    if (byPlayer) {
      if (npc.faction === 'police' || npc.faction === 'swat') {
        if (this.player.wantedLevel === 0) this.setWanted(2);
        else if (npc.health <= 0) this.addWanted(1);
      } else if (npc.faction === 'civilian' || npc.faction === 'medic') {
        if (npc.health <= 0) this.addWanted(1);
      }
    }

    if (npc.health <= 0) {
      npc.dead = true;
      npc.deadTimer = 0;
      npc.vx = kbX;
      npc.vy = Math.max(2.2, kbY);
      npc.vz = kbZ;
      npc.ragdollTumble = (Math.random() < 0.5 ? 1 : -1) * (5 + Math.random() * 5);

      this.spawnPickup('money', npc.x + 0.5, npc.z + 0.5, 85 + Math.floor(Math.random() * 110));
      if (npc.faction === 'ballas' || npc.faction === 'vagos' || npc.faction === 'police' || npc.faction === 'swat' || npc.faction === 'boss') {
        this.spawnPickup('ammo', npc.x - 0.5, npc.z - 0.5, 45);
      }
    }
  }

  damageVehicle(v, amount, byPlayer = false) {
    if (v.exploded) return;
    v.health -= amount;
    if (v.health <= 0) {
      this.explodeVehicle(v, byPlayer);
    }
  }

  explodeVehicle(v, byPlayer = false) {
    if (v.exploded) return;
    v.exploded = true;
    v.health = 0;
    v.vx = 0;
    v.vz = 0;
    v.vy = 5.5;
    if (v.bodyMat) {
      v.bodyMat.color.setHex(0x1b1b1e);
      v.bodyMat.roughness = 0.92;
      v.bodyMat.metalness = 0.14;
      v.bodyMat.envMapIntensity = 0.25;
    }
    if (this.player.vehicle === v) {
      this.exitVehicle();
      this.damagePlayer(45);
    }
    this.triggerExplosion(v.x, v.y + 1.0, v.z, 13, 150, byPlayer);
  }

  triggerExplosion(x, y, z, radius, damage, byPlayer = false) {
    this.sound.playExplosion();
    if (byPlayer) this.addWanted(1);

    // Bola de fogo + onda de choque + fragmentos voadores!
    const blast = new THREE.Mesh(
      new THREE.SphereGeometry(1.4, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xff6b00, transparent: true, opacity: 0.92 })
    );
    blast.position.set(x, y + 0.8, z);
    this.scene.add(blast);
    this.particles.push({ mesh: blast, life: 0.52, maxLife: 0.52, grow: 10 });

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.8, 22),
      new THREE.MeshBasicMaterial({ color: 0xffd27d, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.2, z);
    this.scene.add(ring);
    this.particles.push({ mesh: ring, life: 0.45, maxLife: 0.45, grow: 12 });

    // Estilhaços e fumo escuro
    for (let i = 0; i < 10; i++) {
      const debris = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.4, 0.4),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x222222 : 0xff8822 })
      );
      debris.position.set(x, y + 0.8, z);
      this.scene.add(debris);
      const ang = Math.random() * Math.PI * 2;
      const spd = 6 + Math.random() * 14;
      this.particles.push({
        mesh: debris,
        life: 0.9 + Math.random() * 0.5,
        vx: Math.cos(ang) * spd,
        vy: 8 + Math.random() * 10,
        vz: Math.sin(ang) * spd,
        gravity: 22
      });
    }

    for (const npc of this.npcs) {
      if (npc.dead || npc.inPlayerCar) continue;
      const dx = npc.x - x;
      const dz = npc.z - z;
      const d = Math.hypot(dx, dz);
      if (d < radius) {
        const force = (1 - d / radius) * 16;
        this.damageNPC(npc, damage * (1 - d / radius), byPlayer, (dx / (d || 1)) * force, 9, (dz / (d || 1)) * force);
      }
    }

    const dp = Math.hypot(this.player.x - x, this.player.z - z);
    if (dp < radius) {
      this.damagePlayer(damage * 0.5 * (1 - dp / radius));
    }
  }

  spawnSpark(x, y, z, color, vy = 2) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 6, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 })
    );
    m.position.set(x, y, z);
    this.scene.add(m);
    this.particles.push({ mesh: m, life: 0.35, maxLife: 0.35, vx: (Math.random() - 0.5) * 3, vy, vz: (Math.random() - 0.5) * 3, grow: 1.8 });
  }

  spawnWaterRipple(x, waterY, z, maxGrow = 2.6) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.44, 18),
      new THREE.MeshBasicMaterial({
        color: 0xdff6ff,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, waterY + 0.04, z);
    this.scene.add(ring);
    this.particles.push({ mesh: ring, life: 0.75, maxLife: 0.75, grow: maxGrow });
  }

  spawnWaterSplash(x, waterY, z, count = 8, power = 1.0) {
    this.spawnWaterRipple(x, waterY, z, 4.2);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (1.6 + Math.random() * 3.8) * Math.min(1.8, power);
      const drop = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xe0f7ff, transparent: true, opacity: 0.85 })
      );
      drop.position.set(x, waterY + 0.15, z);
      this.scene.add(drop);
      this.particles.push({
        mesh: drop,
        life: 0.55,
        maxLife: 0.55,
        vx: Math.cos(ang) * spd,
        vy: (4 + Math.random() * 5) * power,
        vz: Math.sin(ang) * spd,
        gravity: 18
      });
    }
  }

  spawnUnderwaterBubble(x, y, z) {
    const bubble = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xcaf0f8, transparent: true, opacity: 0.7 })
    );
    bubble.position.set(x, y, z);
    this.scene.add(bubble);
    this.particles.push({
      mesh: bubble,
      life: 0.85,
      maxLife: 0.85,
      vx: (Math.random() - 0.5) * 0.4,
      vy: 1.5,
      vz: (Math.random() - 0.5) * 0.4
    });
  }

  spawnSkidMark(x, y, z, yaw) {
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 1.3),
      new THREE.MeshBasicMaterial({
        color: 0x111114,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5
      })
    );
    quad.rotation.x = -Math.PI / 2;
    quad.rotation.z = yaw;
    quad.position.set(x, y + 0.022, z);
    this.scene.add(quad);
    this.skidMarks.push(quad);
    if (this.skidMarks.length > 90) {
      const old = this.skidMarks.shift();
      this.scene.remove(old);
      old.geometry.dispose();
      old.material.dispose();
    }
  }

  damagePlayer(amount, ignoreArmor = false) {
    const p = this.player;
    if (p.godMode || p.isDead || p.isBusted) return;

    let rem = amount;
    if (!ignoreArmor && p.armor > 0) {
      const absorbed = Math.min(p.armor, rem);
      p.armor -= absorbed;
      rem -= absorbed;
    }
    p.health = Math.max(0, p.health - rem);
    if (p.health <= 0) this.triggerWasted();
  }

  triggerWasted() {
    const p = this.player;
    if (p.isDead) return;
    p.isDead = true;
    if (p.vehicle) this.exitVehicle();
    p.mesh.rotation.x = -Math.PI / 2;
    p.mesh.position.y = p.y + 0.25;
    this.sound.playWastedSound();
    this.ui.showStatusOverlay('wasted', 'WASTED', 'A sair do Hospital de São José (-$100)');
    this.respawnTimer = 3.2;
  }

  triggerBusted() {
    const p = this.player;
    if (p.isBusted || p.isDead) return;
    p.isBusted = true;
    if (p.vehicle) this.exitVehicle();
    this.sound.playWastedSound();
    this.ui.showStatusOverlay('busted', 'BUSTED', 'Detido na Esquadra Central da PSP (-$100)');
    this.respawnTimer = 3.2;
  }

  respawnPlayer() {
    const p = this.player;
    const wasBusted = p.isBusted;
    p.isDead = false;
    p.isBusted = false;
    p.bustedTimer = 0;
    p.health = p.maxHealth;
    p.money = Math.max(0, p.money - 100);
    p.wantedLevel = 0;

    const spot = wasBusted ? this.world.policeStationPos : this.world.hospitalPos;
    p.x = spot.x;
    p.z = spot.z;
    p.y = spot.y || 0;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.policeSpotted = false;
    p.evadeProgress = 0;
    p.isSwimming = false;
    p.isUnderwater = false;
    p.oxygen = p.maxOxygen;
    p.canClimbLedge = null;
    p.mesh.rotation.set(0, 0, 0);
    p.parts.leftArm.rotation.set(0, 0, 0);
    p.parts.rightArm.rotation.set(0, 0, 0);
    p.parts.leftLeg.rotation.set(0, 0, 0);
    p.parts.rightLeg.rotation.set(0, 0, 0);
    p.mesh.position.set(p.x, p.y, p.z);
    p.mesh.visible = true;
    this.ui.hideStatusOverlay();
  }

  buyAmmuItem(item) {
    const p = this.player;
    const prices = { armor: 200, ammo: 250, ak47: 650, rpg: 1200 };
    const cost = prices[item];
    if (!cost || p.money < cost) {
      this.ui.showNotification('AMMU-NATION\nDinheiro insuficiente!');
      return false;
    }
    p.money -= cost;
    this.sound.playCashSound();
    if (item === 'armor') {
      p.armor = p.maxArmor;
      this.ui.showNotification('AMMU-NATION\nColete 100% equipado!');
    } else if (item === 'ammo') {
      p.weapons[2].ammo = p.weapons[2].maxAmmo;
      p.weapons[3].ammo = p.weapons[3].maxAmmo;
      this.ui.showNotification('AMMU-NATION\nPistola 9mm e Micro-SMG recarregadas ao máximo!');
    } else if (item === 'ak47') {
      p.weapons[4].ammo = Math.min(p.weapons[4].maxAmmo, p.weapons[4].ammo + 160);
      p.currentWeapon = 4;
      this.ui.showNotification('AMMU-NATION\nAK-47 equipada com +160 munições!');
    } else if (item === 'rpg') {
      p.weapons[5].ammo = Math.min(p.weapons[5].maxAmmo, p.weapons[5].ammo + 8);
      p.currentWeapon = 5;
      this.ui.showNotification('AMMU-NATION\nBazuca RPG equipada com +8 foguetes!');
    }
    return true;
  }

  update(dt, input, cameraYaw) {
    const p = this.player;

    if (this.fireTimer > 0) this.fireTimer -= dt;
    if (this.pnsCooldown > 0) this.pnsCooldown -= dt;
    if (this.cluckCooldown > 0) this.cluckCooldown -= dt;
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.muzzleLight.intensity = 0;
    }

    if (p.isDead || p.isBusted) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) this.respawnPlayer();
      this.sound.updateEngineSound(0, false);
      this.sound.updateSiren(false, dt);
      return;
    }

    if (p.vehicle) {
      this.updateDriving(dt, input);
      this.updateSquadDriveBy(dt);
    } else {
      this.updateOnFoot(dt, input, cameraYaw);
    }

    this.updateVehicles(dt);
    this.resolveVehicleToVehicleCollisions();
    this.updateNPCs(dt);
    this.updatePickups(dt);
    this.updateProjectiles(dt);
    this.updateParticles(dt);
    this.updatePoliceSpawning(dt);
    this.updateAmbientLivingCity(dt);
  }

  updateOnFoot(dt, input, cameraYaw) {
    const p = this.player;

    if (p.isSwimming) {
      const waterY = this.world.getWaterLevel(p.x, p.z);
      const gInfo = this.world.getGroundHeight(p.x, p.z, p.y);
      this.updateSwimming(dt, input, cameraYaw, waterY, gInfo);
      return;
    }

    let moveF = 0;
    let moveR = 0;
    if (input.forward) moveF += 1;
    if (input.backward) moveF -= 1;
    if (input.right) moveR += 1;
    if (input.left) moveR -= 1;

    const moving = moveF !== 0 || moveR !== 0;
    const maxSpeed = p.hasJetpack ? 21 : input.sprint ? 12.6 : 7.0;

    if (moving) {
      const fx = -Math.sin(cameraYaw);
      const fz = -Math.cos(cameraYaw);
      const rx = Math.cos(cameraYaw);
      const rz = -Math.sin(cameraYaw);
      let tx = fx * moveF + rx * moveR;
      let tz = fz * moveF + rz * moveR;
      const len = Math.hypot(tx, tz) || 1;
      tx = (tx / len) * maxSpeed;
      tz = (tz / len) * maxSpeed;

      // Inércia suave ao arrancar/virar
      const accel = Math.min(1, dt * 11);
      p.vx += (tx - p.vx) * accel;
      p.vz += (tz - p.vz) * accel;

      if (!input.fire) {
        const targetYaw = Math.atan2(-p.vx, -p.vz);
        let diff = targetYaw - p.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        p.yaw += diff * Math.min(1, dt * 14);
      }
      p.walkPhase += dt * (input.sprint ? 14 : 9.5);
    } else {
      const damp = Math.pow(0.001, dt);
      p.vx *= damp;
      p.vz *= damp;
      p.walkPhase = 0;
    }

    const res = this.world.resolveCircleCollision(p.x + p.vx * dt, p.z + p.vz * dt, 0.52, p.y);
    // Wall sliding suave a pé (remove apenas a componente normal contra a parede/guarda!)
    if (res.collided && (res.nx || res.nz)) {
      const vDotN = p.vx * res.nx + p.vz * res.nz;
      if (vDotN < 0) {
        p.vx -= res.nx * vDotN;
        p.vz -= res.nz * vDotN;
      }
    }
    p.x = res.x;
    p.z = res.z;

    // Ground Check com StepOffset (1.25m) e Ground Snapping contínuo em declives/pontes!
    const gInfo = this.world.getGroundHeight(p.x, p.z, p.y);
    const waterY = this.world.getWaterLevel(p.x, p.z);
    const STEP_OFFSET = 1.25;
    const GROUND_SNAP = 0.85;

    if (p.oxygen < p.maxOxygen) {
      p.oxygen = Math.min(p.maxOxygen, p.oxygen + dt * 28);
    }

    if (p.hasJetpack) {
      if (input.jump) p.vy = 12.5;
      else if (input.crouch) p.vy = -11;
      else p.vy *= 0.85;
      p.y = Math.max(gInfo.y, Math.min(68, p.y + p.vy * dt));
      const fScale = input.jump ? 1.6 : 0.75;
      p.parts.flameL.scale.y = fScale;
      p.parts.flameR.scale.y = fScale;
    } else {
      let jumped = false;
      if (input.jump && p.onGround) {
        p.vy = 8.6;
        p.onGround = false;
        jumped = true;
      }

      if (!jumped && p.onGround && gInfo.y >= p.y - GROUND_SNAP && gInfo.y <= p.y + STEP_OFFSET) {
        // Sobe e desce rampas / entrada da Ponte 25 de Abril suavemente sem perder contacto com o chão!
        p.y = gInfo.y;
        p.vy = 0;
        p.onGround = true;
      } else {
        p.vy -= 22 * dt;
        p.y += p.vy * dt;
        if (p.y <= gInfo.y) {
          p.y = gInfo.y;
          p.vy = 0;
          p.onGround = true;
        }
      }

      // Entrada automática em modo natação ao atingir água funda
      if (waterY !== null && (waterY - gInfo.y) >= 0.95 && p.y <= waterY - 0.75) {
        p.isSwimming = true;
        p.onGround = false;
        const impact = Math.min(2.2, Math.max(0.5, Math.abs(p.vy) / 11));
        this.sound.playWaterSplash(impact);
        this.spawnWaterSplash(p.x, waterY, p.z, Math.round(6 + impact * 6), impact);
        if (p.vy < -14) {
          p.y = Math.max(gInfo.y + 0.6, waterY - 0.9);
          p.vy *= 0.22;
          p.isUnderwater = true;
        } else {
          p.y = waterY;
          p.vy = 0;
          p.isUnderwater = false;
        }
        this.updateSwimming(dt, input, cameraYaw, waterY, gInfo);
        return;
      }

      // Ondulações ao andar na beira da praia / rampa rasa
      if (waterY !== null && p.y < waterY - 0.08 && Math.hypot(p.vx, p.vz) > 0.6) {
        p.rippleTimer -= dt;
        if (p.rippleTimer <= 0) {
          p.rippleTimer = 0.35;
          this.spawnWaterRipple(p.x, waterY, p.z, 1.8);
        }
      }
    }

    const horizSpd = Math.hypot(p.vx, p.vz);
    const swing = horizSpd > 0.6 && p.onGround ? Math.sin(p.walkPhase) * 0.65 : 0;
    p.parts.leftLeg.rotation.x = swing;
    p.parts.rightLeg.rotation.x = -swing;
    p.parts.leftArm.rotation.x = -swing * 0.7;
    p.parts.leftArm.rotation.z = 0;
    p.parts.rightArm.rotation.z = 0;
    if (this.fireTimer <= 0) {
      p.parts.rightArm.rotation.x = input.fire ? -Math.PI * 0.5 : swing * 0.7;
    }
    p.parts.gunMesh.visible = p.currentWeapon >= 2;

    p.mesh.position.set(p.x, p.y, p.z);
    p.mesh.rotation.set(0, p.yaw, 0);

    if (p.contactShadow) {
      const airH = Math.max(0, p.y - gInfo.y);
      const submerged = waterY !== null && gInfo.y < waterY - 0.15;
      if (submerged || airH > 6.5) {
        p.contactShadow.visible = false;
      } else {
        p.contactShadow.visible = true;
        p.contactShadow.position.y = (gInfo.y - p.y) + 0.024;
        const spread = 1.35 * (1 + Math.min(0.45, airH * 0.09));
        p.contactShadow.scale.set(spread, 1, spread);
        p.contactShadowMat.opacity = (0.44 - this.world.nightFactor * 0.14) * Math.exp(-airH * 0.55);
      }
    }

    // Pastelaria do Rossio restaura 100% de vida por $25
    const cb = this.world.cluckinBellPos;
    if (this.cluckCooldown <= 0 && Math.hypot(p.x - cb.x, p.z - cb.z) < cb.radius && p.health < p.maxHealth && p.money >= 25) {
      this.cluckCooldown = 5;
      p.money -= 25;
      p.health = p.maxHealth;
      this.sound.playCashSound();
      this.ui.showNotification('PASTELARIA ROSSIO\nPastel de Nata + Café (-$25)! Vida restaurada a 100%!');
    }

    // Divina Gula (Monte da Caparica) restaura 100% Vida + 50% Colete + Respeito por $15!
    const dg = this.world.divinaGulaPos;
    if (this.cluckCooldown <= 0 && dg && Math.hypot(p.x - dg.x, p.z - dg.z) < dg.radius && Math.abs(p.y - dg.y) < 3) {
      if (p.money >= 15 && (p.health < p.maxHealth || p.armor < p.maxArmor)) {
        this.cluckCooldown = 5;
        p.money -= 15;
        p.health = p.maxHealth;
        p.armor = Math.min(p.maxArmor, p.armor + 50);
        p.respect = Math.min(100, p.respect + 3);
        this.sound.playCashSound();
        this.ui.showNotification('DIVINA GULA — MONTE DA CAPARICA\nMenu Hambúrguer + Bebida (-$15)! Vida 100%, +50% Colete & Respeito +!');
      }
    }

    this.sound.updateEngineSound(0, false);
  }

  updateSwimming(dt, input, cameraYaw, waterY, gInfo) {
    const p = this.player;
    if (p.contactShadow) p.contactShadow.visible = false;

    // 1. Saída suave para terra firme (praia ou rampas dos cais)
    if (waterY === null || (waterY - gInfo.y) < 0.78) {
      p.isSwimming = false;
      p.isUnderwater = false;
      p.canClimbLedge = null;
      p.y = gInfo.y;
      p.vy = 0;
      p.onGround = true;
      p.mesh.rotation.set(0, p.yaw, 0);
      p.parts.leftArm.rotation.set(0, 0, 0);
      p.parts.rightArm.rotation.set(0, 0, 0);
      p.parts.leftLeg.rotation.set(0, 0, 0);
      p.parts.rightLeg.rotation.set(0, 0, 0);
      p.mesh.position.set(p.x, p.y, p.z);
      return;
    }

    // 2. Subir para o cais / paredão de Lisboa com [Espaço]
    p.canClimbLedge = !p.isUnderwater ? this.world.findNearestClimbLedge(p.x, p.z, waterY) : null;
    if (p.canClimbLedge && input.jump) {
      p.x = p.canClimbLedge.x;
      p.y = p.canClimbLedge.y;
      p.z = p.canClimbLedge.z;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.isSwimming = false;
      p.isUnderwater = false;
      p.onGround = true;
      p.canClimbLedge = null;
      p.mesh.rotation.set(0, p.yaw, 0);
      p.parts.leftArm.rotation.set(0, 0, 0);
      p.parts.rightArm.rotation.set(0, 0, 0);
      p.parts.leftLeg.rotation.set(0, 0, 0);
      p.parts.rightLeg.rotation.set(0, 0, 0);
      this.sound.playDiveSound(false);
      p.mesh.position.set(p.x, p.y, p.z);
      return;
    }

    // 3. Movimento horizontal relativo à câmara
    let moveF = 0;
    let moveR = 0;
    if (input.forward) moveF += 1;
    if (input.backward) moveF -= 1;
    if (input.right) moveR += 1;
    if (input.left) moveR -= 1;

    const moving = moveF !== 0 || moveR !== 0;
    const maxSpeed = p.isUnderwater ? (input.sprint ? 7.4 : 5.0) : (input.sprint ? 8.6 : 5.2);

    if (moving) {
      const fx = -Math.sin(cameraYaw);
      const fz = -Math.cos(cameraYaw);
      const rx = Math.cos(cameraYaw);
      const rz = -Math.sin(cameraYaw);
      let tx = fx * moveF + rx * moveR;
      let tz = fz * moveF + rz * moveR;
      const len = Math.hypot(tx, tz) || 1;
      tx = (tx / len) * maxSpeed;
      tz = (tz / len) * maxSpeed;

      const accel = Math.min(1, dt * 5.5);
      p.vx += (tx - p.vx) * accel;
      p.vz += (tz - p.vz) * accel;

      const targetYaw = Math.atan2(-p.vx, -p.vz);
      let diff = targetYaw - p.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.yaw += diff * Math.min(1, dt * 8);
    } else {
      const damp = Math.pow(0.04, dt);
      p.vx *= damp;
      p.vz *= damp;
    }

    const res = this.world.resolveCircleCollision(p.x + p.vx * dt, p.z + p.vz * dt, 0.52, p.y);
    if (res.collided && (res.nx || res.nz)) {
      const vDotN = p.vx * res.nx + p.vz * res.nz;
      if (vDotN < 0) {
        p.vx -= res.nx * vDotN;
        p.vz -= res.nz * vDotN;
      }
    }
    p.x = res.x;
    p.z = res.z;

    // Re-amostra água e solo após movimento horizontal
    const curWaterY = this.world.getWaterLevel(p.x, p.z);
    const curGround = this.world.getGroundHeight(p.x, p.z, p.y);
    if (curWaterY === null || (curWaterY - curGround.y) < 0.78) {
      p.isSwimming = false;
      p.isUnderwater = false;
      p.canClimbLedge = null;
      p.y = curGround.y;
      p.vy = 0;
      p.onGround = true;
      p.mesh.rotation.set(0, p.yaw, 0);
      p.parts.leftArm.rotation.set(0, 0, 0);
      p.parts.rightArm.rotation.set(0, 0, 0);
      p.parts.leftLeg.rotation.set(0, 0, 0);
      p.parts.rightLeg.rotation.set(0, 0, 0);
      p.mesh.position.set(p.x, p.y, p.z);
      return;
    }

    // 4. Controlo vertical: superfície vs mergulho [C] / subir [Espaço]
    if (!p.isUnderwater) {
      if (input.crouch && (curWaterY - curGround.y) > 1.5) {
        p.isUnderwater = true;
        p.y = curWaterY - 0.65;
        p.vy = -3.6;
        this.sound.playDiveSound(true);
        this.spawnWaterRipple(p.x, curWaterY, p.z, 2.8);
      } else {
        p.y += (curWaterY - p.y) * Math.min(1, dt * 10);
        p.vy = 0;
      }
    } else {
      let targetVy = 0.35;
      if (input.jump) targetVy = 4.4;
      else if (input.crouch) targetVy = -4.0;
      p.vy += (targetVy - p.vy) * Math.min(1, dt * 6);
      p.y += p.vy * dt;

      const minDepthY = curGround.y + 0.55;
      if (p.y < minDepthY) {
        p.y = minDepthY;
        p.vy = Math.max(0, p.vy);
      }
      if (p.y >= curWaterY - 0.32 && !input.crouch) {
        p.isUnderwater = false;
        p.y = curWaterY;
        p.vy = 0;
        this.sound.playDiveSound(false);
        this.spawnWaterRipple(p.x, curWaterY, p.z, 3.0);
      }
    }

    // 5. Oxigénio / fôlego e bolhas
    if (p.isUnderwater) {
      if (!p.godMode && !p.infiniteOxygen) {
        p.oxygen = Math.max(0, p.oxygen - dt * 4.2);
      }
      if (p.oxygen <= 0) {
        this.damagePlayer(15 * dt, true);
      }
      p.rippleTimer -= dt;
      if (p.rippleTimer <= 0) {
        p.rippleTimer = 0.28 + Math.random() * 0.22;
        this.spawnUnderwaterBubble(
          p.x + (Math.random() - 0.5) * 0.35,
          p.y + 0.15,
          p.z + (Math.random() - 0.5) * 0.35
        );
      }
    } else {
      p.oxygen = Math.min(p.maxOxygen, p.oxygen + dt * 28);
    }

    // 6. Som de braçada, ondulações e animação 3D de natação
    p.parts.gunMesh.visible = false;
    const horizSpd = Math.hypot(p.vx, p.vz);
    p.swimPhase += dt * (horizSpd > 0.4 ? (input.sprint ? 9.5 : 5.6) : 2.6);
    const ph = p.swimPhase;

    if (horizSpd > 0.5) {
      p.swimStrokeTimer -= dt;
      if (p.swimStrokeTimer <= 0) {
        p.swimStrokeTimer = input.sprint ? 0.34 : 0.58;
        this.sound.playSwimStroke(input.sprint && !p.isUnderwater);
        if (!p.isUnderwater) {
          this.spawnWaterRipple(p.x, curWaterY, p.z, input.sprint ? 3.2 : 2.3);
        }
      }
    } else if (!p.isUnderwater) {
      p.rippleTimer -= dt;
      if (p.rippleTimer <= 0) {
        p.rippleTimer = 1.1;
        this.spawnWaterRipple(p.x, curWaterY, p.z, 1.8);
      }
    }

    let targetBodyPitch = -0.18;
    let targetRoll = 0;
    let meshY = curWaterY - 1.36;
    let backOffset = 0.12;

    if (!p.isUnderwater && horizSpd <= 0.45) {
      // Flutuar parado (treading water)
      targetBodyPitch = -0.18;
      targetRoll = 0;
      meshY = curWaterY - 1.36;
      backOffset = 0.12;
      p.parts.leftArm.rotation.x = -0.5 + Math.sin(ph) * 0.35;
      p.parts.rightArm.rotation.x = -0.5 + Math.sin(ph + Math.PI) * 0.35;
      p.parts.leftArm.rotation.z = 0.35;
      p.parts.rightArm.rotation.z = -0.35;
      p.parts.leftLeg.rotation.x = Math.sin(ph * 1.4) * 0.4;
      p.parts.rightLeg.rotation.x = -Math.sin(ph * 1.4) * 0.4;
    } else if (!p.isUnderwater && input.sprint) {
      // Crawl rápido à superfície
      targetBodyPitch = -1.30;
      targetRoll = Math.sin(ph) * 0.16;
      meshY = curWaterY - 0.44;
      backOffset = 0.85;
      p.parts.leftArm.rotation.x = -Math.PI * 0.5 + Math.sin(ph) * 1.35;
      p.parts.rightArm.rotation.x = -Math.PI * 0.5 + Math.sin(ph + Math.PI) * 1.35;
      p.parts.leftArm.rotation.z = 0.18;
      p.parts.rightArm.rotation.z = -0.18;
      p.parts.leftLeg.rotation.x = Math.sin(ph * 2) * 0.45;
      p.parts.rightLeg.rotation.x = -Math.sin(ph * 2) * 0.45;
    } else {
      // Bruços à superfície ou mergulho subaquático
      const diveTilt = p.isUnderwater ? Math.max(-0.35, Math.min(0.35, p.vy * 0.08)) : 0;
      targetBodyPitch = (p.isUnderwater ? -1.35 : -1.16) + diveTilt;
      targetRoll = 0;
      meshY = p.isUnderwater ? p.y - 0.45 : curWaterY - 0.52;
      backOffset = 0.82;
      const sweep = Math.sin(ph);
      p.parts.leftArm.rotation.x = -1.35 + sweep * 0.65;
      p.parts.rightArm.rotation.x = -1.35 + sweep * 0.65;
      p.parts.leftArm.rotation.z = 0.55 + Math.max(0, -Math.cos(ph)) * 0.65;
      p.parts.rightArm.rotation.z = -p.parts.leftArm.rotation.z;
      p.parts.leftLeg.rotation.x = Math.sin(ph) * 0.42;
      p.parts.rightLeg.rotation.x = -Math.sin(ph) * 0.42;
    }

    p.mesh.rotation.order = 'YXZ';
    const rotLerp = Math.min(1, dt * 10);
    p.mesh.rotation.x += (targetBodyPitch - p.mesh.rotation.x) * rotLerp;
    p.mesh.rotation.z += (targetRoll - p.mesh.rotation.z) * rotLerp;
    p.mesh.rotation.y = p.yaw;
    p.mesh.position.set(
      p.x + Math.sin(p.yaw) * backOffset,
      meshY,
      p.z + Math.cos(p.yaw) * backOffset
    );

    this.sound.updateEngineSound(0, false);
  }

  updateDriving(dt, input) {
    const p = this.player;
    const v = p.vehicle;
    const spec = v.spec;

    const fwdX = -Math.sin(v.yaw);
    const fwdZ = -Math.cos(v.yaw);
    const rightX = Math.cos(v.yaw);
    const rightZ = -Math.sin(v.yaw);

    // Decompõe velocidade mundial em componente frontal e lateral (física de drift!)
    let forwardSpeed = v.vx * fwdX + v.vz * fwdZ;
    let lateralSpeed = v.vx * rightX + v.vz * rightZ;

    let throttle = 0;
    if (input.forward) throttle = 1;
    else if (input.backward) throttle = -1;

    const braking = (throttle < 0 && forwardSpeed > 1) || (throttle > 0 && forwardSpeed < -1) || input.jump;
    if (v.tailMat) {
      v.tailMat.emissiveIntensity = braking ? 2.4 : 0.45;
    }

    // Só acelera se estiver em contacto com o solo (não no ar!)
    if (!v.airborne) {
      if (throttle > 0) {
        forwardSpeed += spec.accel * dt;
      } else if (throttle < 0) {
        forwardSpeed -= spec.accel * (forwardSpeed > 0 ? 1.45 : 0.75) * dt;
      } else {
        forwardSpeed *= Math.pow(0.32, dt);
      }

      if (input.jump && !spec.isBike) {
        // Travão de mão: abranda ligeiramente e solta a traseira para DRIFT!
        forwardSpeed *= Math.pow(0.45, dt);
      } else if (input.jump && spec.isBike) {
        // Bunny hop na BMX!
        v.vy = 7.2;
        v.airborne = true;
      }

      forwardSpeed = Math.max(-spec.maxSpeed * 0.42, Math.min(spec.maxSpeed, forwardSpeed));

      // Direção visual das rodas dianteiras e rotação do chassis
      let targetSteer = 0;
      if (input.left) targetSteer = 1;
      else if (input.right) targetSteer = -1;
      v.steerAngle += (targetSteer * 0.48 - v.steerAngle) * Math.min(1, dt * 12);

      const speedRatio = Math.min(1, Math.abs(forwardSpeed) / 7);
      const dirSign = forwardSpeed >= -0.2 ? 1 : -1;
      const driftTurnBoost = input.jump && !spec.isBike ? 1.42 : 1.0;
      v.yaw += v.steerAngle * spec.turn * 1.9 * speedRatio * dirSign * driftTurnBoost * dt;

      // Atrito lateral: menor em travão de mão -> drift real!
      const lateralGrip = input.jump && !spec.isBike ? 1.55 : spec.grip;
      lateralSpeed *= Math.exp(-lateralGrip * dt);

      v.isDrifting = !spec.isBike && Math.abs(lateralSpeed) > 4.2 && Math.abs(forwardSpeed) > 8;

      // Marcas de pneus (skid marks) e fumo no drift!
      if (v.isDrifting) {
        this.skidTimer -= dt;
        if (this.skidTimer <= 0) {
          this.skidTimer = 0.055;
          const rearX = v.x - fwdX * (spec.d * 0.34);
          const rearZ = v.z - fwdZ * (spec.d * 0.34);
          this.spawnSkidMark(rearX + rightX * 0.75, v.y, rearZ + rightZ * 0.75, v.yaw);
          this.spawnSkidMark(rearX - rightX * 0.75, v.y, rearZ - rightZ * 0.75, v.yaw);
          this.spawnSpark(rearX, v.y + 0.2, rearZ, 0xd8d8df, 1.4);
          if (Math.random() < 0.35) this.sound.playTireScreech();
        }
      }

      // Inclinação realista da suspensão (Pitch + Roll)
      const targetPitch = throttle * 0.052 + (braking ? -0.062 : 0);
      const targetRoll = Math.max(-0.14, Math.min(0.14, -lateralSpeed * 0.013));
      v.pitch += (targetPitch - v.pitch) * Math.min(1, dt * 8);
      v.roll += (targetRoll - v.roll) * Math.min(1, dt * 8);

      // Reconstroi velocidade mundial com novo yaw
      const nFwdX = -Math.sin(v.yaw);
      const nFwdZ = -Math.cos(v.yaw);
      const nRightX = Math.cos(v.yaw);
      const nRightZ = -Math.sin(v.yaw);
      v.vx = nFwdX * forwardSpeed + nRightX * lateralSpeed;
      v.vz = nFwdZ * forwardSpeed + nRightZ * lateralSpeed;
    } else {
      v.isDrifting = false;
    }

    v.speed = forwardSpeed;
    v.lateralSpeed = lateralSpeed;

    // Hidráulica no Lowrider [X]
    if (spec.isLowrider && input.hydraulics && v.hydraulicsPhase <= 0) {
      v.hydraulicsPhase = 1;
      this.sound.playHydraulics();
    }

    if (input.horn) {
      this.sound.playHorn();
      input.horn = false;
    }

    // Movimento e colisões com Wall-Sliding real (tocar na guarda da ponte desliza em vez de bloquear!)
    const nextX = v.x + v.vx * dt;
    const nextZ = v.z + v.vz * dt;
    const res = this.world.resolveCircleCollision(nextX, nextZ, spec.isBike ? 0.85 : 1.9, v.y);
    if (res.collided) {
      const nx = res.nx || 0;
      const nz = res.nz || 0;
      const vDotN = v.vx * nx + v.vz * nz;
      if (vDotN < 0) {
        const normalImpact = -vDotN;
        if (normalImpact > 11) {
          this.damageVehicle(v, normalImpact * 0.45, false);
          this.sound.playCrashSound(normalImpact / 28);
          this.spawnSpark(v.x, v.y + 0.8, v.z, 0xffcc44, 4);
        }
        // Remove apenas a velocidade contra a parede (mantém 93% da velocidade tangencial para deslizar na guarda!)
        v.vx = (v.vx - nx * vDotN * 1.15) * 0.93;
        v.vz = (v.vz - nz * vDotN * 1.15) * 0.93;
      }
    }
    v.x = res.x;
    v.z = res.z;

    // Altura do solo, Ponte 25 de Abril, Rampas Acrobáticas e Gravidade!
    // Amostra o centro e os eixos dianteiro/traseiro: o para-choques sobe logo no chanfro da rampa, sem degrau.
    const halfWB = spec.d * 0.32;
    const gfX = -Math.sin(v.yaw);
    const gfZ = -Math.cos(v.yaw);
    const gInfo = this.world.getGroundHeight(v.x, v.z, v.y);
    const gFront = this.world.getGroundHeight(v.x + gfX * halfWB, v.z + gfZ * halfWB, v.y);
    const gRear = this.world.getGroundHeight(v.x - gfX * halfWB, v.z - gfZ * halfWB, v.y);
    const onRampNow = !v.airborne && !gInfo.onBridge && (gInfo.onRamp || gFront.onRamp);
    if (gInfo.onBridge) {
      v.y = gInfo.y;
      v.vy = 0;
      v.airborne = false;
      if (gInfo.bridgePitch) {
        const goingSouth = Math.cos(v.yaw) < 0 ? 1 : -1;
        v.pitch = gInfo.bridgePitch * goingSouth;
      }
    } else if (onRampNow) {
      const ref = gInfo.onRamp ? gInfo : gFront;
      v.y = gInfo.onRamp ? gInfo.y : Math.max(gInfo.y, (gFront.y + gRear.y) * 0.5);
      // Componente da velocidade no sentido de subida da rampa
      const rampFwdX = -Math.sin(ref.rampYaw);
      const rampFwdZ = -Math.cos(ref.rampYaw);
      const climbSpeed = v.vx * rampFwdX + v.vz * rampFwdZ;
      v.vy = Math.max(0, climbSpeed * (ref.slopeFactor || 0) * 1.08);
      v.jumpedRampName = ref.rampName;
      v.jumpStartX = v.x;
      v.jumpStartZ = v.z;
      const targetPitch = gInfo.onRamp ? gInfo.rampPitch : Math.atan2(gFront.y - gRear.y, halfWB * 2);
      v.pitch += (targetPitch - v.pitch) * Math.min(1, dt * 14);
    } else {
      v.vy -= 21 * dt;
      v.y += v.vy * dt;
      if (v.airborne) {
        // Arco de salto natural: o nariz acompanha a trajetória
        const airPitch = Math.max(-0.5, Math.min(0.5, Math.atan2(v.vy, Math.max(6, Math.abs(forwardSpeed)))));
        v.pitch += (airPitch - v.pitch) * Math.min(1, dt * 3);
      }
      if (v.y <= gInfo.y) {
        if (v.airborne) {
          v.suspVel -= Math.min(4.5, Math.abs(v.vy) * 0.25);
          const jumpDist = Math.hypot(v.x - v.jumpStartX, v.z - v.jumpStartZ);
          if (v.jumpedRampName && jumpDist >= 10) {
            const bonus = Math.min(2000, Math.round(jumpDist * 14));
            p.money += bonus;
            p.respect = Math.min(100, p.respect + 4);
            this.sound.playStuntSound();
            this.ui.showStuntBanner(v.jumpedRampName, Math.round(jumpDist), bonus);
          }
          v.jumpedRampName = '';
        }
        v.y = gInfo.y;
        v.vy = 0;
        v.airborne = false;
      } else if (v.y > gInfo.y + 0.55) {
        v.airborne = true;
      }
    }

    // Mola da suspensão vertical
    v.suspVel += -v.suspOffset * 48 * dt;
    v.suspVel *= Math.exp(-7 * dt);
    v.suspOffset += v.suspVel * dt;

    p.x = v.x;
    p.y = v.y;
    p.z = v.z;
    p.yaw = v.yaw;

    // Física hidrodinâmica se o veículo entrar no Rio Tejo ou Oceano Atlântico
    const vWaterY = this.world.getWaterLevel(v.x, v.z);
    if (vWaterY !== null && v.y < vWaterY) {
      const subDepth = vWaterY - v.y;
      v.vx *= Math.pow(0.18, dt);
      v.vz *= Math.pow(0.18, dt);
      v.rippleTimer = (v.rippleTimer || 0) - dt;
      if (v.rippleTimer <= 0) {
        v.rippleTimer = 0.25;
        this.spawnWaterRipple(v.x, vWaterY, v.z, 3.6);
      }
      if (subDepth > 0.95) {
        v.vy = Math.max(v.vy, -3.5);
        v.waterFloodTimer = (v.waterFloodTimer || 0) + dt;
        if (v.waterFloodTimer >= 0.55) {
          v.waterFloodTimer = 0;
          this.exitVehicle();
          p.isSwimming = true;
          p.isUnderwater = false;
          p.y = vWaterY;
          v.vx = 0;
          v.vz = 0;
          this.sound.playWaterSplash(1.2);
          this.spawnWaterSplash(p.x, vWaterY, p.z, 10, 1.1);
          this.ui.showNotification('VEÍCULO ALAGADO!\nSaíste a nadar antes do carro afundar!');
          return;
        }
      }
    } else {
      v.waterFloodTimer = 0;
    }

    // Verifica Hidrantes partidos pelo carro!
    for (const hy of this.world.hydrants) {
      if (!hy.broken && Math.hypot(v.x - hy.x, v.z - hy.z) < 2.2) {
        hy.broken = true;
        hy.body.rotation.x = Math.PI / 2;
        hy.body.position.y = 0.2;
        this.sound.playCrashSound(0.4);
      }
    }

    // Verifica Bombas de Gasolina atingidas em velocidade!
    if (Math.abs(forwardSpeed) > 12) {
      for (const fp of this.world.fuelPumps) {
        if (!fp.exploded && Math.hypot(v.x - fp.x, v.z - fp.z) < 2.4) {
          this.detonateFuelPump(fp, true);
        }
      }
    }

    // Verifica ambos os Pay 'n' Spray!
    if (this.pnsCooldown <= 0 && !spec.isBike) {
      for (const pns of this.world.payNSprays) {
        if (Math.hypot(v.x - pns.x, v.z - pns.z) < pns.radius) {
          this.pnsCooldown = 7;
          v.health = v.maxHealth;
          const colors = [0x26853f, 0x1e66b8, 0xd92626, 0xd99b26, 0x1e2028, 0x7a3eb1, 0xe8e8ef];
          if (v.bodyMat && !spec.isPolice && !spec.isAmbulance) {
            v.bodyMat.color.setHex(colors[Math.floor(Math.random() * colors.length)]);
          }
          this.clearWanted();
          this.sound.playCashSound();
          this.ui.showNotification(`PAY 'N' SPRAY (${pns.name})\nPintura nova, veículo reparado e estrelas limpas!`);
          break;
        }
      }
    }

    this.sound.updateEngineSound(forwardSpeed, true, v.type);
  }

  updateSquadDriveBy(dt) {
    const p = this.player;
    const riders = this.getRecruitedSquad().filter((h) => h.inPlayerCar);
    if (riders.length === 0) return;

    for (const h of riders) {
      h.x = p.x;
      h.y = p.y;
      h.z = p.z;
    }

    this.squadShootTimer -= dt;
    if (this.squadShootTimer > 0) return;

    // Procura Ballas, Vagos ou Polícia próximos para os manos dispararem das janelas!
    let target = null;
    let bestD = 36;
    for (const npc of this.npcs) {
      if (npc.dead || npc.inPlayerCar) continue;
      const isEnemy =
        npc.faction === 'ballas' ||
        npc.faction === 'vagos' ||
        npc.faction === 'boss' ||
        (p.wantedLevel > 0 && (npc.faction === 'police' || npc.faction === 'swat'));
      if (!isEnemy) continue;
      const d = Math.hypot(npc.x - p.x, npc.z - p.z);
      if (d < bestD) {
        bestD = d;
        target = npc;
      }
    }

    if (target) {
      this.squadShootTimer = Math.max(0.18, 0.45 / riders.length);
      this.sound.playGunshot('smg');
      this.spawnTracer(
        new THREE.Vector3(p.x, p.y + 1.25, p.z),
        new THREE.Vector3(target.x, target.y + 1.1, target.z),
        0x7ee28d
      );
      this.damageNPC(target, 28, true, (Math.random() - 0.5) * 4, 2, (Math.random() - 0.5) * 4);
    }
  }

  updateVehicles(dt) {
    const nightCones = this.world.nightFactor > 0.25;
    const baseCarShadowAlpha = 0.52 - this.world.nightFactor * 0.16;
    if (this.npcShadowMat) {
      this.npcShadowMat.opacity = 0.38 - this.world.nightFactor * 0.12;
    }

    const updateVehicleContactShadow = (v) => {
      if (!v.contactShadow) return;
      const gShadow = this.world.getGroundHeight(v.x, v.z, v.y);
      const waterY = this.world.getWaterLevel(v.x, v.z);
      const airH = Math.max(0, v.y - gShadow.y);
      const submerged = waterY !== null && gShadow.y < waterY - 0.3 && v.y < waterY + 0.5;
      if (submerged || airH > 7.5) {
        v.contactShadow.visible = false;
        return;
      }
      v.contactShadow.visible = true;
      v.contactShadow.position.y = (gShadow.y - v.y) + 0.028;
      const spread = 1 + Math.min(0.45, airH * 0.085);
      v.contactShadow.scale.set(v.shadowBaseW * spread, 1, v.shadowBaseD * spread);
      v.contactShadowMat.opacity = baseCarShadowAlpha * Math.exp(-airH * 0.55);
    };

    for (const v of this.vehicles) {
      if (v.honkCooldown > 0) v.honkCooldown -= dt;

      for (const cone of v.headlightCones) {
        cone.visible = !v.exploded && nightCones;
      }

      if (v.exploded) {
        // Gravidade se explodiu no ar
        const gInfo = this.world.getGroundHeight(v.x, v.z, v.y);
        if (v.y > gInfo.y || v.vy > 0) {
          v.vy -= 21 * dt;
          v.y = Math.max(gInfo.y, v.y + v.vy * dt);
          v.mesh.position.set(v.x, v.y, v.z);
        }
        updateVehicleContactShadow(v);
        continue;
      }

      if (v !== this.player.vehicle) {
        if (v.aiTraffic) {
          this.updateTrafficAI(v, dt);
        } else if (v.aiDriveTarget || v.aiChasePlayer || (v.aiPolice && this.player.wantedLevel > 0)) {
          // Viaturas da PSP perseguem CJ se estiver avistado, caso contrário procuram na Última Posição Conhecida!
          const chasingLive = !v.aiPolice || this.player.policeSpotted;
          const tx = v.aiDriveTarget ? v.aiDriveTarget.x : chasingLive ? this.player.x : this.player.lastKnownX;
          const tz = v.aiDriveTarget ? v.aiDriveTarget.z : chasingLive ? this.player.z : this.player.lastKnownZ;
          const dx = tx - v.x;
          const dz = tz - v.z;
          const d = Math.hypot(dx, dz);
          const stopDist = v.aiDriveTarget ? 5 : chasingLive ? 11 : 7;
          if (d > stopDist) {
            const targetYaw = Math.atan2(-dx, -dz);
            let diff = targetYaw - v.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            v.yaw += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));
            v.speed = v.aiPolice ? (chasingLive ? 25 : 15) : 21;
            v.vx = -Math.sin(v.yaw) * v.speed;
            v.vz = -Math.cos(v.yaw) * v.speed;
            const res = this.world.resolveCircleCollision(v.x + v.vx * dt, v.z + v.vz * dt, 1.9, v.y, { keepOnLand: true });
            v.x = res.x;
            v.z = res.z;
          } else {
            v.speed *= 0.85;
            v.vx *= 0.85;
            v.vz *= 0.85;
          }
        } else {
          v.vx *= Math.pow(0.12, dt);
          v.vz *= Math.pow(0.12, dt);
          v.speed = Math.hypot(v.vx, v.vz);
          const res = this.world.resolveCircleCollision(v.x + v.vx * dt, v.z + v.vz * dt, 1.85, v.y);
          v.x = res.x;
          v.z = res.z;
        }

        const gInfo = this.world.getGroundHeight(v.x, v.z, v.y);
        v.y += (gInfo.y - v.y) * Math.min(1, dt * 10);
      }

      // Atropelar NPCs com física de impacto (voam para o ar!)
      const spd = Math.hypot(v.vx, v.vz);
      if (spd > 8.5) {
        for (const npc of this.npcs) {
          if (npc.dead || npc.inPlayerCar) continue;
          if (Math.hypot(npc.x - v.x, npc.z - v.z) < 2.0) {
            this.damageNPC(npc, 125, v === this.player.vehicle, v.vx * 0.75, 7.5, v.vz * 0.75);
            this.sound.playHitSound();
          }
        }
      }

      // Hidráulica animada + suspensão + pitch/roll no chassis
      let hydHop = 0;
      if (v.hydraulicsPhase > 0) {
        v.hydraulicsPhase -= dt * 2.5;
        hydHop = Math.sin(Math.max(0, v.hydraulicsPhase) * Math.PI) * 0.8;
      }
      if (v.chassisGroup) {
        v.chassisGroup.position.y = Math.max(-0.22, v.suspOffset) + hydHop;
        v.chassisGroup.rotation.x = v.pitch;
        v.chassisGroup.rotation.z = v.roll;
      }

      // Rodas giram e viram!
      for (const pv of v.frontWheelPivots) {
        pv.rotation.y = v.steerAngle;
      }
      for (const w of v.wheels) {
        w.rotation.x -= v.speed * dt * 0.95;
      }

      if (v.sirenBar) {
        const sirenOn = (v.aiPolice && this.player.wantedLevel > 0) || (v === this.player.vehicle && v.spec.isPolice);
        v.sirenBar.rotation.y += sirenOn ? dt * 14 : 0;
      }

      // Estágios de dano: fumo branco (<50%) -> fogo/fumo negro (<25%)
      if (v.health < v.maxHealth * 0.5) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = v.health < v.maxHealth * 0.25 ? 0.08 : 0.18;
          const smokeCol = v.health < v.maxHealth * 0.25 ? (Math.random() < 0.5 ? 0xff5500 : 0x1a1a1a) : 0x888890;
          this.spawnSpark(v.x - Math.sin(v.yaw) * 1.5, v.y + 1.2, v.z - Math.cos(v.yaw) * 1.5, smokeCol, 2.5);
        }
      }

      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.y = v.yaw;
      updateVehicleContactShadow(v);
    }
  }

  updateTrafficAI(v, dt) {
    if (!v.trafficEdge) {
      v.trafficEdge = this.world.findNearestTrafficEdge(v.x, v.z, v.y);
      if (!v.trafficEdge) return;
      v.trafficLaneOffset = v.trafficEdge.lanes[0] || 3.1;
    }

    const edge = v.trafficEdge;
    const targetX = edge.vNode.x + edge.rnx * v.trafficLaneOffset;
    const targetZ = edge.vNode.z + edge.rnz * v.trafficLaneOffset;
    const toEndX = targetX - v.x;
    const toEndZ = targetZ - v.z;
    const distToEnd = Math.hypot(toEndX, toEndZ);

    // Transita suavemente para a próxima via (incluindo curvas e diagonais!) ao chegar à interseção
    if (distToEnd < 5.2) {
      const next = this.world.pickNextTrafficEdge(edge, v.trafficLaneOffset);
      if (next && next.edge) {
        v.trafficEdge = next.edge;
        v.trafficLaneOffset = next.laneOffset;
        v.trafficAxis = next.edge.signalAxis || 'ns';
      }
    }

    const fwdX = -Math.sin(v.yaw);
    const fwdZ = -Math.cos(v.yaw);

    // Verifica obstáculo à frente (outro carro ou o jogador)
    let blocked = false;
    const dpX = this.player.x - v.x;
    const dpZ = this.player.z - v.z;
    const dpFwd = dpX * fwdX + dpZ * fwdZ;
    const dpSide = Math.abs(dpX * Math.cos(v.yaw) - dpZ * Math.sin(v.yaw));
    if (dpFwd > 1 && dpFwd < 12 && dpSide < 2.7 && Math.abs(this.player.y - v.y) < 3.5) {
      blocked = true;
      if (v.honkCooldown <= 0 && Math.hypot(dpX, dpZ) < 16) {
        v.honkCooldown = 3.5;
        this.sound.playHorn();
      }
    }

    if (!blocked) {
      for (const other of this.vehicles) {
        if (other === v || Math.abs(other.y - v.y) > 3.5) continue;
        const dx = other.x - v.x;
        const dz = other.z - v.z;
        const proj = dx * fwdX + dz * fwdZ;
        const side = Math.abs(dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw));
        if (proj > 2 && proj < 11.2 && side < 2.4) {
          blocked = true;
          break;
        }
      }
    }

    // Respeita semáforo vermelho antes das grandes interseções sinalizadas
    if (!blocked && v.trafficEdge && v.trafficEdge.hasSignal && distToEnd > 9 && distToEnd < 18) {
      if (!this.world.isTrafficLightGreen(v.trafficEdge.signalAxis)) {
        blocked = true;
      }
    }

    const maxCruise = v.trafficEdge && v.trafficEdge.tier === 'avenue' ? 17.5 : 13.5;
    const desiredSpeed = blocked ? 0 : maxCruise;
    v.speed += (desiredSpeed - v.speed) * Math.min(1, dt * 4.5);
    if (v.tailMat) v.tailMat.emissiveIntensity = blocked ? 2.2 : 0.45;

    if (v.speed > 0.2 && distToEnd > 0.5) {
      const desiredYaw = Math.atan2(-toEndX, -toEndZ);
      let diff = desiredYaw - v.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      v.yaw += diff * Math.min(1, dt * 5.8);
      v.steerAngle = Math.max(-0.4, Math.min(0.4, diff * 0.6));
    } else {
      v.steerAngle *= 0.85;
    }

    v.vx = -Math.sin(v.yaw) * v.speed;
    v.vz = -Math.cos(v.yaw) * v.speed;
    v.x += v.vx * dt;
    v.z += v.vz * dt;
  }

  resolveVehicleToVehicleCollisions() {
    const len = this.vehicles.length;
    for (let i = 0; i < len; i++) {
      const a = this.vehicles[i];
      for (let j = i + 1; j < len; j++) {
        const b = this.vehicles[j];
        if (Math.abs(a.y - b.y) > 2.2) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minDist = (a.spec.isBike || b.spec.isBike) ? 2.2 : 3.5;
        if (dist > 0.01 && dist < minDist) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minDist - dist) * 0.52;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;

          // Transferência de impulso entre veículos
          const relVx = b.vx - a.vx;
          const relVz = b.vz - a.vz;
          const sepVel = relVx * nx + relVz * nz;
          if (sepVel < 0) {
            const jImp = -sepVel * 0.72;
            a.vx -= nx * jImp;
            a.vz -= nz * jImp;
            b.vx += nx * jImp;
            b.vz += nz * jImp;
            if (Math.abs(sepVel) > 9) {
              if (a === this.player.vehicle || b === this.player.vehicle) {
                this.sound.playCrashSound(Math.abs(sepVel) / 22);
              }
              this.spawnSpark((a.x + b.x) * 0.5, a.y + 0.9, (a.z + b.z) * 0.5, 0xffcc44, 3);
              this.damageVehicle(a, Math.abs(sepVel) * 0.45, b === this.player.vehicle);
              this.damageVehicle(b, Math.abs(sepVel) * 0.45, a === this.player.vehicle);
            }
          }
        }
      }
    }
  }

  updateNPCs(dt) {
    const p = this.player;
    let closestCopDist = Infinity;

    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const npc = this.npcs[i];

      if (npc.speechTimer > 0) npc.speechTimer -= dt;

      if (npc.dead) {
        if (npc.contactShadow) npc.contactShadow.visible = false;
        // Física de queda / voo (knockback + cambalhota)
        npc.deadTimer += dt;
        const gInfo = this.world.getGroundHeight(npc.x, npc.z, npc.y);
        if (npc.y > gInfo.y + 0.25 || npc.vy > 0) {
          npc.vy -= 22 * dt;
          npc.x += npc.vx * dt;
          npc.z += npc.vz * dt;
          npc.y = Math.max(gInfo.y + 0.22, npc.y + npc.vy * dt);
          npc.mesh.rotation.x += npc.ragdollTumble * dt;
          npc.mesh.position.set(npc.x, npc.y, npc.z);
        } else {
          npc.mesh.rotation.x = -Math.PI / 2;
          npc.mesh.position.y = gInfo.y + 0.22;
        }
        // Remove corpos antigos não-missão após 22s para manter 60fps
        if (npc.deadTimer > 22 && !npc.missionTag) {
          this.scene.remove(npc.mesh);
          this.npcs.splice(i, 1);
        }
        continue;
      }

      if (npc.inPlayerCar) continue;

      if (npc.shootCooldown > 0) npc.shootCooldown -= dt;
      if (npc.fleeTimer > 0) npc.fleeTimer -= dt;
      npc.strafeTimer -= dt;
      if (npc.strafeTimer <= 0) {
        npc.strafeTimer = 1.4 + Math.random() * 2;
        npc.strafeDir *= -1;
      }

      let target = null;
      let targetIsPlayer = false;
      let moveSpeed = 3.2;

      if (npc.faction === 'ballas' || npc.faction === 'vagos' || npc.faction === 'boss') {
        const dPlayer = Math.hypot(p.x - npc.x, p.z - npc.z);
        if (dPlayer < (npc.faction === 'boss' ? 52 : 38)) {
          target = p;
          targetIsPlayer = true;
          if (Math.random() < 0.004 && npc.speechTimer <= 0) {
            this.npcSay(npc, npc.faction === 'vagos' ? SPEECH_LINES.vagos : SPEECH_LINES.ballas);
          }
        } else {
          for (const other of this.npcs) {
            if (!other.dead && !other.inPlayerCar && other.faction === 'grove' && Math.hypot(other.x - npc.x, other.z - npc.z) < 30) {
              target = other;
              break;
            }
          }
        }
      } else if (npc.faction === 'grove') {
        for (const other of this.npcs) {
          const isHostile =
            other.faction === 'ballas' ||
            other.faction === 'vagos' ||
            other.faction === 'boss' ||
            (p.wantedLevel > 0 && (other.faction === 'police' || other.faction === 'swat'));
          if (!other.dead && !other.inPlayerCar && isHostile && Math.hypot(other.x - npc.x, other.z - npc.z) < 36) {
            target = other;
            break;
          }
        }
        if (!target && npc.recruited) {
          const d = Math.hypot(p.x - npc.x, p.z - npc.z);
          if (d > 4.5) {
            npc.yaw = Math.atan2(-(p.x - npc.x), -(p.z - npc.z));
            moveSpeed = d > 13 ? 10.2 : 6.4;
            const res = this.world.resolveCircleCollision(
              npc.x - Math.sin(npc.yaw) * moveSpeed * dt,
              npc.z - Math.cos(npc.yaw) * moveSpeed * dt,
              0.48,
              npc.y,
              { keepOnLand: true }
            );
            npc.x = res.x;
            npc.z = res.z;
            npc.walkPhase += dt * 10;
          }
        }
      } else if (npc.faction === 'police' || npc.faction === 'swat') {
        if (p.wantedLevel > 0) {
          const dCop = Math.hypot(p.x - npc.x, p.z - npc.z);
          if (dCop < closestCopDist && Math.abs(p.y - npc.y) < 4) closestCopDist = dCop;

          if (p.policeSpotted) {
            target = p;
            targetIsPlayer = true;
            moveSpeed = npc.faction === 'swat' ? 6.8 : 6.2;
            if (Math.random() < 0.004 && npc.speechTimer <= 0) {
              this.npcSay(npc, npc.faction === 'swat' ? SPEECH_LINES.swat : SPEECH_LINES.police);
            }
          } else {
            // Quando CJ está escondido, a PSP só vai procurar na Última Posição Conhecida!
            const dLast = Math.hypot(p.lastKnownX - npc.x, p.lastKnownZ - npc.z);
            if (dLast > 7) {
              npc.yaw = Math.atan2(-(p.lastKnownX - npc.x), -(p.lastKnownZ - npc.z));
              const res = this.world.resolveCircleCollision(
                npc.x - Math.sin(npc.yaw) * 4.5 * dt,
                npc.z - Math.cos(npc.yaw) * 4.5 * dt,
                0.48,
                npc.y,
                { keepOnLand: true }
              );
              npc.x = res.x;
              npc.z = res.z;
              npc.walkPhase += dt * 7;
            }
          }
        }
      } else if (npc.hostileToPlayer) {
        if (Math.hypot(p.x - npc.x, p.z - npc.z) < 26) {
          target = p;
          targetIsPlayer = true;
          moveSpeed = 5.4;
        }
      }

      if (target) {
        const dx = target.x - npc.x;
        const dz = target.z - npc.z;
        const dist = Math.hypot(dx, dz);
        npc.yaw = Math.atan2(-dx, -dz);

        let stepX = 0;
        let stepZ = 0;
        const hasGun = npc.faction !== 'civilian';
        const idealRange = hasGun ? 13 : 2.1;

        if (dist > idealRange) {
          stepX = -Math.sin(npc.yaw) * moveSpeed;
          stepZ = -Math.cos(npc.yaw) * moveSpeed;
        } else if (hasGun && dist < 24) {
          // Deslocação tática lateral (strafing) durante tiroteios!
          stepX = Math.cos(npc.yaw) * npc.strafeDir * 2.8;
          stepZ = -Math.sin(npc.yaw) * npc.strafeDir * 2.8;
        }

        if (stepX !== 0 || stepZ !== 0) {
          const res = this.world.resolveCircleCollision(npc.x + stepX * dt, npc.z + stepZ * dt, 0.48, npc.y, { keepOnLand: true });
          npc.x = res.x;
          npc.z = res.z;
          npc.walkPhase += dt * 9;
        }

        if (hasGun && dist < 34 && npc.shootCooldown <= 0) {
          npc.shootCooldown = npc.faction === 'swat' || npc.faction === 'boss' ? 0.35 : npc.faction === 'police' ? 0.72 : 0.85;
          this.npcFireAt(npc, target, targetIsPlayer);
        } else if (!hasGun && dist < 2.6 && npc.shootCooldown <= 0) {
          npc.shootCooldown = 0.85;
          if (targetIsPlayer) this.damagePlayer(6);
        }
      } else if (!npc.recruited) {
        // =====================================================================
        // NAVEGAÇÃO PEDONAL RESTRITA A PASSEIOS, PRAÇAS E PASSADEIRAS (Grafo!)
        // =====================================================================
        const fleeing = npc.fleeTimer > 0;
        const spd = fleeing ? 7.4 : 2.35;

        // Se por acaso foi expulso de um carro na estrada, regressa primeiro ao passeio mais próximo!
        if (!this.world.isPedestrianWalkable(npc.x, npc.z, npc.y, npc.navEdgeType === 'crosswalk')) {
          const safe = this.world.findNearestPedestrianPoint(npc.x, npc.z, npc.y, 24);
          if (safe) {
            const dx = safe.x - npc.x;
            const dz = safe.z - npc.z;
            const d = Math.hypot(dx, dz) || 1;
            npc.yaw = Math.atan2(-dx, -dz);
            const step = Math.min(d, (fleeing ? 7.8 : 4.2) * dt);
            npc.x += (dx / d) * step;
            npc.z += (dz / d) * step;
            npc.walkPhase += dt * 9;
            if (d < 1.2) {
              npc.navNode = this.world.findNearestPedNode(npc.x, npc.z, npc.y);
              const nextEdge = this.pickNextPedestrianEdge(npc.navNode, null, fleeing);
              if (nextEdge) {
                npc.navTargetNode = nextEdge.node;
                npc.navEdgeType = nextEdge.type;
                npc.navCrossAxis = nextEdge.crossAxis;
              }
            }
          }
        } else if (npc.waitTimer > 0) {
          // Aguarda no passeio (ex.: semáforo vermelho para peões)
          npc.waitTimer -= dt;
          npc.walkPhase = 0;
        } else {
          if (!npc.navTargetNode) {
            npc.navNode = this.world.findNearestPedNode(npc.x, npc.z, npc.y);
            const nextEdge = this.pickNextPedestrianEdge(npc.navNode, npc.navPrevNode, fleeing);
            if (nextEdge) {
              npc.navTargetNode = nextEdge.node;
              npc.navEdgeType = nextEdge.type;
              npc.navCrossAxis = nextEdge.crossAxis;
            }
          }

          if (npc.navTargetNode) {
            const dx = npc.navTargetNode.x - npc.x;
            const dz = npc.navTargetNode.z - npc.z;
            const distToNode = Math.hypot(dx, dz);

            if (distToNode < 1.35) {
              // Chegou ao canto/nó do passeio: escolhe próximo segmento (passeio ou passadeira verde!)
              npc.navPrevNode = npc.navNode;
              npc.navNode = npc.navTargetNode;
              const nextEdge = this.pickNextPedestrianEdge(npc.navNode, npc.navPrevNode, fleeing);
              if (nextEdge) {
                npc.navTargetNode = nextEdge.node;
                npc.navEdgeType = nextEdge.type;
                npc.navCrossAxis = nextEdge.crossAxis;
              } else {
                // Todos os caminhos exigem passadeira vermelha -> espera 1.2s no passeio!
                npc.waitTimer = 1.2;
              }
            } else {
              npc.yaw = Math.atan2(-dx, -dz);
              const nextX = npc.x + (dx / distToNode) * spd * dt;
              const nextZ = npc.z + (dz / distToNode) * spd * dt;
              const res = this.world.resolveCircleCollision(nextX, nextZ, 0.45, npc.y, { keepOnLand: true });

              // Guarda rígida (NavMesh Area Mask): impede estritamente pisar a estrada fora de passadeiras!
              const allowCW = npc.navEdgeType === 'crosswalk';
              if (this.world.isPedestrianWalkable(res.x, res.z, npc.y, allowCW)) {
                npc.x = res.x;
                npc.z = res.z;
                npc.walkPhase += dt * spd * 2.2;
              } else {
                // Re-calcula um destino estritamente no passeio atual
                npc.navNode = this.world.findNearestPedNode(npc.x, npc.z, npc.y);
                const fallback = this.pickNextPedestrianEdge(npc.navNode, npc.navTargetNode, fleeing);
                if (fallback) {
                  npc.navTargetNode = fallback.node;
                  npc.navEdgeType = fallback.type;
                  npc.navCrossAxis = fallback.crossAxis;
                } else {
                  npc.waitTimer = 0.8;
                }
              }
            }
          }
        }
      }

      const gInfo = this.world.getGroundHeight(npc.x, npc.z, npc.y);
      npc.y = gInfo.y;

      const swing = Math.sin(npc.walkPhase) * 0.55;
      npc.parts.leftLeg.rotation.x = swing;
      npc.parts.rightLeg.rotation.x = -swing;
      npc.parts.rightArm.rotation.x = target ? -Math.PI * 0.45 : -swing * 0.6;
      npc.mesh.position.set(npc.x, npc.y, npc.z);
      npc.mesh.rotation.y = npc.yaw;
      if (npc.contactShadow) {
        npc.contactShadow.visible = Math.hypot(npc.x - p.x, npc.z - p.z) < 58;
      }
    }

    if (p.wantedLevel > 0 && !p.vehicle && closestCopDist < 2.3) {
      p.bustedTimer += dt;
      if (p.bustedTimer > 2.2) this.triggerBusted();
    } else {
      p.bustedTimer = Math.max(0, p.bustedTimer - dt);
    }
  }

  npcFireAt(npc, target, targetIsPlayer) {
    this.spawnTracer(
      new THREE.Vector3(npc.x, npc.y + 1.38, npc.z),
      new THREE.Vector3(target.x, (target.y || 0) + 1.15, target.z),
      npc.faction === 'grove' ? 0x7ee28d : 0xffaa44
    );
    const hitChance = targetIsPlayer ? (npc.faction === 'boss' ? 0.55 : 0.42) : 0.65;
    if (Math.random() < hitChance) {
      if (targetIsPlayer) {
        const dmg = npc.faction === 'swat' || npc.faction === 'boss' ? 9 : 6.5;
        this.damagePlayer(this.player.vehicle ? dmg * 0.45 : dmg);
      } else {
        this.damageNPC(target, 20, false);
      }
    }
  }

  updatePoliceSpawning(dt) {
    const p = this.player;

    // 1. Verifica Linha de Visão (Line-of-Sight) real de TODA a polícia ativa!
    let nearestPoliceDist = 140;
    let spotted = false;

    for (const v of this.vehicles) {
      if (v.aiPolice && !v.exploded) {
        const d = Math.hypot(v.x - p.x, v.z - p.z);
        if (d < nearestPoliceDist) nearestPoliceDist = d;
        const detectRange = p.isUnderwater ? 16 : 82;
        if (p.wantedLevel > 0 && d < detectRange && Math.abs(v.y - p.y) < 14 && !this.world.isLineBlocked(v.x, v.z, p.x, p.z, p.y)) {
          spotted = true;
        }
      }
    }
    for (const n of this.npcs) {
      if (!n.dead && (n.faction === 'police' || n.faction === 'swat')) {
        const d = Math.hypot(n.x - p.x, n.z - p.z);
        if (d < nearestPoliceDist) nearestPoliceDist = d;
        const detectRange = p.isUnderwater ? 16 : 62;
        if (p.wantedLevel > 0 && d < detectRange && Math.abs(n.y - p.y) < 12 && !this.world.isLineBlocked(n.x, n.z, p.x, p.z, p.y)) {
          spotted = true;
        }
      }
    }

    // Sirene suave, baixa e ainda mais discreta quando estás a despistar a polícia
    const sirenActive = p.wantedLevel > 0 && nearestPoliceDist < 110;
    this.sound.updateSiren(sirenActive, dt, nearestPoliceDist);

    if (p.wantedLevel <= 0) {
      p.policeSpotted = false;
      p.evadeProgress = 0;
      return;
    }

    p.policeSpotted = spotted;

    if (spotted) {
      // Avistado! Atualiza última posição conhecida e trava a barra de fuga
      p.lastKnownX = p.x;
      p.lastKnownZ = p.z;
      p.evadeProgress = Math.max(0, p.evadeProgress - dt * 0.45);
    } else {
      // FORA DA LINHA DE VISÃO — A DESPISTAR A PSP!!
      const evadeSeconds = 6 + p.wantedLevel * 2.5; // 8.5s (1★) até 21s (6★)
      const farBonus = nearestPoliceDist > 105 ? 1.85 : 1.0;
      p.evadeProgress = Math.min(1, p.evadeProgress + (dt / evadeSeconds) * farBonus);

      if (p.evadeProgress >= 1) {
        this.clearWanted();
        p.money += 150;
        p.respect = Math.min(100, p.respect + 3);
        this.sound.playPickupSound();
        this.ui.showNotification('PSP DESPISTADA!\nFugiste da polícia com sucesso! (+$150 • RESPEITO +)');
        return;
      }
    }

    // Só gera reforços policiais se estiveres AVISTADO (nunca faz spawn injusto em cima de ti quando estás escondido!)
    if (!spotted) return;

    this.policeSpawnTimer -= dt;
    if (this.policeSpawnTimer > 0) return;
    this.policeSpawnTimer = 3.8;

    const activeCops = this.npcs.filter((n) => !n.dead && (n.faction === 'police' || n.faction === 'swat')).length;
    const desired = Math.min(8, p.wantedLevel * 2);

    if (activeCops < desired) {
      // Spawn de polícias a pé APENAS em passeios validados (nunca no meio da estrada!)
      const spot = this.world.getRandomPedestrianSpawnNear(p.x, p.z, p.y, 34, 68);
      if (spot) {
        const unitType = p.wantedLevel >= 4 ? 'swat' : 'police';
        this.spawnNPC(unitType, spot.x, spot.z, { y: spot.y, navNode: spot.nodeA });
      }
    }

    const activePoliceCars = this.vehicles.filter((v) => v.aiPolice && !v.exploded).length;
    if (p.wantedLevel >= 2 && activePoliceCars < Math.min(3, p.wantedLevel - 1)) {
      const ang = Math.random() * Math.PI * 2;
      const res = this.world.resolveCircleCollision(p.x + Math.cos(ang) * 56, p.z + Math.sin(ang) * 56, 2.0, p.y, { keepOnLand: true });
      this.spawnVehicle('police', res.x, res.z, 0, { aiPolice: true });
    }
  }

  // Mantém a cidade sempre povoada e viva em torno do CJ, onde quer que vá!
  updateAmbientLivingCity(dt) {
    this.ambientTimer -= dt;
    if (this.ambientTimer > 0) return;
    this.ambientTimer = 2.5;

    const p = this.player;
    // Recicla trânsito demasiado distante (>300m) para perto do jogador
    let trafficCount = 0;
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (!v.aiTraffic) continue;
      if (Math.hypot(v.x - p.x, v.z - p.z) > 310) {
        this.scene.remove(v.mesh);
        this.vehicles.splice(i, 1);
      } else {
        trafficCount++;
      }
    }
    while (trafficCount < 20) {
      const created = this.spawnTrafficCar(p.x, p.z);
      trafficCount++;
      if (!created) break;
    }

    // Sino subtil do Elétrico 28 quando passa perto do CJ
    for (const tr of this.world.trams) {
      if (Math.hypot(tr.x - p.x, tr.z - p.z) < 22) {
        this.sound.playTramBell();
        break;
      }
    }

    // Mantém civis pelos passeios próximos ao jogador
    let civCount = 0;
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      if (n.faction !== 'civilian' || n.missionTag) continue;
      if (Math.hypot(n.x - p.x, n.z - p.z) > 220) {
        this.scene.remove(n.mesh);
        this.npcs.splice(i, 1);
      } else {
        civCount++;
      }
    }
    if (civCount < 18) {
      // Spawn ambiente de civis exclusivamente sobre arestas de passeio do Grafo Pedonal!
      const spot = this.world.getRandomPedestrianSpawnNear(p.x, p.z, p.y, 35, 115);
      if (spot) {
        this.spawnNPC('civilian', spot.x, spot.z, {
          y: spot.y,
          navNode: spot.nodeA,
          navTarget: { node: spot.nodeB, type: 'sidewalk', crossAxis: null }
        });
      }
    }
  }

  updatePickups(dt) {
    const p = this.player;
    const t = performance.now() * 0.003;

    for (const pk of this.pickups) {
      if (pk.collected) continue;
      pk.mesh.rotation.y += dt * 2.2;
      pk.mesh.position.y = pk.y + 0.88 + Math.sin(t + pk.x) * 0.16;

      if (Math.hypot(p.x - pk.x, p.z - pk.z) < 2.2 && Math.abs(p.y - pk.y) < 2.5) {
        pk.collected = true;
        this.scene.remove(pk.mesh);
        this.sound.playPickupSound();

        if (pk.kind === 'health') {
          p.health = Math.min(p.maxHealth, p.health + 50);
          this.ui.showNotification('Vida recuperada (+50 HP)');
        } else if (pk.kind === 'armor') {
          p.armor = p.maxArmor;
          this.ui.showNotification('Colete à prova de bala (100%)');
        } else if (pk.kind === 'money') {
          p.money += pk.value;
        } else if (pk.kind === 'ammo') {
          p.weapons[2].ammo = Math.min(p.weapons[2].maxAmmo, p.weapons[2].ammo + 35);
          p.weapons[3].ammo = Math.min(p.weapons[3].maxAmmo, p.weapons[3].ammo + 75);
        } else if (pk.kind === 'ak47') {
          p.weapons[4].ammo = Math.min(p.weapons[4].maxAmmo, p.weapons[4].ammo + pk.value);
          p.currentWeapon = 4;
          this.ui.showNotification('AK-47 apanhada! (+120 munições)');
        } else if (pk.kind === 'rpg') {
          p.weapons[5].ammo = Math.min(p.weapons[5].maxAmmo, p.weapons[5].ammo + pk.value);
          p.currentWeapon = 5;
          this.ui.showNotification('Bazuca RPG apanhada! (+6 foguetes)');
        }
      }
    }
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;
      pr.mesh.position.set(pr.x, pr.y, pr.z);

      const gInfo = this.world.getGroundHeight(pr.x, pr.z, pr.y);
      let hit = pr.y <= gInfo.y + 0.1 || pr.life <= 0;
      const col = this.world.resolveCircleCollision(pr.x, pr.z, 0.35, pr.y);
      if (col.collided) hit = true;

      for (const v of this.vehicles) {
        if (!v.exploded && Math.hypot(v.x - pr.x, v.z - pr.z) < 2.4 && Math.abs(pr.y - v.y) < 2.6) {
          this.explodeVehicle(v, pr.fromPlayer);
          hit = true;
        }
      }

      if (hit) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
        this.triggerExplosion(pr.x, Math.max(gInfo.y + 0.5, pr.y), pr.z, 15, 200, pr.fromPlayer);
      }
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.vx !== undefined) {
        if (pt.gravity) pt.vy -= pt.gravity * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
      }
      if (pt.grow && pt.maxLife) {
        const ratio = 1 - pt.life / pt.maxLife;
        pt.mesh.scale.setScalar(1 + ratio * pt.grow);
        if (pt.mesh.material.opacity !== undefined) {
          pt.mesh.material.opacity = Math.max(0, 1 - ratio);
        }
      }
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        if (pt.mesh.geometry) pt.mesh.geometry.dispose();
        if (pt.mesh.material) pt.mesh.material.dispose();
        this.particles.splice(i, 1);
      }
    }
  }
}
