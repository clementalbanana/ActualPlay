import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { io as Client } from 'socket.io-client';
import path from 'path';
import fs from 'fs';
import os from 'os';

// Isole la persistance des personnages dans un fichier temporaire pour ne pas
// polluer data/characters.json. Doit être défini AVANT le chargement du serveur.
const tmpCharactersFile = path.join(os.tmpdir(), `characters-test-${Date.now()}.json`);
process.env.CHARACTERS_FILE = tmpCharactersFile;
const tmpGmMacrosFile = path.join(os.tmpdir(), `gm-macros-test-${Date.now()}.json`);
process.env.GM_MACROS_FILE = tmpGmMacrosFile;

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jdr-data-test-'));
process.env.DATA_DIR = tmpDataDir;

// État du MJ laissé par une "exécution précédente" du serveur.
fs.mkdirSync(path.join(tmpDataDir, 'images'));
fs.writeFileSync(path.join(tmpDataDir, 'images', 'carte.png'), 'png');
fs.writeFileSync(path.join(tmpDataDir, 'gm-state.json'), JSON.stringify({
  bosses: [{ id: 7, name: 'Dragon', hp: 0, maxHp: 80, visible: false, customStats: [] }],
  currentImage: 'images/carte.png'
}));

const { server } = await import('../server.js'); // import dynamique : après la variable d'env
const auth = (await import('../auth.js')).default;

// Cookie de connexion valide, injecté dans le handshake des sockets de test.
const authCookie = `${auth.AUTH_COOKIE_NAME}=${auth.signToken()}`;

