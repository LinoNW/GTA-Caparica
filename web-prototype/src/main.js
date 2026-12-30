import * as THREE from '../libs/three.module.js';
import { SoundManager, RADIO_STATIONS } from './audio.js';
import { World } from './world.js';
import { EntityManager } from './entities.js';
import { MissionManager } from './missions.js';
import { CheatManager } from './cheats.js';

class Game {
  constructor() {
    this.container = document.getElementById('canvas-container');
    this.labelsLayer = document.getElementById('world-labels');
    this.minimapCanvas = document.getElementById('minimap');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.fullmapCanvas = document.getElementById('fullmap-canvas');
    this.fullmapCtx = this.fullmapCanvas.getContext('2d');

    this.dom = {
      startScreen: document.getElementById('start-screen'),
      startBtn: document.getElementById('start-btn'),
      hud: document.getElementById('hud'),
      clock: document.getElementById('clock'),
      healthBar: document.getElementById('health-bar'),
      oxygenContainer: document.getElementById('oxygen-container'),
      oxygenBar: document.getElementById('oxygen-bar'),
      underwaterOverlay: document.getElementById('underwater-overlay'),
      armorBar: document.getElementById('armor-bar'),
      armorContainer: document.getElementById('armor-container'),
      money: document.getElementById('money-display'),
      respect: document.getElementById('respect-display'),
      weaponIcon: document.getElementById('weapon-icon'),
      weaponName: document.getElementById('weapon-name'),
      weaponAmmo: document.getElementById('weapon-ammo'),
      wantedStars: Array.from(document.querySelectorAll('#wanted-stars .star')),
      evadeBox: document.getElementById('evade-box'),
      evadeStatus: document.getElementById('evade-status'),
      evadeBar: document.getElementById('evade-bar'),
      carRadioBar: document.getElementById('car-radio-bar'),
      carRadioNow: document.getElementById('car-radio-now'),
      hudPrevTrack: document.getElementById('hud-prev-track'),
      hudNextTrack: document.getElementById('hud-next-track'),
      hudShuffleTrack: document.getElementById('hud-shuffle-track'),
      hudLoadFolder: document.getElementById('hud-load-folder'),
      notification: document.getElementById('gta-notification'),
      objectiveWrap: document.getElementById('mission-objective'),
      objectiveAct: document.getElementById('mission-act-label'),
      objectiveDist: document.getElementById('mission-dist'),
      objectiveText: document.getElementById('mission-objective-text'),
      squadBadge: document.getElementById('squad-badge'),
      godmodeBadge: document.getElementById('godmode-badge'),
      radioDisplay: document.getElementById('radio-display'),
      radioName: document.getElementById('radio-station-name'),
      radioGenre: document.getElementById('radio-station-genre'),
      bossBarWrap: document.getElementById('boss-bar-wrap'),
      bossName: document.getElementById('boss-name'),
      bossBar: document.getElementById('boss-bar'),
      stuntBanner: document.getElementById('stunt-banner'),
      stuntDetails: document.getElementById('stunt-details'),
      speedoBox: document.getElementById('speedo-box'),
      speedVal: document.getElementById('speed-val'),
      driftTag: document.getElementById('drift-tag'),
      vehicleName: document.getElementById('vehicle-name'),
      zoneName: document.getElementById('zone-name'),
      interactionPrompt: document.getElementById('interaction-prompt'),
      subtitleBox: document.getElementById('subtitle-box'),
      chapterCard: document.getElementById('chapter-card'),
      chapterAct: document.getElementById('chapter-act'),
      chapterTitle: document.getElementById('chapter-title'),
      statusOverlay: document.getElementById('status-overlay'),
      statusTitle: document.getElementById('status-title'),
      statusSubtitle: document.getElementById('status-subtitle'),
      helpModal: document.getElementById('help-modal'),
      shopModal: document.getElementById('shop-modal'),
      shopMoney: document.getElementById('shop-money'),
      fullmapModal: document.getElementById('fullmap-modal'),
      minimapRing: document.getElementById('minimap-ring'),
      helpBtn: document.getElementById('help-btn'),
      mapBtn: document.getElementById('map-btn'),
      closeHelpBtn: document.getElementById('close-help-btn'),
      closeShopBtn: document.getElementById('close-shop-btn'),
      closeMapBtn: document.getElementById('close-map-btn'),
      resumeBtn: document.getElementById('resume-btn'),
      quickMissionBtn: document.getElementById('quick-mission-btn'),
      folderInput: document.getElementById('folder-input'),
      mp3Input: document.getElementById('mp3-input'),
      pickFolderBtn: document.getElementById('pick-folder-btn'),
      pickFilesBtn: document.getElementById('pick-files-btn'),
      mp3Status: document.getElementById('mp3-status'),
      gpsDivinaBtn: document.getElementById('gps-divina-btn'),
      gpsPonteBtn: document.getElementById('gps-ponte-btn'),
      gpsClearBtn: document.getElementById('gps-clear-btn')
    };

    this.customWaypoint = null;

    this.started = false;
    this.paused = false;
    this.cameraYaw = 0;
    this.cameraPitch = 0.14;
    this.cameraDistMode = 0; // 0: normal, 1: afastada, 2: perto
    this.isMouseDragging = false;
    this.mouseLookTimer = 0;
    this.lastMouseX = null;
    this.lastMouseY = null;

    this.input = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      sprint: false,
      jump: false,
      crouch: false,
      fire: false,
      camLeft: false,
      camRight: false,
      hydraulics: false,
      horn: false
    };

    this.notifyTimeout = null;
    this.radioTimeout = null;
    this.statusTimeout = null;
    this.chapterTimeout = null;
    this.stuntTimeout = null;

    this.projVec = new THREE.Vector3();

    this.initThree();
    this.initSystems();
    this.bindEvents();

