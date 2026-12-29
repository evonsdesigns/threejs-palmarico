import * as THREE from "three";
import type { BuildingType, GameSnapshot } from "../logic/game";
import { advanceShare, battleMonths, battleProgress, fightShare, type Battle } from "../logic/battles";
import { currentMonthIndex } from "../logic/edicts";
import { lifeRoll } from "../logic/households";

type Spot = { x: number; z: number };
export interface BattleGround {
  ground(x: number, z: number): number | null;
  routes(target: Spot & { index: number }, from: Spot, attackers: number, defenders: (number | null)[], reach: number): { attackers: Spot[][]; defenders: Spot[][] } | null;
  figure(citizenId: number, profession?: BuildingType, uniform?: THREE.Material): { model: THREE.Object3D; limbs: THREE.Object3D[] };
  /** Keeps a citizen who is fighting out of the street crowd. */
  dispatch(citizenId: number, building: number, seconds: number): void;
  hideout(): Spot | null;
  beach(x: number, z: number): { land: Spot; sea: Spot } | null;
}

interface Fighter {
  id: number;
  attacker: boolean;
  model: THREE.Object3D;
  limbs: THREE.Object3D[];
  path: Spot[];
  length: number;
  /** Who they shoot at. */
  foe: Fighter | null;
  flash: THREE.Mesh;
  tracer: THREE.Mesh;
  /** Point in the battle at which they are hit, if they are. */
  falls: number;
  delay: number;
}

const MONTH_SECONDS = 5;
/** Most figures drawn on a side; the rest of a large band goes unseen. */
const MAX_SIDE = 24;
const REACH = 80;
/** Marines may have a long way to go from the beach, and run it. */
const MARINE_REACH = 130;
const FIGHT_END = advanceShare + fightShare;
const RIFLE_HEIGHT = 1.65;

/**
 * Plays out the battle in the game's state: the attackers close in, both sides fire, some
 * fall, and the losers scatter. Everyone's place follows from how far the battle has run, so
 * it pauses, speeds up and reloads with the game and decides nothing itself.
 */
