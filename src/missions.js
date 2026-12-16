export class MissionManager {
  constructor(entities, world, sound, ui) {
    this.entities = entities;
    this.world = world;
    this.sound = sound;
    this.ui = ui;

    this.missionIndex = 0; // 0..5 História em 6 Atos em Lisboa, >=6 Modo Livre
    this.activeMission = null;
    this.stage = 0;
    this.missionTarget = null;
    this.missionEntities = [];
    this.bossRef = null;
    this.subtitleTimer = 0;
  }

  getNextMissionTitle() {
    const titles = [
      'Ato I — Bem-vindo à Baixa (Chiado & Praça do Comércio)',
      'Ato II — Travessia da Ponte 25 de Abril até ao Divina Gula!',
      'Ato III — Emboscada no Rossio (Big Smoke)',
      'Ato IV — Guerra no Marquês de Pombal (Chefe Kane)',
      'Ato V — Fuga da PSP (Infernus no Chiado → Despistar a PSP)',
      'Ato VI — Rei de Lisboa & Margem Sul (Batalha Final na Caparica)'
    ];
    return titles[this.missionIndex] || 'Modo Livre — Guerra de Território (Lisboa & Margem Sul)';
  }

  update(dt) {
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) this.ui.hideSubtitle();
    }

    const p = this.entities.player;
    if (p.isDead || p.isBusted) {
      this.ui.hideBossBar();
      return;
    }

    if (!this.activeMission) {
      this.ui.hideBossBar();
      const gm = this.world.groveMarkerPos;
      this.missionTarget = { x: gm.x, z: gm.z, color: '#ff3b3b', label: 'CJ' };
      this.world.setWaypointBeacon(this.missionTarget);
      this.ui.setObjective(
        'HISTÓRIA',
        `Vai ao marcador vermelho na base em Alfama/Baixa (ou prime [M]):\n${this.getNextMissionTitle()}`,
        Math.hypot(p.x - gm.x, p.z - gm.z)
      );

      if (Math.hypot(p.x - gm.x, p.z - gm.z) < 3.0 && !p.vehicle) {
        this.startNextMission();
      }
      return;
    }

    this.updateActiveMission(dt);

    if (this.missionTarget) {
      this.world.setWaypointBeacon(this.missionTarget);
    } else {
      this.world.setWaypointBeacon(null);
    }

    if (this.bossRef && !this.bossRef.dead) {
      this.ui.updateBossBar(this.bossRef.bossName || 'CHEFE RIVAL', this.bossRef.health, this.bossRef.maxHealth);
    } else {
      this.ui.hideBossBar();
    }
  }

  showSubtitle(text, seconds = 6) {
    this.subtitleTimer = seconds;
    this.ui.showSubtitle(text);
  }

  startNextMission() {
    if (this.activeMission) return;
    this.cleanupMissionEntities();
    this.stage = 0;
    this.bossRef = null;

    if (this.missionIndex === 0) this.startAct1();
    else if (this.missionIndex === 1) this.startAct2();
    else if (this.missionIndex === 2) this.startAct3();
    else if (this.missionIndex === 3) this.startAct4();
    else if (this.missionIndex === 4) this.startAct5();
    else if (this.missionIndex === 5) this.startAct6();
    else this.startBonusGangWar();
  }

  // ATO I: Bem-vindo à Baixa
  startAct1() {
    this.activeMission = { id: 1, act: 'ATO I', title: 'BEM-VINDO À BAIXA', reward: 750, respect: 15 };
    this.ui.showChapterCard('ATO I', 'BEM-VINDO À BAIXA');
    this.showSubtitle('Sweet: "CJ! Pega num carro, passa pela Armaria (Ammu-Nation) no Chiado e depois atravessa o Arco da Rua Augusta até à Praça do Comércio!"', 7);
    this.missionTarget = { x: this.world.ammuNationPos.x, z: this.world.ammuNationPos.z, color: '#f5b942', label: 'A' };
  }

  // ATO II: Travessia da Ponte 25 de Abril até ao Divina Gula (Monte da Caparica)!
  startAct2() {
    this.activeMission = { id: 2, act: 'ATO II', title: 'RUMO AO DIVINA GULA', reward: 1800, respect: 25 };
    this.ui.showChapterCard('ATO II', 'RUMO AO DIVINA GULA');
    this.showSubtitle('Big Smoke: "CJ! Esquece o resto, ouvi falar do Divina Gula no Monte da Caparica! Atravessa a Ponte 25 de Abril em Alcântara, passa as portagens e segue o IC20 até à FCT NOVA!"', 8);
    this.missionTarget = { x: this.world.bridgeEntryPos.x, z: this.world.bridgeEntryPos.z, color: '#38bdf8', label: 'P25' };
  }

  // ATO III: Emboscada no Rossio
  startAct3() {
    this.activeMission = { id: 3, act: 'ATO III', title: 'EMBOSCADA NO ROSSIO', reward: 2200, respect: 25 };
    this.ui.showChapterCard('ATO III', 'EMBOSCADA NO ROSSIO');
    this.entities.player.weapons[3].ammo = Math.max(this.entities.player.weapons[3].ammo, 180);
    this.showSubtitle('Ryder: "Os Ballas invadiram o Rossio! Volta a Lisboa, intercepta o carro deles na Avenida da Liberdade e destrói-o!"', 7);
    this.missionTarget = { x: this.world.cluckinBellPos.x, z: this.world.cluckinBellPos.z, color: '#f5b942', label: 'ROS' };
  }

  // ATO IV: Guerra no Marquês de Pombal
  startAct4() {
    this.activeMission = { id: 4, act: 'ATO IV', title: 'GUERRA NO MARQUÊS', reward: 4000, respect: 30 };
    this.ui.showChapterCard('ATO IV', 'GUERRA NO MARQUÊS');
    this.entities.player.weapons[4].ammo = Math.max(this.entities.player.weapons[4].ammo, 150);
    this.entities.player.currentWeapon = 4;
    this.showSubtitle('Sweet: "Os Ballas tomaram a Rotunda do Marquês! Sobe a Avenida da Liberdade com aliados [G] e derrota o Chefe Kane!"', 7.5);
    this.missionTarget = { x: 0, z: -215, color: '#b455f7', label: 'WAR' };
  }

  // ATO V: Fuga da PSP no Chiado
  startAct5() {
    this.activeMission = { id: 5, act: 'ATO V', title: 'FUGA DA PSP NO CHIADO', reward: 6000, respect: 35 };
    this.ui.showChapterCard('ATO V', 'FUGA DA PSP NO CHIADO');
    const car = this.entities.spawnVehicle('infernus', -80, 12, 0);
    car.missionProtected = true;
    this.missionEntities.push({ kind: 'vehicle', ref: car });

    this.showSubtitle('Cesar: "Deixei um Infernus no Chiado, mas a PSP está à espreita! Rouba-o, limpa as estrelas na Oficina de Alcântara (sob a Ponte) e guarda-o na base!"', 7.5);
    this.missionTarget = { x: car.x, z: car.z, color: '#38bdf8', label: 'CAR' };
  }

  // ATO VI: Rei de Lisboa (Docas de Alcântara sob a Ponte 25 de Abril)
  startAct6() {
    this.activeMission = { id: 6, act: 'ATO VI', title: 'REI DE LISBOA', reward: 25000, respect: 50 };
    this.ui.showChapterCard('ATO VI — FINAL', 'REI DE LISBOA');
    this.entities.player.weapons[4].ammo = Math.max(this.entities.player.weapons[4].ammo, 240);
    this.entities.player.weapons[5].ammo = Math.max(this.entities.player.weapons[5].ammo, 6);
    this.showSubtitle('Sweet: "Batalha final debaixo da Ponte 25 de Abril em Alcântara! Toma esta RPG, reúne o esquadrão e toma conta de Lisboa!"', 8);
    this.missionTarget = { x: -206, z: 168, color: '#ef4444', label: 'END' };
  }

  startBonusGangWar() {
    this.activeMission = { id: 7, act: 'MODO LIVRE', title: 'GUERRA EM LISBOA', reward: 3000, respect: 15 };
    const zones = [
      { x: 0, z: 162, name: 'Praça do Comércio' },
      { x: 0, z: -212, name: 'Marquês de Pombal' },
      { x: 52, z: -310, name: 'Centro Financeiro (Downtown)' },
      { x: 295, z: 65, name: 'Zona Industrial Oriental' }
    ];
    const z = zones[Math.floor(Math.random() * zones.length)];
    for (let i = 0; i < 6; i++) {
      const npc = this.entities.spawnNPC('ballas', z.x + (Math.random() - 0.5) * 26, z.z + (Math.random() - 0.5) * 26);
      if (npc) {
        npc.missionTag = true;
        this.missionEntities.push({ kind: 'npc', ref: npc });
      }
    }
    this.showSubtitle(`Sweet: "Invasão dos Ballas em ${z.name}! Vai lá limpar a zona!"`, 5);
    this.missionTarget = { x: z.x, z: z.z, color: '#b455f7', label: 'WAR' };
  }

  updateActiveMission() {
    const p = this.entities.player;
    const m = this.activeMission;
    const dist = this.missionTarget ? Math.hypot(p.x - this.missionTarget.x, p.z - this.missionTarget.z) : 0;

    if (m.id === 1) {
      if (this.stage === 0) {
        this.ui.setObjective(m.act, 'Vai até à Ammu-Nation no Chiado (ponto amarelo).', dist);
        if (dist < 14) {
          this.stage = 1;
          this.entities.player.weapons[2].ammo = Math.max(this.entities.player.weapons[2].ammo, 120);
          this.showSubtitle('CJ: "Armado e pronto! Agora passa pelo Arco da Rua Augusta até à Praça do Comércio!"', 5.5);
          this.missionTarget = { x: 0, z: 168, color: '#38d353', label: 'PC' };
        }
      } else {
        this.ui.setObjective(m.act, 'Atravessa o Arco da Rua Augusta até à Praça do Comércio.', dist);
        if (dist < 18) this.completeMission();
      }
    } else if (m.id === 2) {
      if (this.stage === 0) {
        this.ui.setObjective(m.act, 'Vai à entrada da Ponte 25 de Abril em Alcântara (Oeste).', dist);
        if (dist < 22 || p.z > 240) {
          this.stage = 1;
          this.showSubtitle('CJ: "Ponte 25 de Abril! Acelera sobre o Tejo, passa as portagens de Almada e segue pelo IC20 até ao Monte da Caparica!"', 7);
          this.missionTarget = { x: this.world.divinaGulaPos.x, z: this.world.divinaGulaPos.z, color: '#38d353', label: 'DG' };
        }
      } else {
        this.ui.setObjective(m.act, 'Atravessa a Ponte 25 de Abril, segue o IC20 e chega ao Divina Gula (Monte da Caparica)!', dist);
        if (dist < 18) {
          this.showSubtitle('Big Smoke: "Chegámos ao Divina Gula!! Melhor hambúrguer da Margem Sul!"', 5);
          this.completeMission();
        }
      }
    } else if (m.id === 3) {
      if (this.stage === 0) {
        this.ui.setObjective(m.act, 'Conduz até à Praça do Rossio em Lisboa.', dist);
        if (dist < 22) {
          this.stage = 1;
          const ballasCar = this.entities.spawnVehicle('ballas', 8, -78, 0);
          ballasCar.health = 175;
          ballasCar.maxHealth = 175;
          ballasCar.aiDriveTarget = { x: 8, z: -208 };
          this.missionEntities.push({ kind: 'vehicle', ref: ballasCar });
          for (let i = 0; i < 3; i++) {
            const b = this.entities.spawnNPC('ballas', (i - 1) * 6, -55);
            if (b) {
              b.missionTag = true;
              this.missionEntities.push({ kind: 'npc', ref: b });
            }
          }
          this.showSubtitle('Ryder: "Emboscada! O carro dos Ballas está a subir a Avenida da Liberdade! Destrói-o!"', 6);
        }
      } else {
        const car = this.missionEntities.find((e) => e.kind === 'vehicle')?.ref;
        const alive = this.missionEntities.filter((e) => e.kind === 'npc' && !e.ref.dead);
        if (car && !car.exploded) {
          this.missionTarget = { x: car.x, z: car.z, color: '#ef4444', label: 'TGT' };
          this.ui.setObjective(m.act, `Destrói o carro dos Ballas na Av. da Liberdade (${Math.ceil(car.health)} HP)!`, Math.hypot(p.x - car.x, p.z - car.z));
        } else if (alive.length > 0) {
          this.missionTarget = { x: alive[0].ref.x, z: alive[0].ref.z, color: '#ef4444', label: 'TGT' };
          this.ui.setObjective(m.act, `Elimina os ${alive.length} Ballas restantes.`, Math.hypot(p.x - alive[0].ref.x, p.z - alive[0].ref.z));
        } else {
          this.completeMission();
        }
      }
    } else if (m.id === 4) {
      if (this.stage === 0) {
        this.ui.setObjective(m.act, 'Sobe a Avenida da Liberdade até ao Marquês de Pombal.', dist);
        if (dist < 35) {
          this.stage = 1;
          this.spawnWave('ballas', 0, -218, 5);
          this.showSubtitle('Vaga 1 dos Ballas no Marquês! Limpa a rotunda!', 5);
        }
      } else if (this.stage === 1 || this.stage === 2) {
        const alive = this.missionEntities.filter((e) => e.kind === 'npc' && !e.ref.dead);
        if (alive.length > 0) {
          this.missionTarget = { x: alive[0].ref.x, z: alive[0].ref.z, color: '#ef4444', label: 'WAR' };
          this.ui.setObjective(
            m.act,
            `Guerra no Marquês (${this.stage === 1 ? 'Vaga 1' : 'CHEFE KANE'}): restam ${alive.length} inimigos.`,
            Math.hypot(p.x - alive[0].ref.x, p.z - alive[0].ref.z)
          );
        } else if (this.stage === 1) {
          this.stage = 2;
          this.spawnWave('ballas', 0, -220, 3);
          const boss = this.entities.spawnNPC('boss', 0, -214);
          if (boss) {
            boss.bossName = 'KANE — CHEFE DO MARQUÊS';
            boss.missionTag = true;
            this.bossRef = boss;
            this.missionEntities.push({ kind: 'npc', ref: boss });
          }
          this.showSubtitle('KANE: "O Marquês é nosso!" — Derrota o Chefe dos Ballas!', 6);
        } else {
          this.completeMission();
        }
      }
    } else if (m.id === 5) {
      const car = this.missionEntities.find((e) => e.kind === 'vehicle')?.ref;
      if (!car || car.exploded) {
        this.failMission('O Infernus foi destruído!');
        return;
      }
      if (this.stage === 0) {
        this.missionTarget = { x: car.x, z: car.z, color: '#38bdf8', label: 'CAR' };
        this.ui.setObjective(m.act, 'Vai ao Chiado e entra no supercarro Infernus.', Math.hypot(p.x - car.x, p.z - car.z));
        if (p.vehicle === car) {
          this.stage = 1;
          this.entities.setWanted(3);
          this.showSubtitle('ALERTA PSP! 3 Estrelas! Corre para a Oficina Pay \'n\' Spray de Alcântara para pintar o carro!', 6.5);
        }
      } else if (this.stage === 1) {
        const pns = this.world.payNSprays[0];
        this.missionTarget = { x: pns.x, z: pns.z, color: '#f5b942', label: 'P' };
        this.ui.setObjective(m.act, 'Entra numa Oficina Pay \'n\' Spray com o Infernus para limpar a PSP!', Math.hypot(p.x - pns.x, p.z - pns.z));
        if (p.wantedLevel === 0) {
          this.stage = 2;
          this.showSubtitle('Polícia despistada! Agora guarda o Infernus na base em Alfama/Baixa.', 5.5);
          this.missionTarget = { x: this.world.cjGaragePos.x, z: this.world.cjGaragePos.z, color: '#38d353', label: 'GAR' };
        }
      } else {
        this.ui.setObjective(m.act, 'Estaciona o Infernus junto à tua base em Alfama/Baixa.', dist);
        if (Math.hypot(car.x - this.world.cjGaragePos.x, car.z - this.world.cjGaragePos.z) < 14) {
          this.completeMission();
        }
      }
    } else if (m.id === 6) {
      if (this.stage === 0) {
        this.ui.setObjective(m.act, 'Invade as Docas de Alcântara (sob a Ponte 25 de Abril)!', dist);
        if (dist < 42) {
          this.stage = 1;
          this.spawnWave('ballas', -208, 165, 5);
          this.spawnWave('vagos', -222, 182, 3);
          const boss = this.entities.spawnNPC('boss', -210, 174);
          if (boss) {
            boss.health = 520;
            boss.maxHealth = 520;
            boss.bossName = 'BIG BALLA — REI DAS DOCAS';
            boss.missionTag = true;
            this.bossRef = boss;
            this.missionEntities.push({ kind: 'npc', ref: boss });
          }
          this.showSubtitle('BATALHA FINAL! Elimina todos os rivais e o Líder Supremo debaixo da Ponte 25 de Abril!', 6.5);
        }
      } else {
        const alive = this.missionEntities.filter((e) => e.kind === 'npc' && !e.ref.dead);
        if (alive.length > 0) {
          const focus = this.bossRef && !this.bossRef.dead ? this.bossRef : alive[0].ref;
          this.missionTarget = { x: focus.x, z: focus.z, color: '#ef4444', label: 'BOSS' };
          this.ui.setObjective(m.act, `Batalha Final em Alcântara: restam ${alive.length} inimigos.`, Math.hypot(p.x - focus.x, p.z - focus.z));
        } else {
          this.completeMission(true);
        }
      }
    } else if (m.id === 7) {
      const alive = this.missionEntities.filter((e) => e.kind === 'npc' && !e.ref.dead);
      if (alive.length > 0) {
        this.missionTarget = { x: alive[0].ref.x, z: alive[0].ref.z, color: '#ef4444', label: 'WAR' };
        this.ui.setObjective(m.act, `Elimina os ${alive.length} Ballas invasores.`, Math.hypot(p.x - alive[0].ref.x, p.z - alive[0].ref.z));
      } else {
        this.completeMission();
      }
    }
  }

  spawnWave(faction, cx, cz, count) {
    const baseY = this.world.getGroundHeight(cx, cz, 0).y;
    for (let i = 0; i < count; i++) {
      const rawX = cx + (Math.random() - 0.5) * 28;
      const rawZ = cz + (Math.random() - 0.5) * 28;
      const valid = this.world.findNearestPedestrianPoint(rawX, rawZ, baseY, 32);
      if (!valid) continue;
      const npc = this.entities.spawnNPC(faction, valid.x, valid.z, { y: valid.y });
      if (npc) {
        npc.missionTag = true;
        this.missionEntities.push({ kind: 'npc', ref: npc });
      }
    }
  }

  completeMission(isFinale = false) {
    const m = this.activeMission;
    this.entities.player.money += m.reward;
    this.entities.player.respect = Math.min(100, this.entities.player.respect + m.respect);
    this.sound.playMissionPassedFanfare();
    this.ui.hideBossBar();
    this.ui.hideSubtitle();

    if (isFinale) {
      this.ui.showStatusOverlay('passed', 'LISBOA É TUA!', `HISTÓRIA COMPLETA! +$${m.reward} • REI DE LISBOA`);
    } else {
      this.ui.showStatusOverlay('passed', 'MISSION PASSED!', `RESPECT +  |  +$${m.reward}`);
    }

    this.activeMission = null;
    this.bossRef = null;
    this.missionIndex += 1;
    this.missionEntities = [];
  }

  failMission(reason) {
    this.activeMission = null;
    this.bossRef = null;
    this.ui.hideBossBar();
    this.cleanupMissionEntities();
    this.ui.showNotification(`MISSION FAILED\n${reason}`);
    this.ui.hideSubtitle();
  }

  cleanupMissionEntities() {
    for (const item of this.missionEntities) {
      if (item.kind === 'npc' && item.ref && !item.ref.dead) {
        item.ref.missionTag = false;
      }
    }
    this.missionEntities = [];
  }
}