    this.lastTime = performance.now();
    this.animate();
  }

  initThree() {
    World.installExponentialHeightFogShader();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.35, 1200);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.85));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.container.appendChild(this.renderer.domElement);
  }

  initSystems() {
    this.sound = new SoundManager();
    this.world = new World(this.scene, this.renderer);

    const uiCallbacks = {
      showNotification: (msg) => this.showNotification(msg),
      setObjective: (act, txt, dist) => this.setObjective(act, txt, dist),
      showSubtitle: (txt) => this.showSubtitle(txt),
      hideSubtitle: () => this.hideSubtitle(),
      showRadioBanner: () => this.showRadioBanner(),
      showChapterCard: (act, title) => this.showChapterCard(act, title),
      showStuntBanner: (name, dist, bonus) => this.showStuntBanner(name, dist, bonus),
      updateBossBar: (name, hp, maxHp) => this.updateBossBar(name, hp, maxHp),
      hideBossBar: () => this.hideBossBar(),
      showStatusOverlay: (type, title, sub) => this.showStatusOverlay(type, title, sub),
      hideStatusOverlay: () => this.hideStatusOverlay()
    };

    this.entities = new EntityManager(this.scene, this.world, this.sound, uiCallbacks);
    this.missions = new MissionManager(this.entities, this.world, this.sound, uiCallbacks);
    this.cheats = new CheatManager(this.entities, this.world, this.sound, (msg) => this.showNotification(msg));
  }

  bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    this.dom.startBtn.addEventListener('click', () => this.startGame());
    this.dom.helpBtn.addEventListener('click', () => this.toggleModal('help', true));
    this.dom.mapBtn.addEventListener('click', () => this.toggleModal('map', true));
    this.dom.minimapRing.addEventListener('click', () => this.toggleModal('map', true));
    this.dom.closeHelpBtn.addEventListener('click', () => this.closeAllModals());
    this.dom.closeShopBtn.addEventListener('click', () => this.closeAllModals());
    this.dom.closeMapBtn.addEventListener('click', () => this.closeAllModals());
    this.dom.resumeBtn.addEventListener('click', () => this.closeAllModals());
    this.dom.quickMissionBtn.addEventListener('click', () => {
      this.closeAllModals();
      this.missions.startNextMission();
    });

    document.querySelectorAll('.cheat-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.cheats.activateCheat(btn.getAttribute('data-cheat')));
    });

    const handleLoadedTracks = (fileList, label) => {
      const count = this.sound.loadCustomFiles(fileList);
      if (count > 0) {
        this.dom.mp3Status.textContent = `✓ ${count} música(s) carregada(s) (${label})! Usa [N]/[P] para mudar de faixa e [K] para Shuffle.`;
        this.showNotification(`PASTA DE MÚSICAS CARREGADA!\n${count} faixas prontas na rádio! ([N] Próxima • [P] Anterior • [K] Shuffle)`);
        if (this.entities.player.vehicle) {
          this.sound.startRadio(5);
          this.showRadioBanner();
        }
      } else {
        this.showNotification('RÁDIO MP3\nNenhum ficheiro de áudio encontrado nessa seleção.');
      }
    };

    this.dom.folderInput.addEventListener('change', (e) => handleLoadedTracks(e.target.files, 'Pasta'));
    this.dom.mp3Input.addEventListener('change', (e) => handleLoadedTracks(e.target.files, 'Ficheiros'));

    this.dom.pickFolderBtn.addEventListener('click', () => this.openMusicFolderPicker());
    this.dom.pickFilesBtn.addEventListener('click', () => {
      if (document.pointerLockElement) document.exitPointerLock();
      this.dom.mp3Input.click();
    });
    this.dom.hudLoadFolder.addEventListener('click', () => this.openMusicFolderPicker());
    this.dom.hudNextTrack.addEventListener('click', () => this.triggerNextTrack());
    this.dom.hudPrevTrack.addEventListener('click', () => this.triggerPrevTrack());
    this.dom.hudShuffleTrack.addEventListener('click', () => this.triggerToggleShuffle());

    this.sound.onTrackChange = () => {
      if (this.entities.player.vehicle) this.showRadioBanner();
    };

    // Botões de GPS no Mapa Completo [Tab]
    this.dom.gpsDivinaBtn.addEventListener('click', () => {
      this.customWaypoint = { x: this.world.divinaGulaPos.x, z: this.world.divinaGulaPos.z, color: '#38d353', label: 'DG' };
      this.closeAllModals();
      this.showNotification('GPS DEFINIDO: DIVINA GULA (Monte da Caparica)\nSegue pela Ponte 25 de Abril em Alcântara → Portagens → IC20 → FCT NOVA!');
    });
    this.dom.gpsPonteBtn.addEventListener('click', () => {
      this.customWaypoint = { x: this.world.bridgeEntryPos.x, z: this.world.bridgeEntryPos.z, color: '#38bdf8', label: 'P25' };
      this.closeAllModals();
      this.showNotification('GPS DEFINIDO: ENTRADA PONTE 25 DE ABRIL (Alcântara)');
    });
    this.dom.gpsClearBtn.addEventListener('click', () => {
      this.customWaypoint = null;
      this.drawFullMap();
      this.showNotification('GPS personalizado removido.');
    });

    document.querySelectorAll('.shop-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.entities.buyAmmuItem(btn.getAttribute('data-item'));
        this.dom.shopMoney.textContent = `$${Math.floor(this.entities.player.money)}`;
      });
    });

    this.renderer.domElement.addEventListener('mousedown', (e) => {
      if (!this.started || this.paused) return;
      this.sound.init();
      this.requestGamePointerLock();
      if (e.button === 0) {
        this.input.fire = true;
        this.isMouseDragging = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.input.fire = false;
        this.isMouseDragging = false;
      }
    });

    const resetMouseRef = () => {
      this.lastMouseX = null;
      this.lastMouseY = null;
    };
    document.addEventListener('pointerlockchange', resetMouseRef);
    window.addEventListener('blur', resetMouseRef);
    document.addEventListener('mouseleave', resetMouseRef);

    // Câmara livre: roda sempre ao mexer o rato, sem precisar de clicar
    window.addEventListener('mousemove', (e) => {
      if (!this.started || this.paused) {
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        return;
      }
      const locked = document.pointerLockElement === this.renderer.domElement;
      let dx = 0;
      let dy = 0;
      if (locked) {
        dx = e.movementX || 0;
        dy = e.movementY || 0;
      } else {
        if (this.lastMouseX !== null && this.lastMouseY !== null) {
          dx = e.clientX - this.lastMouseX;
          dy = e.clientY - this.lastMouseY;
        } else if (e.movementX || e.movementY) {
          dx = e.movementX || 0;
          dy = e.movementY || 0;
        }
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
      if (dx === 0 && dy === 0) return;
      if (Math.abs(dx) > 180 || Math.abs(dy) > 180) return;
      this.cameraYaw -= dx * 0.0028;
      this.cameraPitch = Math.max(-0.45, Math.min(0.68, this.cameraPitch + dy * 0.0022));
      this.mouseLookTimer = 1.6;
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.started || this.paused) return;
        this.entities.cycleWeapon(e.deltaY > 0 ? 1 : -1);
      },
      { passive: true }
    );

    window.addEventListener('keydown', (e) => this.handleKey(e, true));
    window.addEventListener('keyup', (e) => this.handleKey(e, false));
  }

  handleKey(e, isDown) {
    if (!this.started) {
      if (isDown && e.code === 'Enter') this.startGame();
      return;
    }

    const code = e.code;
    if (isDown && code === 'Tab') {
      e.preventDefault();
      this.toggleModal('map');
      return;
    }
    if (isDown && code === 'KeyH') {
      this.toggleModal('help');
      return;
    }
    if (isDown && code === 'Escape' && this.paused) {
      this.closeAllModals();
      return;
    }
    if (this.paused) return;

    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = isDown;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = isDown;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = isDown;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = isDown;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = isDown;
        break;
      case 'Space':
        this.input.jump = isDown;
        break;
      case 'KeyC':
        this.input.crouch = isDown;
        break;
      case 'KeyQ':
        this.input.camLeft = isDown;
        break;
      case 'KeyE':
        this.input.camRight = isDown;
        if (isDown && this.entities.player.vehicle) this.input.horn = true;
        break;
      case 'ControlLeft':
      case 'ControlRight':
        this.input.fire = isDown;
        break;
      case 'KeyX':
        this.input.hydraulics = isDown;
        break;
      default:
        break;
    }

    if (!isDown) return;

    if (code === 'KeyF' || code === 'Enter') {
      this.entities.tryEnterOrExitVehicle();
    } else if (code === 'KeyR' && this.entities.player.vehicle && !this.entities.player.vehicle.spec.isBike) {
      this.sound.nextRadioStation();
      this.showRadioBanner();
    } else if (code === 'KeyL' && this.entities.player.vehicle) {
      this.openMusicFolderPicker();
    } else if (code === 'KeyN' && this.entities.player.vehicle) {
      this.triggerNextTrack();
    } else if (code === 'KeyP' && this.entities.player.vehicle) {
      this.triggerPrevTrack();
    } else if (code === 'KeyK' && this.entities.player.vehicle) {
      this.triggerToggleShuffle();
    } else if (code === 'KeyG') {
      this.entities.recruitNearbyGrove();
    } else if (code === 'KeyV') {
      this.cameraDistMode = (this.cameraDistMode + 1) % 3;
    } else if (code === 'KeyB') {
      const p = this.entities.player;
      const am = this.world.ammuNationPos;
      if (!p.vehicle && Math.hypot(p.x - am.x, p.z - am.z) < 6) {
        this.toggleModal('shop', true);
      }
    } else if (code === 'KeyM') {
      if (!this.missions.activeMission) {
        this.missions.startNextMission();
      } else {
        this.showNotification(`HISTÓRIA: ${this.missions.activeMission.act} — ${this.missions.activeMission.title}`);
      }
    } else if (code >= 'Digit1' && code <= 'Digit6') {
      this.entities.selectWeapon(Number(code.replace('Digit', '')) - 1);
    }
  }

  requestGamePointerLock() {
    if (!this.started || this.paused) return;
    const el = this.renderer && this.renderer.domElement;
    if (el && document.pointerLockElement !== el && el.requestPointerLock) {
      try {
        const lockRes = el.requestPointerLock();
        if (lockRes && typeof lockRes.catch === 'function') lockRes.catch(() => {});
      } catch (_) {}
    }
  }

  startGame() {
    this.sound.init();
    this.started = true;
    this.lastMouseX = null;
    this.lastMouseY = null;
    this.requestGamePointerLock();
    this.dom.startScreen.classList.add('hidden');
    this.dom.hud.classList.remove('hidden');
    this.showNotification(
      'BAIXA & ALFAMA • LISBOA\nEntra no marcador vermelho à porta (ou prime [M]) para iniciar o Ato I!\nEntra num carro [F] e carrega [R] para testar as 5 estações de rádio musicais.'
    );
  }

  closeAllModals(reLock = true) {
    this.paused = false;
    this.dom.helpModal.classList.add('hidden');
    this.dom.shopModal.classList.add('hidden');
    this.dom.fullmapModal.classList.add('hidden');
    if (this.started && reLock) {
      this.lastMouseX = null;
      this.lastMouseY = null;
      this.requestGamePointerLock();
    }
  }

  toggleModal(which, forceOpen) {
    const mapEl = { help: this.dom.helpModal, shop: this.dom.shopModal, map: this.dom.fullmapModal }[which];
    if (!mapEl) return;
    const shouldOpen = forceOpen !== undefined ? forceOpen : mapEl.classList.contains('hidden');
    this.closeAllModals(!shouldOpen);
    if (shouldOpen) {
      this.paused = true;
      mapEl.classList.remove('hidden');
      if (document.pointerLockElement) document.exitPointerLock();
      if (which === 'shop') {
        this.dom.shopMoney.textContent = `$${Math.floor(this.entities.player.money)}`;
      } else if (which === 'map') {
        this.drawFullMap();
      }
    }
  }

  showNotification(text) {
    this.dom.notification.textContent = text;
    this.dom.notification.style.whiteSpace = 'pre-line';
    this.dom.notification.classList.remove('hidden');
    clearTimeout(this.notifyTimeout);
    this.notifyTimeout = setTimeout(() => this.dom.notification.classList.add('hidden'), 5400);
  }

  setObjective(act, text, dist) {
    this.dom.objectiveAct.textContent = act || 'OBJETIVO';
    this.dom.objectiveDist.textContent = dist !== undefined ? `${Math.round(dist)}m` : '';
    this.dom.objectiveText.textContent = text;
    this.dom.objectiveText.style.whiteSpace = 'pre-line';
    this.dom.objectiveWrap.classList.remove('hidden');
  }

  showSubtitle(text) {
    this.dom.subtitleBox.textContent = text;
    this.dom.subtitleBox.classList.remove('hidden');
  }

  hideSubtitle() {
    this.dom.subtitleBox.classList.add('hidden');
  }

  openMusicFolderPicker() {
    if (document.pointerLockElement) document.exitPointerLock();
    this.dom.folderInput.value = '';
    this.dom.folderInput.click();
  }

  triggerNextTrack() {
    const info = this.sound.nextCustomTrack();
    if (info) this.showRadioBanner();
    else this.showNotification('RÁDIO MP3\nPrime [L] no carro para carregar uma pasta de músicas primeiro!');
  }

  triggerPrevTrack() {
    const info = this.sound.prevCustomTrack();
    if (info) this.showRadioBanner();
    else this.showNotification('RÁDIO MP3\nPrime [L] no carro para carregar uma pasta de músicas primeiro!');
  }

  triggerToggleShuffle() {
    const on = this.sound.toggleShuffle();
    this.dom.hudShuffleTrack.classList.toggle('active', on);
    this.showNotification(`RÁDIO MP3\nModo Aleatório (Shuffle): ${on ? 'ATIVADO' : 'DESATIVADO'}`);
  }

  showRadioBanner() {
    const station = this.sound.getCurrentStationInfo();
    this.dom.radioName.textContent = station.name;
    this.dom.radioGenre.textContent = station.genre;
    this.dom.radioDisplay.classList.remove('hidden');
    clearTimeout(this.radioTimeout);
    this.radioTimeout = setTimeout(() => this.dom.radioDisplay.classList.add('hidden'), 3400);
  }

  showChapterCard(act, title) {
    this.dom.chapterAct.textContent = act;
    this.dom.chapterTitle.textContent = title;
    this.dom.chapterCard.classList.remove('hidden');
    clearTimeout(this.chapterTimeout);
    this.chapterTimeout = setTimeout(() => this.dom.chapterCard.classList.add('hidden'), 3000);
  }

  showStuntBanner(name, dist, bonus) {
    this.dom.stuntDetails.textContent = `${name} • Distância: ${dist}m • Bónus +$${bonus}`;
    this.dom.stuntBanner.classList.remove('hidden');
    clearTimeout(this.stuntTimeout);
    this.stuntTimeout = setTimeout(() => this.dom.stuntBanner.classList.add('hidden'), 3600);
  }

  updateBossBar(name, hp, maxHp) {
    this.dom.bossName.textContent = name;
    this.dom.bossBar.style.width = `${Math.max(0, (hp / maxHp) * 100)}%`;
    this.dom.bossBarWrap.classList.remove('hidden');
  }

  hideBossBar() {
    this.dom.bossBarWrap.classList.add('hidden');
  }

  showStatusOverlay(type, title, subtitle) {
    this.dom.statusOverlay.className = type;
    this.dom.statusTitle.textContent = title;
    this.dom.statusSubtitle.textContent = subtitle;
    this.dom.statusOverlay.classList.remove('hidden');
    if (type === 'passed') {
      clearTimeout(this.statusTimeout);
      this.statusTimeout = setTimeout(() => this.hideStatusOverlay(), 4200);
    }
  }

  hideStatusOverlay() {
    this.dom.statusOverlay.classList.add('hidden');
  }

  updateCamera(dt) {
    const p = this.entities.player;
    if (this.mouseLookTimer > 0) this.mouseLookTimer -= dt;

    if (!p.vehicle) {
      if (this.input.camLeft) this.cameraYaw += 2.2 * dt;
      if (this.input.camRight) this.cameraYaw -= 2.2 * dt;
    } else {
      if (Math.abs(p.vehicle.speed) > 4 && !this.isMouseDragging && this.mouseLookTimer <= 0) {
        let diff = p.vehicle.yaw - this.cameraYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.cameraYaw += diff * Math.min(1, dt * 2.8);
      }
    }

    const baseDist = p.vehicle ? 9.6 : 5.4;
    const distMult = this.cameraDistMode === 1 ? 1.38 : this.cameraDistMode === 2 ? 0.72 : 1.0;
    const dist = baseDist * distMult;
    const heightOffset = p.vehicle ? 3.2 : p.isSwimming ? (p.isUnderwater ? 0.35 : 0.85) : 2.15;

    const targetX = p.x;
    const targetY = p.y + heightOffset;
    const targetZ = p.z;

    const rawCamX = targetX + Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * dist;
    let rawCamY = targetY + Math.sin(this.cameraPitch) * dist + 0.6;
    if (p.isSwimming && !p.isUnderwater) {
      rawCamY = Math.max(p.y + 0.45, rawCamY);
    } else if (p.isUnderwater) {
      const gCam = this.world.getGroundHeight(rawCamX, targetZ + Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * dist, p.y);
      rawCamY = Math.max(gCam.y + 0.45, rawCamY);
    } else {
      rawCamY = Math.max(p.y + 0.9, rawCamY);
    }
    const rawCamZ = targetZ + Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * dist;

    // Evita atravessar edifícios
    const safe = this.world.clipCameraPosition(targetX, targetY, targetZ, rawCamX, rawCamY, rawCamZ);
    this.camera.position.lerp(new THREE.Vector3(safe.x, safe.y, safe.z), Math.min(1, dt * 13));
    this.camera.lookAt(targetX, targetY - 0.35, targetZ);

    // Overlay subaquático quando submerso ou câmara debaixo da superfície
    const camWaterY = this.world.getWaterLevel(this.camera.position.x, this.camera.position.z);
    const showUnderwater = p.isUnderwater || (camWaterY !== null && this.camera.position.y < camWaterY - 0.05);
    this.dom.underwaterOverlay.classList.toggle('hidden', !showUnderwater);

    // FOV dinâmico em alta velocidade!
    const speedMag = p.vehicle ? Math.abs(p.vehicle.speed) : Math.hypot(p.vx, p.vz);
    const targetFov = 62 + Math.min(18, speedMag * 0.34);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }
  }

  updateWorldLabels() {
    // Projeta balões de fala, barras de HP e tags de esquadrão 3D -> 2D
    const html = [];
    const w = window.innerWidth;
    const h = window.innerHeight;
    const p = this.entities.player;

    for (const npc of this.entities.npcs) {
      if (npc.dead || npc.inPlayerCar) continue;
      const dist = Math.hypot(npc.x - p.x, npc.z - p.z);
      if (dist > 45) continue;

      const showSpeech = npc.speechTimer > 0 && npc.speech;
      const showHp = npc.health < npc.maxHealth && npc.faction !== 'boss';
      const showSquad = npc.recruited;
      if (!showSpeech && !showHp && !showSquad) continue;

      this.projVec.set(npc.x, npc.y + 2.45, npc.z);
      this.projVec.project(this.camera);
      if (this.projVec.z > 1) continue;

      const sx = (this.projVec.x * 0.5 + 0.5) * w;
      const sy = (-this.projVec.y * 0.5 + 0.5) * h;

      if (showSpeech) {
        html.push(`<div class="npc-bubble ${npc.faction}" style="left:${sx}px;top:${sy - 14}px">${npc.speech}</div>`);
      }
      if (showHp) {
        const pct = Math.max(0, (npc.health / npc.maxHealth) * 100);
        html.push(
          `<div class="npc-hp-wrap" style="left:${sx}px;top:${sy - 4}px"><div class="npc-hp-fill ${npc.faction}" style="width:${pct}%"></div></div>`
        );
      } else if (showSquad) {
        html.push(`<div class="npc-squad-tag" style="left:${sx}px;top:${sy}px">▼ GROVE</div>`);
      }
    }

    this.labelsLayer.innerHTML = html.join('');
  }

  updateHUD() {
    const p = this.entities.player;
    this.dom.clock.textContent = this.world.getFormattedClock();
    this.dom.healthBar.style.width = `${(p.health / p.maxHealth) * 100}%`;
    const showOxygen = p.isSwimming && (p.isUnderwater || p.oxygen < p.maxOxygen - 0.5);
    this.dom.oxygenContainer.classList.toggle('hidden', !showOxygen);
    this.dom.oxygenBar.style.width = `${(p.oxygen / p.maxOxygen) * 100}%`;
    this.dom.oxygenBar.classList.toggle('low', p.oxygen < 25);
    this.dom.armorContainer.style.display = p.armor > 0 ? 'block' : 'none';
    this.dom.armorBar.style.width = `${(p.armor / p.maxArmor) * 100}%`;
    this.dom.money.textContent = `$${String(Math.floor(p.money)).padStart(8, '0')}`;
    this.dom.respect.textContent = `RESPEITO: ${Math.floor(p.respect)}%`;
    this.dom.godmodeBadge.classList.toggle('hidden', !p.godMode);

    const squadCount = this.entities.getRecruitedSquad().length;
    this.dom.squadBadge.classList.toggle('hidden', squadCount === 0);
    if (squadCount > 0) {
      this.dom.squadBadge.textContent = `GROVE SQUAD: ${squadCount}/3`;
    }

    const w = p.weapons[p.currentWeapon];
    this.dom.weaponIcon.textContent = w.icon;
    this.dom.weaponName.textContent = w.name;
    this.dom.weaponAmmo.textContent = w.ammo === Infinity ? '∞' : String(w.ammo);

    this.dom.wantedStars.forEach((starEl, i) => {
      const active = i < p.wantedLevel;
      starEl.classList.toggle('active', active);
      starEl.classList.toggle('flashing', active && p.policeSpotted);
      starEl.classList.toggle('evading', active && !p.policeSpotted);
    });

    // Barra de Fuga da Polícia (Evasão)
    if (p.wantedLevel > 0) {
      this.dom.evadeBox.classList.remove('hidden');
      const escaping = !p.policeSpotted;
      this.dom.evadeBox.classList.toggle('escaping', escaping);
      const pct = Math.round(p.evadeProgress * 100);
      this.dom.evadeBar.style.width = `${pct}%`;
      this.dom.evadeStatus.textContent = escaping
        ? `A DESPISTAR A PSP... ${pct}%`
        : 'PSP NA TUA COLA — FOGE DA LINHA DE VISÃO!';
    } else {
      this.dom.evadeBox.classList.add('hidden');
    }

    // Barra Compacta da Rádio & Pasta de Músicas quando estás dentro de um carro
    const inCar = !!(p.vehicle && !p.vehicle.spec.isBike);
    this.dom.carRadioBar.classList.toggle('hidden', !inCar);
    if (inCar) {
      const st = this.sound.getCurrentStationInfo();
      this.dom.carRadioNow.textContent = `${st.name} • ${st.genre}`;
    }

    // GPS Personalizado (ex.: Divina Gula) sobrepõe o feixe de luz se definido
    const activeTarget = this.customWaypoint || this.missions.missionTarget;
    if (this.customWaypoint && Math.hypot(p.x - this.customWaypoint.x, p.z - this.customWaypoint.z) < 16) {
      this.showNotification(`CHEGADO AO DESTINO!\n${this.world.getZoneName(p.x, p.z)}`);
      this.customWaypoint = null;
    }
    this.world.setWaypointBeacon(activeTarget);

    if (p.isSwimming && p.z > 224 && p.z < 576 && p.x >= -240 && p.x <= -208) {
      this.dom.zoneName.textContent = 'Rio Tejo — Sob a Ponte 25 de Abril';
    } else {
      this.dom.zoneName.textContent = this.world.getZoneName(p.x, p.z);
    }
    if (p.vehicle) {
      this.dom.vehicleName.textContent = p.vehicle.name;
      this.dom.vehicleName.classList.remove('hidden');
      this.dom.speedoBox.classList.remove('hidden');
      const kmh = Math.round(Math.hypot(p.vehicle.vx, p.vehicle.vz) * 3.6);
      this.dom.speedVal.textContent = String(kmh);
      this.dom.driftTag.classList.toggle('hidden', !p.vehicle.isDrifting);
    } else {
      this.dom.vehicleName.classList.add('hidden');
      this.dom.speedoBox.classList.add('hidden');
    }

    // Dicas contextuais
    let prompt = '';
    if (p.isSwimming && !p.isUnderwater && p.canClimbLedge) {
      prompt = 'Prime [Espaço] para subir para o cais  •  [Shift] Crawl Rápido  •  [C] Mergulhar';
    } else if (p.isSwimming && !p.isUnderwater) {
      prompt = '[WASD] Nadar  •  [Shift] Crawl Rápido  •  [C] Mergulhar';
    } else if (p.isSwimming && p.isUnderwater) {
      prompt = '[Espaço] Subir à Superfície  •  [C] Mergulhar Fundo';
    } else if (!p.vehicle) {
      const am = this.world.ammuNationPos;
      if (Math.hypot(p.x - am.x, p.z - am.z) < 5) {
        prompt = 'Prime [B] para abrir a loja AMMU-NATION (Armas & Colete)';
      } else {
        const nearCar = this.entities.vehicles.find(
          (v) => !v.exploded && Math.hypot(v.x - p.x, v.z - p.z) < 4.8
        );
        if (nearCar) {
          prompt = `Prime [F] para ${nearCar.aiTraffic ? 'roubar' : 'entrar em'}: ${nearCar.name}`;
        } else {
          const nearGrove = this.entities.npcs.find(
            (n) => !n.dead && n.faction === 'grove' && !n.recruited && Math.hypot(n.x - p.x, n.z - p.z) < 7
          );
          if (nearGrove) {
            prompt = 'Prime [G] para recrutar este membro da Grove Street';
          }
        }
      }
    } else if (p.vehicle.spec.isLowrider) {
      prompt = '[X] Hidráulica  •  [Espaço] Drift  •  [R] Rádio  •  [F] Sair';
    } else if (p.wantedLevel > 0) {
      prompt = 'Vai a uma Oficina Pay \'n\' Spray [P] em Alcântara ou Marquês para despistar a PSP!';
    } else if (p.x >= -248 && p.x <= -205 && p.z >= 165 && p.z <= 217 && p.y < 3.5) {
      prompt = 'Subida para a Ponte 25 de Abril: segue a Norte até à entrada do viaduto em Alcântara (z=124)!';
    }

    if (prompt) {
      this.dom.interactionPrompt.textContent = prompt;
      this.dom.interactionPrompt.classList.remove('hidden');
    } else {
      this.dom.interactionPrompt.classList.add('hidden');
    }
  }

  drawMinimap() {
    const ctx = this.minimapCtx;
    const size = this.minimapCanvas.width;
    const half = size / 2;
    const scale = 0.42;
    const p = this.entities.player;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#585652';
    ctx.fillRect(0, 0, size, size);

    // Rio Tejo (entre Lisboa z=222 e Margem Sul z=582)
    const tejoTopY = half + (222 - p.z) * scale;
    const tejoBotY = half + (582 - p.z) * scale;
    if (tejoTopY < size && tejoBotY > 0) {
      ctx.fillStyle = '#155987';
      ctx.fillRect(0, Math.max(0, tejoTopY), size, Math.min(size, tejoBotY) - Math.max(0, tejoTopY));
    }

    // Praia da Costa da Caparica e Oceano Atlântico
    if (tejoBotY < size) {
      const seaX = half + (-506 - p.x) * scale;
      const sandEndX = Math.min(size, half + (-460 - p.x) * scale);
      if (seaX > 0) {
        ctx.fillStyle = '#125a88';
        ctx.fillRect(0, Math.max(0, tejoBotY), seaX, size - Math.max(0, tejoBotY));
      }
      if (sandEndX > Math.max(0, seaX)) {
        const startX = Math.max(0, seaX);
        ctx.fillStyle = '#d8c088';
        ctx.fillRect(startX, Math.max(0, tejoBotY), sandEndX - startX, size - Math.max(0, tejoBotY));
      }
    }

    // Indicadores das rampas de acesso ao Rio Tejo no minimapa
    ctx.fillStyle = '#cfc9bc';
    for (const r of this.world.waterAccessRamps || []) {
      const rx1 = half + (r.minX - p.x) * scale;
      const ry1 = half + (r.zStart - p.z) * scale;
      const rw = (r.maxX - r.minX) * scale;
      const rh = (r.zEnd - r.zStart) * scale;
      ctx.fillRect(rx1, ry1, rw, rh);
    }

    // Parques e Praças Verdes Poligonais!
    ctx.fillStyle = '#31632a';
    for (const pk of this.world.parks || []) {
      if (!pk.poly || pk.poly.length < 3) continue;
      ctx.beginPath();
      pk.poly.forEach((pt, idx) => {
        const sx = half + (pt.x - p.x) * scale;
        const sy = half + (pt.z - p.z) * scale;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fill();
    }

    // Hierarquia de Estradas (Becos, Ruas de 2 Faixas, Avenidas Diagonais/Curvas de 4 Faixas + Separador!)
    ctx.lineCap = 'round';
    for (const r of this.world.roads) {
      const rx = half + (r.x - p.x) * scale;
      const ry = half + (r.z - p.z) * scale;
      if (r.isCircle) {
        ctx.fillStyle = '#272a32';
        ctx.beginPath();
        ctx.arc(rx, ry, (r.w / 2) * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#31632a';
        ctx.beginPath();
        ctx.arc(rx, ry, 14.5 * scale, 0, Math.PI * 2);
        ctx.fill();
      } else if (r.isSegment) {
        const x1 = half + (r.x1 - p.x) * scale;
        const y1 = half + (r.z1 - p.z) * scale;
        const x2 = half + (r.x2 - p.x) * scale;
        const y2 = half + (r.z2 - p.z) * scale;
        ctx.strokeStyle = r.tier === 'alley' ? '#1f2026' : r.tier === 'avenue' ? '#242730' : '#2d3038';
        ctx.lineWidth = Math.max(1.4, r.width * scale);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#2c2e36';
        ctx.fillRect(rx - (r.w / 2) * scale, ry - (r.d / 2) * scale, r.w * scale, r.d * scale);
      }
    }

    // Separadores centrais das Avenidas de 4 Faixas no radar!
    ctx.strokeStyle = '#4e7d44';
    ctx.lineWidth = 1.2;
    for (const m of this.world.medians || []) {
      ctx.beginPath();
      ctx.moveTo(half + (m.x1 - p.x) * scale, half + (m.z1 - p.z) * scale);
      ctx.lineTo(half + (m.x2 - p.x) * scale, half + (m.z2 - p.z) * scale);
      ctx.stroke();
    }

    // Edifícios Orientados (Downtown, Comercial, Residencial, Industrial)
    for (const b of this.world.buildings) {
      const bx = half + (b.x - p.x) * scale;
      const by = half + (b.z - p.z) * scale;
      if (bx < -40 || bx > size + 40 || by < -40 || by > size + 40) continue;
      ctx.save();
      ctx.translate(bx, by);
      if (b.yaw) ctx.rotate(-b.yaw);
      ctx.fillStyle = b.color || '#b87654';
      ctx.fillRect(-(b.w / 2) * scale, -(b.d / 2) * scale, b.w * scale, b.d * scale);
      ctx.restore();
    }

    // Ponte 25 de Abril + Rampa Direta da Ribeira das Naus
    ctx.fillStyle = '#d63329';
    ctx.fillRect(half + (-233.5 - p.x) * scale, half + (124 - p.z) * scale, 19 * scale, 468 * scale);

    // Elétricos 28 amarelos em movimento!
    ctx.fillStyle = '#facc15';
    for (const tr of this.world.trams) {
      const tx = half + (tr.x - p.x) * scale;
      const ty = half + (tr.z - p.z) * scale;
      ctx.fillRect(tx - 3, ty - 3, 6, 6);
    }

    // Veículos
    for (const v of this.entities.vehicles) {
      if (v.exploded || v === p.vehicle) continue;
      const vx = half + (v.x - p.x) * scale;
      const vy = half + (v.z - p.z) * scale;
      ctx.fillStyle = v.spec.isPolice ? '#3a86ff' : v.aiTraffic ? '#a3a8b5' : '#ffffff';
      ctx.fillRect(vx - 2, vy - 2, 4, 4);
    }

    // NPCs
    for (const npc of this.entities.npcs) {
      if (npc.dead || npc.inPlayerCar) continue;
      const nx = half + (npc.x - p.x) * scale;
      const ny = half + (npc.z - p.z) * scale;
      if (npc.faction === 'grove') ctx.fillStyle = '#38d353';
      else if (npc.faction === 'ballas' || npc.faction === 'boss') ctx.fillStyle = '#b455f7';
      else if (npc.faction === 'vagos') ctx.fillStyle = '#f59e0b';
      else if (npc.faction === 'police' || npc.faction === 'swat') {
        ctx.fillStyle = performance.now() % 380 < 190 ? '#3a86ff' : '#ef4444';
      } else continue;

      ctx.beginPath();
      ctx.arc(nx, ny, npc.faction === 'boss' ? 4.5 : 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const pns of this.world.payNSprays) {
      this.drawRadarBlip(ctx, half, scale, pns.x, pns.z, '#f5b942', 'P');
    }
    this.drawRadarBlip(ctx, half, scale, this.world.ammuNationPos.x, this.world.ammuNationPos.z, '#f59e0b', 'A');
    this.drawRadarBlip(ctx, half, scale, this.world.bridgeEntryPos.x, this.world.bridgeEntryPos.z, '#38bdf8', 'P25');
    this.drawRadarBlip(ctx, half, scale, this.world.divinaGulaPos.x, this.world.divinaGulaPos.z, '#38d353', 'DG');

    const radarTarget = this.customWaypoint || this.missions.missionTarget;
    if (radarTarget) {
      this.drawRadarBlip(ctx, half, scale, radarTarget.x, radarTarget.z, radarTarget.color, radarTarget.label);
    }

    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-p.yaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawRadarBlip(ctx, half, scale, wx, wz, color, text) {
    const p = this.entities.player;
    let dx = (wx - p.x) * scale;
    let dy = (wz - p.z) * scale;
    const dist = Math.hypot(dx, dy);
    const maxR = half - 14;
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    const bx = half + dx;
    const by = half + dy;

    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.font = 'bold 8px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx, by + 0.5);
  }

  drawFullMap() {
    const ctx = this.fullmapCtx;
    const W = this.fullmapCanvas.width;
    const H = this.fullmapCanvas.height;
    const minWX = -515;
    const spanWX = 915; // -515 .. +400
    const minWZ = -435;
    const spanWZ = 1325; // -435 .. +890
    const toX = (wx) => ((wx - minWX) / spanWX) * W;
    const toY = (wz) => ((wz - minWZ) / spanWZ) * H;
    const scX = W / spanWX;
    const scY = H / spanWZ;
    const scAvg = (scX + scY) * 0.5;

    // Oceano Atlântico / Tejo de fundo
    ctx.fillStyle = '#13507a';
    ctx.fillRect(0, 0, W, H);

    // Lisboa (Margem Norte expandida com todos os distritos!)
    ctx.fillStyle = '#5c5a56';
    ctx.fillRect(toX(-380), toY(-420), 760 * scX, 642 * scY);

    // Margem Sul (Almada, IC20, Monte da Caparica, FCT NOVA, Divina Gula)
    ctx.fillStyle = '#605e59';
    ctx.fillRect(toX(-462), toY(582), 376 * scX, 292 * scY);
    ctx.fillStyle = '#d8c088';
    ctx.fillRect(toX(-508), toY(582), 46 * scX, 292 * scY);

    // Parques e Praças Verdes Poligonais (13%+ dos quarteirões + Parque Eduardo VII!)
    ctx.fillStyle = '#33692c';
    for (const pk of this.world.parks || []) {
      if (!pk.poly || pk.poly.length < 3) continue;
      ctx.beginPath();
      pk.poly.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
        else ctx.lineTo(toX(pt.x), toY(pt.z));
      });
      ctx.closePath();
      ctx.fill();
    }

    // Hierarquia de Estradas (Becos, Ruas Secundárias e Avenidas Diagonais/Curvas de 4 Faixas!)
    ctx.lineCap = 'round';
    for (const r of this.world.roads) {
      if (r.isCircle) {
        ctx.fillStyle = '#262932';
        ctx.beginPath();
        ctx.arc(toX(r.x), toY(r.z), (r.w / 2) * scX, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#33692c';
        ctx.beginPath();
        ctx.arc(toX(r.x), toY(r.z), 14.5 * scX, 0, Math.PI * 2);
        ctx.fill();
      } else if (r.isSegment) {
        ctx.strokeStyle = r.tier === 'alley' ? '#1e1f24' : r.tier === 'avenue' ? '#23262f' : '#2f323b';
        ctx.lineWidth = Math.max(1.2, r.width * scAvg);
        ctx.beginPath();
        ctx.moveTo(toX(r.x1), toY(r.z1));
        ctx.lineTo(toX(r.x2), toY(r.z2));
        ctx.stroke();
      } else {
        ctx.fillStyle = '#2d3038';
        ctx.fillRect(toX(r.x - r.w / 2), toY(r.z - r.d / 2), r.w * scX, r.d * scY);
      }
    }

    // Separadores centrais nas Avenidas de 4 Faixas
    ctx.strokeStyle = '#559648';
    ctx.lineWidth = 1.3;
    for (const m of this.world.medians || []) {
      ctx.beginPath();
      ctx.moveTo(toX(m.x1), toY(m.z1));
      ctx.lineTo(toX(m.x2), toY(m.z2));
      ctx.stroke();
    }

    // Edifícios com rotação real (Downtown, Comercial, Residencial, Industrial) + Helipontos!
    for (const b of this.world.buildings) {
      ctx.save();
      ctx.translate(toX(b.x), toY(b.z));
      if (b.yaw) ctx.rotate(-b.yaw);
      ctx.fillStyle = b.color || '#b87654';
      ctx.fillRect(-(b.w / 2) * scX, -(b.d / 2) * scY, b.w * scX, b.d * scY);
      if (b.helipad) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Ponte 25 de Abril + Rampa Direta da Ribeira das Naus!
    ctx.fillStyle = '#d63329';
    ctx.fillRect(toX(-233.5), toY(124), 19 * scX, 468 * scY);

    // Etiquetas de Distritos Urbanos & Locais Icónicos
    ctx.font = 'bold 10.5px Trebuchet MS';
    ctx.textAlign = 'center';
    const labels = [
      ['CENTRO (DOWNTOWN • ARRANHA-CÉUS)', 42, -315],
      ['PARQUE ED. VII & MARQUÊS', -4, -242],
      ['AV. DA LIBERDADE', 0, -132],
      ['AV. ALMIRANTE REIS (DIAGONAL)', 154, -192],
      ['ZONA COMERCIAL • BAIXA & ROSSIO', 0, 8],
      ['CHIADO & BAIRRO ALTO', -118, 42],
      ['PRAÇA DO COMÉRCIO', 0, 165],
      ['ZONA RESIDENCIAL • ESTRELA', -278, -18],
      ['ZONA INDUSTRIAL • DOCAS ALCÂNTARA', -268, 152],
      ['CASTELO & ALFAMA', 202, 5],
      ['ZONA INDUSTRIAL • PORTO ORIENTAL', 302, 42],
      ['PONTE 25 DE ABRIL', -224, 385],
      ['RIO TEJO', 45, 400],
      ['CRISTO REI', -125, 602],
      ['ALMADA / PRAGAL', -158, 710],
      ['IC20 VIA RÁPIDA', -315, 658],
      ['FCT NOVA', -298, 768],
      ['DIVINA GULA (CAPARICA)', -384, 845]
    ];
    for (const [name, lx, lz] of labels) {
      ctx.fillStyle = '#000';
      ctx.fillText(name, toX(lx) + 1, toY(lz) + 1);
      ctx.fillStyle = name.includes('DIVINA') ? '#7ee28d' : name.includes('DOWNTOWN') ? '#93c5fd' : '#fff3d6';
      ctx.fillText(name, toX(lx), toY(lz));
    }

    const drawPin = (wx, wz, color, txt) => {
      const px = toX(wx);
      const py = toY(wz);
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(px, py, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.font = 'bold 9px Arial';
      ctx.fillText(txt, px, py + 3);
    };

    for (const pns of this.world.payNSprays) drawPin(pns.x, pns.z, '#f5b942', 'P');
    drawPin(this.world.ammuNationPos.x, this.world.ammuNationPos.z, '#f59e0b', 'A');
    drawPin(this.world.divinaGulaPos.x, this.world.divinaGulaPos.z, '#38d353', 'DG');
    const activeTarget = this.customWaypoint || this.missions.missionTarget;
    if (activeTarget) drawPin(activeTarget.x, activeTarget.z, activeTarget.color, activeTarget.label);
    drawPin(this.entities.player.x, this.entities.player.z, '#ffffff', 'CJ');
  }

  animate() {
    requestAnimationFrame(() => this.animate());

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.started && !this.paused) {
      if (this.input.fire) {
        const p = this.entities.player;
        const w = p.weapons[p.currentWeapon];
        this.entities.fireWeapon(this.cameraYaw, this.cameraPitch);
        if (!w.auto) this.input.fire = false;
      }

      this.world.update(dt, this.entities.player.x, this.entities.player.z);
      this.entities.update(dt, this.input, this.cameraYaw);
      this.missions.update(dt);
      this.updateCamera(dt);
      this.updateHUD();
      this.updateWorldLabels();
      this.drawMinimap();
    } else if (!this.started) {
      // Câmara cinematográfica sobre a Praça do Comércio, Arco da Rua Augusta e Rio Tejo!
      const t = now * 0.00018;
      this.camera.position.set(Math.sin(t) * 62, 24, 175 + Math.cos(t) * 48);
      this.camera.lookAt(0, 10, 145);
    }

    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new Game();
});