export class Battles {
  /** Called for each shot. */
  onShot: ((x: number, z: number) => void) | null = null;
  private readonly field: BattleGround;
  private shown: string | null = null;
  private readonly group = new THREE.Group();
  private fighters: Fighter[] = [];
  private craft: { model: THREE.Group; land: Spot; sea: Spot }[] = [];
  private readonly rifleStock = new THREE.BoxGeometry(0.08, 0.42, 0.12);
  private readonly rifleBarrel = new THREE.CylinderGeometry(0.025, 0.025, 0.62, 6);
  private readonly band = new THREE.CylinderGeometry(0.25, 0.25, 0.09, 12, 1, true);
  private readonly flashShape = new THREE.OctahedronGeometry(0.16);
  private readonly tracerShape = new THREE.BoxGeometry(0.035, 0.035, 1);
  private readonly wood = new THREE.MeshStandardMaterial({ color: 0x5a3c22, roughness: 0.9 });
  private readonly iron = new THREE.MeshStandardMaterial({ color: 0x3b3e41, metalness: 0.5, roughness: 0.5 });
  private readonly red = new THREE.MeshStandardMaterial({ color: 0xb2322b, side: THREE.DoubleSide });
  private readonly fire = new THREE.MeshBasicMaterial({ color: 0xffd36b });
  private readonly streak = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.75, depthWrite: false });
  private readonly hull = new THREE.MeshStandardMaterial({ color: 0x6d7674, roughness: 0.8 });
  private readonly marines = { us: new THREE.MeshStandardMaterial({ color: 0x6f7046 }), ussr: new THREE.MeshStandardMaterial({ color: 0x9a8656 }) };

  constructor(scene: THREE.Scene, field: BattleGround) {
    this.field = field;
    scene.add(this.group);
  }

  clear() {
    this.group.clear();
    this.fighters = [];
    this.craft = [];
    this.shown = null;
  }

  update(state: GameSnapshot, monthFraction: number) {
    const { battle } = state;
    if (!battle) { if (this.shown) this.clear(); return; }
    const key = `${battle.kind}-${battle.startedAt}-${battle.buildingId}`;
    if (this.shown !== key) {
      this.clear();
      this.shown = key;
      this.muster(battle, state);
    }
    const progress = battleProgress(battle, currentMonthIndex(state), monthFraction);
    for (const fighter of this.fighters) this.place(fighter, battle, progress);
    for (const fighter of this.fighters) this.shoot(fighter, progress);
    for (const boat of this.craft) {
      // In at speed, then drawn up on the sand; gone again if the marines are beaten.
      const out = Math.max(0, 1 - progress / 0.1, battle.attackersWin ? 0 : (progress - 0.94) / 0.06);
      boat.model.position.set(boat.sea.x + (boat.sea.x - boat.land.x) * out * 2, 0.15, boat.sea.z + (boat.sea.z - boat.land.z) * out * 2);
    }
    if (state.employmentMode === "individual") for (const fighter of this.fighters) {
      const workplace = fighter.id > 0 ? state.citizenWorkplaces[fighter.id] : null;
      const index = workplace == null ? -1 : state.placed.findIndex((building) => building.id === workplace);
      if (index >= 0) this.field.dispatch(fighter.id, index, 0.5);
    }
  }

  /** Where everyone in the fight is, for checks. */
  positions() {
    return this.fighters.map(({ id, attacker, model }) => ({ id, attacker, x: model.position.x, y: model.position.y, z: model.position.z, shown: model.visible, down: model.rotation.x < -1 }));
  }

  private muster(battle: Battle, state: GameSnapshot) {
    const indices = new Map(state.placed.map((building, index) => [building.id, index]));
    const postOf = (id: number) => {
      const workplace = id > 0 ? state.citizenWorkplaces[id] : null;
      return workplace == null ? null : indices.get(workplace) ?? null;
    };
    // The fallen are always among those drawn.
    const fallen = new Set(battle.fallen);
    const drawn = (side: number[]) => [...side].sort((a, b) => Number(fallen.has(b)) - Number(fallen.has(a))).slice(0, MAX_SIDE);
    const attackers = drawn(battle.attackers);
    const defenders = drawn(battle.defenders);
    const beach = battle.kind === "invasion" ? this.field.beach(battle.x, battle.z) : null;
    const barracks = battle.kind === "coup" ? postOf(battle.attackers[0]) : null;
    const camp = battle.kind === "raid" || battle.kind === "overthrow" ? this.field.hideout() : null;
    const from = beach?.land ?? (barracks === null ? null : state.placed[barracks]) ?? camp;
    const target = { x: battle.x, z: battle.z, index: indices.get(battle.buildingId) ?? -1 };
    const posts = defenders.map(postOf);
    const reach = battle.kind === "invasion" ? MARINE_REACH : REACH;
    // Should there be no way from there, they come from whichever side is open.
    const approaches = [from, ...Array.from({ length: 8 }, (_, side) => ({ x: battle.x + Math.sin(side * Math.PI / 4) * 60, z: battle.z + Math.cos(side * Math.PI / 4) * 60 }))];
    const routes = approaches.reduce<ReturnType<BattleGround["routes"]>>((found, spot) => found ?? (spot && this.field.routes(target, spot, attackers.length, posts, reach)), null);
    if (!routes) return;
    const enlist = (ids: number[], paths: Spot[][], attacker: boolean) => ids.slice(0, paths.length).map((id, index) => {
      const post = postOf(id);
      const { model, limbs } = id < 0 ? this.field.figure(-id * 3, undefined, this.marines[battle.power ?? "us"])
        : this.field.figure(id, post === null ? undefined : state.placed[post].type);
      if (attacker && id > 0) {
        const band = new THREE.Mesh(this.band, this.red);
        band.position.y = 1.66;
        model.add(band);
      }
      const rifle = new THREE.Group();
      const stock = new THREE.Mesh(this.rifleStock, this.wood);
      stock.position.y = -0.5;
      const barrel = new THREE.Mesh(this.rifleBarrel, this.iron);
      barrel.position.y = -0.98;
      rifle.add(stock, barrel);
      rifle.traverse((part) => { part.castShadow = true; });
      limbs[3].add(rifle);
      const flash = new THREE.Mesh(this.flashShape, this.fire);
      const tracer = new THREE.Mesh(this.tracerShape, this.streak);
      flash.visible = tracer.visible = false;
      this.group.add(model, flash, tracer);
      const path = paths[index];
      const chance = lifeRoll(battle.startedAt, Math.abs(id), 731);
      return {
        id, attacker, model, limbs, path, foe: null, flash, tracer, delay: chance * 0.08,
        length: path.reduce((sum, point, i) => i ? sum + Math.hypot(point.x - path[i - 1].x, point.z - path[i - 1].z) : 0, 0),
        falls: fallen.has(id) ? advanceShare + fightShare * (0.2 + 0.75 * chance) : Infinity,
      } satisfies Fighter as Fighter;
    });
    const attack = enlist(attackers, routes.attackers, true);
    const defence = enlist(defenders, routes.defenders, false);
    attack.forEach((fighter, index) => { fighter.foe = defence[index % defence.length] ?? null; });
    defence.forEach((fighter, index) => { fighter.foe = attack[index % attack.length] ?? null; });
    this.fighters = [...attack, ...defence];
    if (beach) this.land(beach, Math.max(1, Math.ceil(attack.length / 12)));
  }

  private land(beach: { land: Spot; sea: Spot }, count: number) {
    const angle = Math.atan2(beach.land.x - beach.sea.x, beach.land.z - beach.sea.z);
    for (let index = 0; index < count; index++) {
      const aside = (index - (count - 1) / 2) * 7;
      const shift = (point: Spot) => ({ x: point.x + Math.cos(angle) * aside, z: point.z - Math.sin(angle) * aside });
      const model = new THREE.Group();
      const slab = (width: number, height: number, depth: number, x: number, y: number, z: number, tilt = 0) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), this.hull);
        mesh.position.set(x, y, z);
        mesh.rotation.x = tilt;
        mesh.castShadow = mesh.receiveShadow = true;
        model.add(mesh);
      };
      slab(4, 0.4, 9, 0, 0, 0);
      slab(0.3, 1.8, 9, -2, 0.8, 0);
      slab(0.3, 1.8, 9, 2, 0.8, 0);
      slab(4, 1.8, 0.3, 0, 0.8, -4.4);
      slab(1.6, 1.4, 1.4, 0, 1.6, -3.5);
      // The bow ramp, let down on the sand.
      slab(3.8, 0.2, 3, 0, 0.1, 5.8, 0.12);
      model.rotation.y = angle;
      this.group.add(model);
      this.craft.push({ model, land: shift(beach.land), sea: shift(beach.sea) });
    }
  }

  private place(fighter: Fighter, battle: Battle, progress: number) {
    const { model, limbs, path, delay } = fighter;
    const loser = fighter.attacker !== battle.attackersWin;
    const down = progress >= fighter.falls;
    // Raiders make off with their loot; beaten attackers run for it; defenders hold their ground.
    const leaves = fighter.attacker && (loser || battle.kind === "raid");
    const arrive = advanceShare - 0.09 + delay;
    const landed = battle.kind === "invasion" ? 0.1 + delay * 0.4 : delay * 0.3;
    const way = progress < arrive ? Math.max(0, (progress - landed) / (arrive - landed))
      : leaves && !down ? 1 - Math.max(0, (progress - FIGHT_END - delay * 0.3) / (1 - FIGHT_END) * 0.55) : 1;
    model.visible = progress >= landed;
    let left = way * fighter.length;
    let at = path[0];
    let heading: number | null = null;
    for (let index = 1; index < path.length; index++) {
      const step = Math.hypot(path[index].x - path[index - 1].x, path[index].z - path[index - 1].z);
      const share = Math.min(1, left / step);
      at = { x: path[index - 1].x + (path[index].x - path[index - 1].x) * share, z: path[index - 1].z + (path[index].z - path[index - 1].z) * share };
      heading = Math.atan2(path[index].x - path[index - 1].x, path[index].z - path[index - 1].z);
      left -= step;
      if (left <= 0) break;
    }
    const running = !down && way > 0 && way < 1;
    const fleeing = running && progress > FIGHT_END;
    model.position.set(at.x, this.field.ground(at.x, at.z) ?? 0, at.z);
    const foe = fighter.foe?.model.position;
    model.rotation.set(0, running && heading !== null ? heading + (fleeing ? Math.PI : 0) : foe ? Math.atan2(foe.x - at.x, foe.z - at.z) : heading ?? 0, 0, "YXZ");
    const stride = way * fighter.length * 2;
    const aiming = !running && progress >= advanceShare - 0.02 && progress < FIGHT_END;
    const cheering = !running && progress >= FIGHT_END && !loser;
    limbs.forEach((limb, index) => {
      limb.rotation.x = running ? Math.sin(stride + (index % 2 ? Math.PI : 0) + (index >= 2 ? Math.PI : 0)) * (index === 3 ? 0.25 : 0.7) - (index === 3 ? 0.8 : 0)
        : aiming && index >= 2 ? -Math.PI / 2
        : cheering && index === 3 ? -2.7 + Math.sin(progress * battleMonths * MONTH_SECONDS * 6 + delay * 80) * 0.25 : 0;
      limb.rotation.z = aiming && index === 2 ? 0.45 : 0;
    });
    if (down) {
      // Falls backwards over about half a second.
      const fall = Math.min(1, (progress - fighter.falls) * battleMonths * MONTH_SECONDS / 0.5);
      model.rotation.x = -fall * Math.PI / 2;
      model.position.y += fall * 0.25;
      limbs.forEach((limb, index) => { limb.rotation.x = index === 2 ? -0.6 * fall : 0; });
    }
  }

  /** A shot every second or two while the fight lasts, each a flash and a streak. */
  private shoot(fighter: Fighter, progress: number) {
    const seconds = progress * battleMonths * MONTH_SECONDS;
    const period = 1.1 + fighter.delay * 12;
    const firing = progress >= advanceShare && progress < Math.min(FIGHT_END, fighter.falls) && fighter.foe !== null
      && (seconds + fighter.delay * 50) % period < 0.1;
    if (firing && !fighter.flash.visible) this.onShot?.(fighter.model.position.x, fighter.model.position.z);
    fighter.flash.visible = fighter.tracer.visible = firing;
    if (!firing) return;
    const aim = fighter.foe!.model.position;
    const { position, rotation } = fighter.model;
    const scale = fighter.model.scale.x;
    const muzzle = new THREE.Vector3(
      position.x + (Math.sin(rotation.y) * 1.3 + Math.cos(rotation.y) * 0.31) * scale, position.y + RIFLE_HEIGHT * scale / 1.3,
      position.z + (Math.cos(rotation.y) * 1.3 - Math.sin(rotation.y) * 0.31) * scale);
    // Most shots go a little wide.
    const wide = Math.sin(Math.floor((seconds + fighter.delay * 50) / period) * 7.3 + fighter.id) * 0.9;
    const mark = new THREE.Vector3(aim.x + Math.cos(rotation.y) * wide, aim.y + 1.3, aim.z - Math.sin(rotation.y) * wide);
    fighter.flash.position.copy(muzzle);
    fighter.tracer.position.copy(muzzle).lerp(mark, 0.5);
    fighter.tracer.lookAt(mark);
    fighter.tracer.scale.z = muzzle.distanceTo(mark);
  }
}
