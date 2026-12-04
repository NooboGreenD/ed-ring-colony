import { freshEmpire, applyEmpire, TECH } from '../../../src/lib/colonialGalaxy.ts';
import { GALAXY, GALAXY_NEIGHBORS } from '../../../src/lib/colonialGalaxyMap.ts';
import { PIRATE_GROUPS } from '../../../src/lib/colonialExploration.ts';
import { EMPIRE_SKILLS } from '../../../src/lib/colonialEmpireSkills.ts';
import { POLITICAL_NODES } from '../../../src/lib/colonialPoliticsCatalog.ts';
import { MEGA_TYPES } from '../../../src/lib/colonialStateMegasCatalog.ts';
export const admiraltyUser = 'aaaaaaaa-1111-4111-8111-111111111111';
export function admiraltyFixture(user = admiraltyUser) {
  const camp = PIRATE_GROUPS.find((g) =>
    GALAXY_NEIGHBORS[g.systems[0]].some((id) => !GALAXY[id].special),
  ).systems[0];
  const home = GALAXY_NEIGHBORS[camp].find((id) => !GALAXY[id].special);
  const owned = new Set([home]);
  for (const s of GALAXY) if (s.id !== camp && !s.special && owned.size < 400) owned.add(s.id);
  const rows = GALAXY.map((s) => ({
    id: s.id,
    owner: owned.has(s.id) ? user : null,
    garrison: owned.has(s.id) ? 5 : 0,
    development: owned.has(s.id) ? 3 : 1,
    shieldUntil: 0,
    version: 1,
  }));
  let p = freshEmpire();
  p.xp = 100000;
  p.expansionPaused = true;
  for (const [k, v] of Object.entries(TECH)) p.tech[k] = v.max;
  p.skills = Object.fromEntries(Object.entries(EMPIRE_SKILLS).map(([k, v]) => [k, v.max]));
  for (const k in p.colony.stock) p.colony.stock[k] = 3000000;
  p = applyEmpire(
    p,
    {
      op: 'realmFound',
      capital: home,
      constitution: 'republic',
      identity: {
        name: 'Держава патруля',
        motto: '',
        color: '#83b8dd',
        crest: { shape: 'shield', division: 'cross', symbol: 'star', accent: '#dec591' },
      },
    },
    { user, sectors: rows, now: 1000 },
  ).profile;
  p.politics.learned = POLITICAL_NODES.map((n) => n.id);
  p.politics.seats = {
    citizens: 35,
    academy: 25,
    industry: 10,
    frontier: 10,
    navy: 10,
    commerce: 10,
  };
  p.politics.mandate = 100;
  p.politics.legitimacy = 80;
  p.outposts = { [home]: { extraction: 3, logistics: 3, science: 3, bastion: 3 } };
  p = applyEmpire(
    p,
    { op: 'megaBuild', sector: home, kind: 'admiralty' },
    { user, sectors: rows, now: 1000 },
  ).profile;
  const site = p.megaprojects.sites[home];
  site.ready = true;
  site.progress = MEGA_TYPES.admiralty.cycles;
  site.lastStatus = 'operational';
  p.colony.sites[0] = 'factory';
  p.colony.sites[1] = 'solar';
  p.colony.levels[1] = 5;
  p.tech.administration = 0;
  return { p, rows, home, camp, user };
}
export const navalCommand = (p, command, rows, user = admiraltyUser, now = 1000) =>
  applyEmpire(p, command, { user, sectors: rows, now, training: true }).profile;
