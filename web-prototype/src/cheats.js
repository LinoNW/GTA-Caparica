export class CheatManager {
  constructor(entities, world, sound, notifyFn) {
    this.entities = entities;
    this.world = world;
    this.sound = sound;
    this.notify = notifyFn;
    this.buffer = '';
    this.maxLen = 24;

    this.codes = {
      HESOYAM: () => this.cheatHesoyam(),
      LXGIWYL: () => this.cheatWeapons1(),
      KJKSZPJ: () => this.cheatWeaponsMax(),
      PROFESSIONALSKIT: () => this.cheatWeaponsMax(),
      BAGUVIX: () => this.cheatGodMode(),
      CVWKXAM: () => this.cheatInfiniteOxygen(),
      AEZAKMI: () => this.cheatClearWanted(),
      OSRBLHH: () => this.cheatMoreWanted(),
      ROCKETMAN: () => this.cheatJetpack(),
      PDNEJOH: () => this.cheatSpawnInfernus(),
      AIWPRTON: () => this.cheatSpawnLowrider(),
      YSOHNUL: () => this.cheatCycleTime()
    };

    window.addEventListener('keydown', (e) => {
      if (!e.key || e.key.length !== 1) return;
      const ch = e.key.toUpperCase();
      if (ch < 'A' || ch > 'Z') return;
      this.buffer = (this.buffer + ch).slice(-this.maxLen);
      for (const code of Object.keys(this.codes)) {
        if (this.buffer.endsWith(code)) {
          this.buffer = '';
          this.activateCheat(code);
          break;
        }
      }
    });
  }

  activateCheat(code) {
    const fn = this.codes[code.toUpperCase()];
    if (!fn) return false;
    fn();
    this.sound.playCheatSound();
    return true;
  }

  cheatHesoyam() {
    const p = this.entities.player;
    p.health = p.maxHealth;
    p.armor = p.maxArmor;
    p.money += 250000;
    if (p.vehicle) {
      p.vehicle.health = p.vehicle.maxHealth;
      p.vehicle.exploded = false;
    }
    this.notify('CHEAT ACTIVATED\nHESOYAM: Vida, Colete, +$250,000 e Veículo Reparado!');
  }

  cheatWeapons1() {
    const p = this.entities.player;
    p.weapons[1].ammo = Infinity;
    p.weapons[2].ammo = Math.max(p.weapons[2].ammo, 150);
    p.weapons[3].ammo = Math.max(p.weapons[3].ammo, 300);
    p.currentWeapon = 3;
    this.notify('CHEAT ACTIVATED\nLXGIWYL: Pack de Armas 1 desbloqueado!');
  }

  cheatWeaponsMax() {
    const p = this.entities.player;
    for (const w of p.weapons) {
      if (w.maxAmmo !== Infinity) w.ammo = w.maxAmmo;
    }
    p.currentWeapon = 4;
    this.notify('CHEAT ACTIVATED\nKJKSZPJ: Todas as Armas + Munição Máxima (AK-47 e RPG)!');
  }

  cheatGodMode() {
    const p = this.entities.player;
    p.godMode = !p.godMode;
    this.notify(
      p.godMode
        ? 'CHEAT ACTIVATED\nBAGUVIX: Vida Infinita ATIVADA!'
        : 'CHEAT DEACTIVATED\nBAGUVIX: Vida Infinita DESATIVADA!'
    );
  }

  cheatInfiniteOxygen() {
    const p = this.entities.player;
    p.infiniteOxygen = !p.infiniteOxygen;
    p.oxygen = p.maxOxygen;
    this.notify(
      p.infiniteOxygen
        ? 'CHEAT ACTIVATED\nCVWKXAM: Oxigénio Infinito ATIVADO!'
        : 'CHEAT DEACTIVATED\nCVWKXAM: Oxigénio Infinito DESATIVADO!'
    );
  }

  cheatClearWanted() {
    this.entities.clearWanted();
    this.notify('CHEAT ACTIVATED\nAEZAKMI: Estrelas de Procurado removidas!');
  }

  cheatMoreWanted() {
    this.entities.addWanted(2);
    this.notify('CHEAT ACTIVATED\nOSRBLHH: +2 Estrelas de Procurado!');
  }

  cheatJetpack() {
    const p = this.entities.player;
    if (p.vehicle) {
      this.entities.exitVehicle();
    }
    if (p.isSwimming) {
      p.isSwimming = false;
      p.isUnderwater = false;
      p.canClimbLedge = null;
      p.mesh.rotation.set(0, p.yaw, 0);
      p.y = Math.max(p.y, (this.world.getWaterLevel(p.x, p.z) ?? p.y) + 0.6);
    }
    p.hasJetpack = !p.hasJetpack;
    p.jetpackActive = p.hasJetpack;
    this.entities.updatePlayerJetpackMesh();
    this.notify(
      p.hasJetpack
        ? 'CHEAT ACTIVATED\nROCKETMAN: Jetpack equipado! ([Espaço] sobe, [C] desce)'
        : 'CHEAT DEACTIVATED\nROCKETMAN: Jetpack removido!'
    );
  }

  cheatSpawnInfernus() {
    const p = this.entities.player;
    if (p.isSwimming) {
      this.notify('Não podes pedir veículos dentro de água!');
      return;
    }
    const fx = p.x - Math.sin(p.yaw) * 7;
    const fz = p.z - Math.cos(p.yaw) * 7;
    this.entities.spawnVehicle('infernus', fx, fz, p.yaw + Math.PI * 0.5);
    this.notify('CHEAT ACTIVATED\nPDNEJOH: Supercarro Infernus entregue à tua frente!');
  }

  cheatSpawnLowrider() {
    const p = this.entities.player;
    if (p.isSwimming) {
      this.notify('Não podes pedir veículos dentro de água!');
      return;
    }
    const fx = p.x - Math.sin(p.yaw) * 7;
    const fz = p.z - Math.cos(p.yaw) * 7;
    this.entities.spawnVehicle('lowrider', fx, fz, p.yaw + Math.PI * 0.5);
    this.notify('CHEAT ACTIVATED\nAIWPRTON: Savanna Lowrider entregue à tua frente!');
  }

  cheatCycleTime() {
    const label = this.world.cycleTimePreset();
    this.notify(`CHEAT ACTIVATED\nYSOHNUL: Período de Lisboa alterado para ${label}`);
  }
}