describe('Server Tests', () => {
  let clientSocket;
  let port;

  beforeAll(() => {
    return new Promise((resolve) => {
      server.listen(0, () => {
        port = server.address().port;
        resolve();
      });
    });
  });

  afterAll(() => {
    return new Promise((resolve) => {
      server.close(() => {
        try { fs.unlinkSync(tmpCharactersFile); } catch (e) { /* déjà absent */ }
        try { fs.unlinkSync(tmpGmMacrosFile); } catch (e) { /* déjà absent */ }
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
        resolve();
      });
    });
  });

  beforeEach(() => {
    return new Promise((resolve) => {
      clientSocket = new Client(`http://localhost:${port}`, {
        extraHeaders: { Cookie: authCookie }
      });
      clientSocket.on('connect', resolve);
    });
  });

  afterEach(() => {
    if (clientSocket.connected) {
      clientSocket.disconnect();
    }
  });

  it('GET / sert le portail public (non protégé)', async () => {
    const response = await fetch(`http://localhost:${port}/`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Fiches de personnages publiques');
  });

  it('GET /overlay.html reste accessible sans connexion', async () => {
    const response = await fetch(`http://localhost:${port}/overlay.html`);
    expect(response.status).toBe(200);
  });

  it('GET /regles sert la page des règles', async () => {
    const response = await fetch(`http://localhost:${port}/regles`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Règles à compléter');
  });

  it('GET /index.html redirige vers /create', async () => {
    const response = await fetch(`http://localhost:${port}/index.html`, { redirect: 'manual' });
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/create');
  });

  it('GET /api/characters/public renvoie un tableau', async () => {
    const response = await fetch(`http://localhost:${port}/api/characters/public`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Array.isArray(body)).toBe(true);
  });

  describe('Protection par mot de passe', () => {
    it('GET /create sans cookie redirige vers /login', async () => {
      const res = await fetch(`http://localhost:${port}/create`, { redirect: 'manual' });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toContain('/login');
    });

    it('GET /gm.html sans cookie redirige vers /login', async () => {
      const res = await fetch(`http://localhost:${port}/gm.html`, { redirect: 'manual' });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toContain('/login');
    });

    it('POST /login avec le bon mot de passe pose un cookie, puis /create est accessible', async () => {
      const login = await fetch(`http://localhost:${port}/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'password=ElieEnBikini!2026&next=/create',
        redirect: 'manual'
      });
      expect(login.status).toBe(302);
      expect(login.headers.get('location')).toBe('/create');
      const cookie = login.headers.get('set-cookie');
      expect(cookie).toContain(auth.AUTH_COOKIE_NAME);

      const page = await fetch(`http://localhost:${port}/create`, {
        headers: { Cookie: cookie.split(';')[0] }
      });
      expect(page.status).toBe(200);
      expect(await page.text()).toContain('Fiche de Personnage');
    });

    it('POST /login avec un mauvais mot de passe ne pose pas de cookie', async () => {
      const res = await fetch(`http://localhost:${port}/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'password=faux',
        redirect: 'manual'
      });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toContain('e=1');
      expect(res.headers.get('set-cookie')).toBeNull();
    });

    it('une socket non authentifiée ne peut pas muter l\'état', () => {
      return new Promise((resolve, reject) => {
        const anon = new Client(`http://localhost:${port}`); // pas de cookie
        const timer = setTimeout(() => { anon.disconnect(); resolve(); }, 400);
        anon.on('claimSuccess', () => {
          clearTimeout(timer);
          anon.disconnect();
          reject(new Error('claimSuccess reçu par une socket non authentifiée'));
        });
        anon.on('authRequired', () => {
          clearTimeout(timer);
          anon.disconnect();
          resolve();
        });
        anon.on('connect', () => anon.emit('claimCharacter', 'IntrusSpectateur'));
      });
    });
  });

  it('expose une fiche via l\'API seulement si elle est publique', () => {
    return new Promise((resolve) => {
      const charName = 'PublicHero';

      clientSocket.on('claimSuccess', () => {
        clientSocket.emit('updateStats', {
          hp_current: 8, hp_max: 12, gold: 3, customStats: [], isPublic: true
        });

        setTimeout(async () => {
          const listRes = await fetch(`http://localhost:${port}/api/characters/public`);
          const list = await listRes.json();
          const entry = list.find(c => c.name === charName);
          expect(entry).toBeTruthy();

          const oneRes = await fetch(`http://localhost:${port}/api/characters/${entry.id}`);
          expect(oneRes.status).toBe(200);
          const one = await oneRes.json();
          expect(one.hp).toBe(8);
          expect(one).not.toHaveProperty('isPublic');
          resolve();
        }, 150);
      });

      clientSocket.emit('claimCharacter', charName);
    });
  });

  it('importe stats + description depuis un Google Doc (fetch simulé)', () => {
    return new Promise((resolve) => {
      const charName = 'DocImportHero';
      const fakeDoc = [
        'Fiche',
        'PV: 15 / 30',
        'Or: 200',
        'Force: dix',
        'Description : Un héros forgé pour les tests.',
        ''
      ].join('\n');

      vi.stubGlobal('fetch', async (url) => {
        expect(String(url)).toContain('/document/d/');
        expect(String(url)).toContain('export?format=txt');
        return new Response(fakeDoc, { status: 200, headers: { 'content-type': 'text/plain' } });
      });

      clientSocket.on('claimSuccess', () => {
        clientSocket.emit('updateStats', {
          hp_current: 1, hp_max: 1, gold: 0,
          customStats: [{ name: 'Force', current: 5, max: 12, color: '#fff' }]
        });
      });

      clientSocket.on('googleDocImportResult', (result) => {
        vi.unstubAllGlobals();
        expect(result.ok).toBe(true);
        expect(result.player.hp).toBe(15);
        expect(result.player.maxHp).toBe(30); // "PV: 15 / 30"
        expect(result.player.gold).toBe(200);
        expect(result.player.description).toBe('Un héros forgé pour les tests.');
        // "Force: dix" -> non numérique -> inchangé + avertissement
        expect(result.player.customStats[0].current).toBe(5);
        expect(result.warnings.join(' ')).toContain('Force');
        expect(result.changes).toEqual(expect.arrayContaining([
          expect.objectContaining({ label: 'PV', after: 15 })
        ]));
        resolve();
      });

      clientSocket.emit('claimCharacter', charName);
      setTimeout(() => {
        clientSocket.emit('importGoogleDocStats', {
          docId: 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit'
        });
      }, 120);
    });
  });

  it('signale un document non public', () => {
    return new Promise((resolve) => {
      vi.stubGlobal('fetch', async () => new Response('<!DOCTYPE html><html>Sign in</html>', {
        status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }
      }));

      clientSocket.on('claimSuccess', () => {
        clientSocket.emit('importGoogleDocStats', {
          docId: '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789'
        });
      });
      clientSocket.on('googleDocImportResult', (result) => {
        vi.unstubAllGlobals();
        expect(result.ok).toBe(false);
        expect(result.error).toContain('accessible publiquement');
        resolve();
      });

      clientSocket.emit('claimCharacter', 'NonPublicDocHero');
    });
  });

  it('should connect to the socket server', () => {
    expect(clientSocket.connected).toBe(true);
  });

  it('should update player stats and broadcast gameStateUpdate', () => {
    return new Promise((resolve) => {
      const charName = 'TestPlayer';

      clientSocket.on('gameStateUpdate', (gameState) => {
        const player = gameState.players.find(p => p.name === charName);
        if (player && player.hp === 5 && player.maxHp === 20) {
          expect(player.hp).toBe(5);
          expect(player.maxHp).toBe(20);
          expect(player.gold).toBe(100);
          resolve();
        }
      });

      clientSocket.on('claimSuccess', () => {
        clientSocket.emit('updateStats', { hp_current: 5, hp_max: 20, gold: 100 });
      });

      clientSocket.emit('claimCharacter', charName);
    });
  });

  it('should handle custom stats correctly', () => {
    return new Promise((resolve) => {
      const charName = 'CustomStatsPlayer';
      const customStatsData = [
        { name: 'Mana', current: 10, max: 20 },
        { name: 'Stamina', current: 5, max: 10 }
      ];

      clientSocket.on('gameStateUpdate', (gameState) => {
        const player = gameState.players.find(p => p.name === charName);
        if (player && player.customStats && player.customStats.length === 2) {
          expect(player.customStats[0].name).toBe('Mana');
          expect(player.customStats[0].current).toBe(10);
          expect(player.customStats[1].name).toBe('Stamina');
          resolve();
        }
      });

      clientSocket.on('claimSuccess', () => {
        clientSocket.emit('updateStats', {
          hp_current: 10, hp_max: 10, gold: 0, customStats: customStatsData
        });
      });

      clientSocket.emit('claimCharacter', charName);
    });
  });

  it('gère plusieurs boss avec des stats perso (ajout, mise à jour, suppression)', () => {
    return new Promise((resolve) => {
      let step = 0;
      let ids = [];
      clientSocket.on('gameStateUpdate', (gameState) => {
        const bosses = gameState.bosses.filter(b => b.name.startsWith('TestBoss'));
        if (step === 0 && bosses.length === 2) {
          step = 1;
          ids = bosses.map(b => b.id);
          expect(bosses[0].visible).toBe(true);
          clientSocket.emit('updateBoss', {
            id: ids[1], hp: 3,
            customStats: [{ name: 'Rage', current: 99, max: 10, color: '#ff0000' }, null]
          });
        } else if (step === 1 && bosses[1].customStats.length === 1) {
          step = 2;
          expect(bosses[1].hp).toBe(3);
          expect(bosses[1].customStats[0]).toEqual({ name: 'Rage', current: 10, max: 10, color: '#ff0000' });
          expect(bosses[0].customStats).toEqual([]);
          clientSocket.emit('removeBoss', ids[0]);
        } else if (step === 2 && bosses.length === 1) {
          expect(bosses[0].id).toBe(ids[1]);
          resolve();
        }
      });
      clientSocket.emit('addBoss', { name: 'TestBoss A', hp: 50, maxHp: 50 });
      clientSocket.emit('addBoss', { name: 'TestBoss B' });
    });
  });

  // Avec Math.random() = r, un dé à N faces donne floor(r * N) + 1.
  const rollWith = (random, payload) => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(random);
    return new Promise((resolve) => {
      clientSocket.on('diceRolled', (data) => {
        spy.mockRestore();
        resolve(data);
      });
      clientSocket.emit('rollDice', { player: 'MJ', modifier: 0, ...payload });
    });
  };

  it('signale un critique (d100 <= 5) et transmet le nom de la macro', async () => {
    const data = await rollWith(0.04, { // d100 -> 5, d8 -> 1
      dice: [{ type: 'd100', qty: 1 }, { type: 'd8', qty: 1 }], modifier: 4, label: 'Attaque Épée'
    });
    expect(data.critical).toBe(true);
    expect(data.label).toBe('Attaque Épée');
    expect(data.total).toBe(5 + 1 + 4);
  });

  it("un d100 à 6 n'est pas critique", async () => {
    const data = await rollWith(0.05, { dice: [{ type: 'd100', qty: 1 }] }); // d100 -> 6
    expect(data.critical).toBe(false);
  });

  it("un 20 sur un d20 n'est pas critique", async () => {
    const data = await rollWith(0.99, { dice: [{ type: 'd20', qty: 1 }] }); // d20 -> 20
    expect(data.critical).toBe(false);
  });

  it('sauvegarde les macros du MJ (nettoyées) sur disque', () => {
    return new Promise((resolve) => {
      clientSocket.on('gmMacros', (macros) => {
        expect(macros).toEqual([{ name: 'Attaque Épée', dice: [{ type: 'd20', qty: 1 }, { type: 'd8', qty: 1 }], modifier: 4 }]);
        expect(JSON.parse(fs.readFileSync(tmpGmMacrosFile, 'utf-8'))).toEqual(macros);
        resolve();
      });
      clientSocket.emit('saveGmMacros', [
        { name: 'Attaque Épée', dice: [{ type: 'd20', qty: 1 }, { type: 'd8', qty: 1 }, { type: 'd7', qty: 2 }], modifier: 4 },
        { name: '', dice: [{ type: 'd6', qty: 1 }], modifier: 0 },
        { name: 'Vide', dice: [], modifier: 0 }
      ]);
    });
  });

  it("enregistre les macros d'un joueur avec sa fiche", () => {
    return new Promise((resolve) => {
      const charName = 'MacroHero';
      clientSocket.on('claimSuccess', () => {
        clientSocket.emit('updateStats', {
          hp_current: 10, hp_max: 10, gold: 0,
          macros: [{ name: 'Boule de feu', dice: [{ type: 'd6', qty: 8 }], modifier: 0 }]
        });
        setTimeout(() => {
          const saved = JSON.parse(fs.readFileSync(tmpCharactersFile, 'utf-8')).find(c => c.name === charName);
          expect(saved.macros).toEqual([{ name: 'Boule de feu', dice: [{ type: 'd6', qty: 8 }], modifier: 0 }]);
          resolve();
        }, 100);
      });
      clientSocket.emit('claimCharacter', charName);
    });
  });

  const once = (event) => new Promise((resolve) => clientSocket.once(event, resolve));
  const readGmState = () => JSON.parse(fs.readFileSync(path.join(tmpDataDir, 'gm-state.json'), 'utf-8'));

  it("restaure les boss et l'image projetée au démarrage", async () => {
    const image = once('imageDisplayed');
    const state = once('gameStateUpdate');
    clientSocket.disconnect().connect();
    expect(await image).toBe('images/carte.png');
    expect((await state).bosses).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Dragon', hp: 0, maxHp: 80, visible: false })
    ]));
  });

  it("enregistre les boss et les images uploadées dans DATA_DIR", async () => {
    const updated = once('gameStateUpdate');
    clientSocket.emit('addBoss', { name: 'Liche' });
    await updated;
    await vi.waitFor(() => expect(readGmState().bosses.map(b => b.name)).toContain('Liche'));

    const form = new FormData();
    form.append('image', new Blob(['contenu'], { type: 'image/png' }), 'tresor.png');
    const res = await fetch(`http://localhost:${port}/upload`, { method: 'POST', body: form, headers: { Cookie: authCookie } });
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(tmpDataDir, 'images', 'tresor.png'))).toBe(true);
    expect(await (await fetch(`http://localhost:${port}/images/tresor.png`)).text()).toBe('contenu');
  });

  it("deleteImage ne supprime rien hors du dossier d'images", async () => {
    clientSocket.emit('deleteImage', '../gm-state.json');
    clientSocket.emit('listImages');
    await once('imageList');
    await new Promise(r => setTimeout(r, 50));
    expect(fs.existsSync(path.join(tmpDataDir, 'gm-state.json'))).toBe(true);
  });

  it('enregistre 0 PV et 0 or', async () => {
    clientSocket.emit('claimCharacter', 'ZeroHero');
    await once('claimSuccess');
    clientSocket.emit('updateStats', { hp_current: 0, hp_max: 10, gold: 5 });
    clientSocket.emit('updateStats', { gold: 0 });
    await vi.waitFor(() => {
      const saved = JSON.parse(fs.readFileSync(tmpCharactersFile, 'utf-8')).find(c => c.name === 'ZeroHero');
      expect(saved).toMatchObject({ hp: 0, maxHp: 10, gold: 0 });
    });
  });

  it('gère les caractéristiques et leurs jets (égalité = réussi)', async () => {
    clientSocket.emit('claimCharacter', 'CaracHero');
    const player = await once('claimSuccess');
    expect(player.characteristics.map(c => c.name)).toEqual(['Force', 'Dextérité', 'Intelligence', 'Sagesse', 'Charisme']);

    clientSocket.emit('updateStats', {
      characteristics: [{ name: 'Force', value: 40 }, { name: 'Perception', value: 250 }, { name: '', value: 3 }]
    });
    const roll = async (random, name) => {
      const spy = vi.spyOn(Math, 'random').mockReturnValue(random);
      clientSocket.emit('rollCharacteristic', name);
      const data = await once('diceRolled');
      spy.mockRestore();
      return data;
    };
    expect(await roll(0.395, 'Force')).toMatchObject({ player: 'CaracHero', label: 'Force', total: 40, success: true, critical: false });
    expect(await roll(0.405, 'Force')).toMatchObject({ total: 41, success: false });
    expect(await roll(0.995, 'Perception')).toMatchObject({ total: 100, success: true });

    const saved = JSON.parse(fs.readFileSync(tmpCharactersFile, 'utf-8')).find(c => c.name === 'CaracHero');
    expect(saved.characteristics).toHaveLength(6);
    expect(saved.characteristics[0]).toEqual({ name: 'Force', value: 40 });
    expect(saved.characteristics[5]).toEqual({ name: 'Perception', value: 100 });
  });
});
