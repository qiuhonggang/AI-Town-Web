// Deterministic model replies exercise the same entry point as the browser without a provider.
import { test, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = mkdtempSync(join(tmpdir(), 'mossbrook-'));
after(() => rmSync(out, { recursive: true, force: true }));
writeFileSync(join(out, 'package.json'), '{"type":"commonjs"}');
execFileSync('tsc', ['--ignoreConfig', '--skipLibCheck', '--strict', '--target', 'es2022',
  '--module', 'commonjs', '--outDir', out, 'src/simulation.ts'], {stdio: 'inherit'});
const load = createRequire(join(out, 'package.json'));
const { createSimulation } = load('./simulation.js');
const { worldHour } = load('./contracts.js');
const { harvestMultiplier } = load('./miracles.js');
const { communityOf, settlementTarget } = load('./settlements.js');

function create(save) {
  const sim = createSimulation(save && JSON.parse(JSON.stringify(save)));
  sim.setModelDriven(true);
  return sim;
}
const residents = sim => sim.world.actors.filter(a => a.kind === 'resident');
const person = (sim, id) => residents(sim).find(a => a.id === id);
const advance = (sim, duration) => { for (let n = 0; n < duration; n++) sim.step(1); };
function tickets(sim) {
  const result = new Map();
  for (let t = sim.nextDecision(); t; t = sim.nextDecision()) {
    assert(!result.has(t.id));
    result.set(t.id, t);
  }
  return result;
}
function decide(sim, id, action, pending = tickets(sim)) {
  for (const other of pending.values()) if (other.id !== id) sim.releaseDecision(other.id, other.token);
  const ticket = pending.get(id);
  assert(ticket?.context.actions.includes(action), id + ' cannot ' + action);
  assert(sim.applyDecision(id, ticket.token, { action, reason: '根据眼前的情况做出决定。' }));
  return ticket.context;
}

test('founders have separate identities, needs, skills, beliefs and decisions', () => {
  const save = create().snapshot();
  for (const a of save.world.actors) delete a.life;
  delete save.world.lineage;
  delete save.world.communities;
  delete save.world.miracles;
  save.world.day = 9;
  const sim = create(save);
  assert.equal(sim.world.day, 9);
  const batch = tickets(sim);
  assert.equal(batch.size, 28);
  assert.equal(new Set([...batch.values()].map(t => t.context.life)).size, 28);
  for (const a of residents(sim)) {
    const {life} = a;
    assert(life.traits.length >= 3 && life.traits.length <= 5 && life.values);
    assert(!life.partnerId && life.householdId && life.emotion && life.belief.interpretation);
    assert(life.age < life.lifespan && Object.keys(life.relationships).length > 0);
    const context = batch.get(a.id).context;
    assert.deepEqual(context.socialNeeds, life.needs);
    assert(context.health && context.skills && context.knowledge && context.settlement);
  }
});

function pickingUp() {
  const sim = create();
  const start = sim.world.food;
  assert(sim.usePower('food', {x: 2, z: 6.5}).ok);
  const marker = sim.world.miracles[0];
  assert.equal(sim.world.food, start);
  assert.deepEqual(marker.seenBy, []);
  sim.step(.2);
  const batch = tickets(sim);
  const remote = [...batch.values()].find(t => t.context.settlement === '松岭部');
  assert(!remote.context.actions.includes('collect'));
  assert(!marker.seenBy.includes(remote.id));
  assert(!sim.applyDecision(remote.id, remote.token, {action:'collect', reason:'没有发现这篮食物。'}));
  decide(sim, 'aster', 'collect', batch);
  advance(sim, 4);
  assert.equal(person(sim, 'aster').carrying?.food, 8);
  assert.equal(marker.loot.food, 12);
  assert.equal(sim.world.food, start);
  return sim;
}

test('food stays on the ground or in the pack until the resident actually arrives home', () => {
  const sim = create(pickingUp().snapshot());
  const start = sim.world.food;
  assert.equal(person(sim, 'aster').carrying?.food, 8);
  advance(sim, 9);
  assert.equal(sim.world.food, start + 8);
  assert.equal(person(sim, 'aster').carrying, undefined);
  assert.equal(sim.world.miracles[0].loot.food, 12);
});

test('interruptions drop the pack exactly once, including after resurrection and reload', () => {
  const sim = pickingUp();
  const a = person(sim, 'aster');
  const start = sim.world.food;
  a.life.age = a.life.lifespan;
  sim.step(.1);
  const restored = create(sim.snapshot());
  assert(!person(restored, 'aster'));
  assert.equal(restored.world.miracles.reduce((n, m) => n + (m.loot?.food ?? 0), 0), 20);
  assert(restored.usePower('revive', { x:a.x, z:a.z }).ok);
  assert(!person(restored, 'aster').carrying);
  assert.equal(restored.world.food, start);
  assert.equal(residents(create(restored.snapshot())).length, 28);
});

test('two independent agreements for a household and two more for a child', () => {
  const sim = create();
  const a = person(sim,'aster'), b = person(sim,'moss');
  Object.assign(a, {x:21, z:15});
  Object.assign(b, {x:21.5, z:15});
  a.life.relationships[b.id] = b.life.relationships[a.id] = 79;
  for (const action of ['family', 'child']) {
    const proposal = decide(sim,a.id,action);
    assert.equal(proposal.contacts[action], b.name);
    advance(sim, 8);
    if (action === 'family') assert(!a.life.partnerId);
    assert.equal(sim.world.lineage.expecting.length, 0);
    assert.equal(sim.world.lineage.offers[0].toId, b.id);
    assert.equal(decide(sim,b.id,action).proposal,action);
    advance(sim, 8);
    assert.equal(a.life.partnerId,b.id);
    assert.equal(a.life.householdId,b.life.householdId);
    if (action === 'family') assert(sim.usePower('fertility', a).ok);
  }
  const saved = sim.snapshot();
  const due = saved.world.lineage.expecting[0];
  const now = worldHour(saved.world.day,saved.world.hour);
  assert(due.due - now <= 24);
  due.due = now + .1;
  const next = create(saved);
  next.step(1.5);
  assert.equal(residents(next).length, 29);
  const kid = residents(next).find(x => x.life.parentIds.includes(a.id));
  assert.equal(kid.life.householdId, a.life.householdId);
  for (const parent of [a,b]) assert(person(next,parent.id).life.childrenIds.includes(kid.id));
  const ticket = tickets(next).get(kid.id);
  assert.equal(ticket.context.age, 0);
  assert(!ticket.context.actions.some(action => ['family','child','settle','build'].includes(action)));
  assert.equal(residents(create(next.snapshot())).length, 29);
});

test('settlement founding requires knowledge, travel and supplies, and survives reload', () => {
  const sim = create(), w = sim.world;
  const actor = person(sim,'aster');
  assert(!settlementTarget(w,actor));
  w.civilization.era = 'village';
  w.civilization.knowledge = 56;
  w.tribes[0].knowledge = 56;
  w.tribes[0].era = 'village';
  w.wood = 80;
  w.food = 95;
  decide(sim,actor.id,'settle');
  assert.equal(w.communities.length,0);
  for (let n = 0; n < 115 && actor.action; n++) sim.step(1);
  const site = communityOf(w, actor);
  assert(site?.founderId === actor.id);
  assert(site.food > 0 && w.food < 95);
  const restored = create(sim.snapshot());
  assert.equal(tickets(restored).get(actor.id).context.settlement,site.name);
});

test('fields stay local and blizzards affect travel, food production and snowpack', () => {
  const sim = create();
  const a = person(sim,'aster');
  assert(sim.usePower('harvest', a).ok);
  assert(harvestMultiplier(sim.world,a) > 1);
  assert.equal(harvestMultiplier(sim.world,{x:80,z:80}),1);
  sim.intervene('blizzard');
  advance(sim,14);
  assert(sim.world.climate.snowpack > 4);
  assert(sim.world.climate.visibility < 25);
  const decision = tickets(sim).get(a.id);
  assert(!decision.context.actions.includes('fish') && !decision.context.actions.includes('farm'));
  assert.equal(create(sim.snapshot()).world.weather,'blizzard');
});
