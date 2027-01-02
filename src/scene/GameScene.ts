import * as THREE from "three";
import { MapControls } from "three/examples/jsm/controls/MapControls.js";
import { TerrainMesh } from "../map/TerrainMesh";
import { frontDirection, Terrain, usualCover } from "../logic/terrain";
import { islandSizeOf, islandSizeTiles, parseSetup, resolvedShape, setupRules, stabilityDetails, startingMoney } from "../logic/setup";
import { writePendingLoad } from "../logic/save-storage";
import { defaultRules } from "../logic/rules";
import { parseLeader } from "../logic/leader";
import { createMapTerrain, mapDefinitions } from "../logic/maps";
import { customIsland, launch, prepareResume } from "./launch";
import { landAnchor, terrainOf } from "../logic/custom-island";
import { climateAt, tradeWind, windForSeed, type Climate } from "../logic/climate";
import { coverageRings, overlayColor, overlayScore } from "../logic/overlays";
import { bestExportCrop, cropGrowthStage, cropTileScore, fishingQuality, maturedSaplings, mineralDeposit, oreTileScore, saplingsOf, soilSuitability, timberRadius, type SiteSurvey, type TileSample } from "../logic/resources";
import { setUpgradeAdditions, upgradeKey } from "./models/upgrade-additions";
import { farmCrops } from "../logic/game";
import ResourceManager from "../utils/ResourceManager";
import { buildingCost, buildingFootprint, buildingGap, buildings, placementConflict, BuildingDefinition, BuildingType, game, GameState, PlacedBuilding, starterBuildings, starterDock, starterFarmCount, starterOffices } from "../logic/game";
import { continuousTiles, footprintAt, footprintCenter, footprintIntersectsCircle, footprintsCrowd, footprintsOverlap, GRID_TILE_SIZE, GridFootprint, type GridTile, Rotation, rotatedTiles, tileKey } from "../logic/grid";
import { createKit } from "./models/kit";
import { buildCropField, CropTile } from "./models/crop-field";
import { floatAt } from "./models/kit";
import { WaterScene } from "./water";
import { createCamera } from "./camera";
import { SkySunController } from "./SkySunController";
import { createMapControls, SmoothZoom } from "./controls";
import { createBuilding } from "./buildings";
import { weatherBuilding } from "./grit";
import { ShipLamps } from "./lamps";
import { Shaders } from "./shaders";
import { createFreighter } from "./freighter-model";
import { createLiner, createYacht } from "./passenger-ship-models";
import { createAirliner } from "./models/airliner";
import { Residents } from "./residents";
import { createRoadMaterial, roadSurfaceGeometry } from "./road-surface";
import { InteriorOccupants } from "./interior-occupants";
import { bake } from "./bake";
import { Crowd, crowdLayer } from "./crowd";
import { BuildingBatches } from "./building-batches";
import { CloseUp, type CloseUpSubject, type CloseUpView } from "./close-up";
import { ThoughtBubbles } from "./thought-bubbles";
import { TreeMarks } from "./tree-marks";
import { createTreeGrove, scatterTrees, treeKindForTerrain, type TreePosition } from "./palms";
import { daylightAt } from "./daylight";
import { BuildingLights } from "./building-lights";
import { buildingOccupants } from "../logic/building-occupants";
import type { WorldBuilding } from "../logic/game";
import { parseWorldSave, type WorldSave } from "../logic/world-save";
import { Gunboats } from "./gunboats";
import { isPlant } from "../logic/landscaping";
import { clearable, shacksMakingWay, constructionPhase, structureFraction } from "../logic/construction";
import { createCondemnedMark, animateConstruction, createConstructionSite, setConstructionProgress } from "./construction-site";
import { WorkLights } from "./work-lights";
import { GroundTiles } from "./ground-tiles";
import { ShipLoading } from "./ship-loading";
import { mealsProduced } from "../logic/food";
import { DockStock, harvestCrates } from "./dock-stock";
import { Carts } from "./carts";
import { Freighters } from "./ships";
import { Smoke } from "./smoke";
import { graphicsPresets, loadGraphicsQuality, type GraphicsQuality } from "./graphics";
import { CargoPlanes } from "./planes";
import { Battles } from "./battles";
import { sound } from "../sound/game-sound";
import { closeness, type Surroundings } from "../sound/cues";
import { setStormDamage, WeatherEffects } from "./weather-effects";
import { RebelCamp } from "./rebel-camp";
import { TouristWalkers } from "./tourist-walkers";
import { createOreOutcrops } from "./ore-outcrops";
import { currentMonthIndex } from "../logic/edicts";
import { veinAt } from "../logic/ore-veins";

const FARM_FIELD_REACH = 2;

/** A tall flagpole marking an allied base: stripes for the U.S., plain red for the Soviets. */
function allyFlag(ally: "us" | "ussr", width: number, depth: number) {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 9, 8), new THREE.MeshStandardMaterial({ color: 0xd9d9d9 }));
  pole.position.y = 4.5;
  group.add(pole);
  const cloth = new THREE.Group();
  if (ally === "us") {
    for (let stripe = 0; stripe < 5; stripe++) {
      const band = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.3), new THREE.MeshStandardMaterial({ color: stripe % 2 ? 0xffffff : 0xb22234, side: THREE.DoubleSide }));
      band.position.set(1.2, -stripe * 0.3, 0);
      cloth.add(band);
    }
    const canton = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.9), new THREE.MeshStandardMaterial({ color: 0x3c3b6e, side: THREE.DoubleSide }));
    canton.position.set(0.5, -0.3, 0.01);
    cloth.add(canton);
  } else {
    const red = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshStandardMaterial({ color: 0xcc0000, side: THREE.DoubleSide }));
    red.position.set(1.2, -0.6, 0);
    cloth.add(red);
  }
  cloth.position.y = 8.8;
  group.add(cloth);
  group.position.set(width / 2 - 1, 0, depth / 2 - 1);
  return group;
}
/** Treasury for islands started by the dev server (showcase and ?normal-start). */
const devStartingMoney = 100000;
const FARM_FIELD_TILES = 24;
/** Bubbles show once the view reaches no farther than this either side of its middle. */
const bubbleView = 34;

type Sapling = { at: TreePosition; slot: number };

class GameScene {
  private static _instance = new GameScene();
  public static get instance() { return this._instance; }

  private readonly scene = new THREE.Scene();
  private readonly buildingLights = new BuildingLights(this.scene);
  private readonly shipLamps = new ShipLamps(this.scene);
  private readonly workLights = new WorkLights(this.scene);
  private readonly interiors = new InteriorOccupants(this.scene);
  private readonly renderer = (() => {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    // Construction sites reveal their structure from the ground up with a clipping plane.
    renderer.localClippingEnabled = true;
    return renderer;
  })();
  private readonly camera = createCamera();
  private readonly shaders = new Shaders(this.renderer, this.camera, this.scene);
  private readonly controls: MapControls;
  private readonly smoothZoom: SmoothZoom;
  private readonly sky: SkySunController;
  private readonly ambientLight = new THREE.HemisphereLight(0xfff2d5, 0x4c6650, 1.5);
  private readonly clearSun = new THREE.Color(0xfff0d6);
  private readonly harshSun = new THREE.Color(0xffe2b0);
  private readonly greenLand = new THREE.Color(0xffffff);
  private readonly parchedLand = new THREE.Color(0xffd48c);
  private readonly dayAmbient = new THREE.Color(0xe9ebe6);
  private readonly nightAmbient = new THREE.Color(0x9caec9);
  private readonly dayGround = new THREE.Color(0x62594a);
  private readonly nightGround = new THREE.Color(0x536273);
  /** New-game choices from the page URL (seed, difficulty, population, stability, sandbox). */
  private readonly setup = parseSetup(new URLSearchParams(typeof window === "undefined" ? "" : window.location.search));
  private readonly map = mapDefinitions[launch.map];
  private readonly custom = customIsland();
  private readonly terrain = this.custom ? terrainOf(this.custom) : launch.map !== "palmarico" ? createMapTerrain(launch.map, this.setup.seed, this.setup.minerals) : Terrain.generate(this.setup.seed, islandSizeTiles[this.setup.size], { style: this.setup.terrain, minerals: this.setup.minerals, vegetation: this.setup.vegetation, water: this.setup.water, shape: resolvedShape(this.setup) });
  private terrainMesh!: TerrainMesh;
  private water!: WaterScene;
  private readonly raycaster = new THREE.Raycaster();
  private readonly clock = new THREE.Clock();
  private ghost: THREE.Group | null = null;
  private readonly footprintOutline = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x8be4b0, depthWrite: false, transparent: true, opacity: 0.8 }),
  );
  private ghostType: BuildingType | null = null;
  private ghostCrop: string | null = null;
  private ghostRotation: Rotation = 0;
  private lastPointer: { clientX: number; clientY: number } | null = null;
  private lastSurveyKey = "";
  /** What the placement preview was last drawn for. */
  private placementLook = "";
  private placementState: ReturnType<typeof game.getSnapshot> | null = null;
  /** The report on the site under the pointer, drawn up a few times a second while the pointer moves. */
  private pendingSurvey: (() => void) | null = null;
  private surveyElapsed = 0;
  /** Island-wide info overlay, one tile every two, rebuilt when the overlay or buildings change. */
  private readonly infoOverlay = new GroundTiles((x, z) => this.terrainHeight(x, z), 0.42);
  private infoOverlayKey: unknown[] = [];
  /** Red/yellow/green squares showing land quality around a farm or mine being placed. */
  private readonly qualityTiles = new GroundTiles((x, z) => this.terrainHeight(x, z), 0.45);
  /** Each farm's field, and what it was drawn from. */
  private readonly cropFields = new Map<number, { look: string; field: THREE.Group }>();
  private fieldTiles = new Set<string>();
  private lastFieldLayout: string | null = null;
  private lastFieldStages = "";
  /** Trees standing in each farm's fields, nearest the farmhouse first. */
  private readonly fieldTrees = new Map<number, THREE.Vector2[]>();
  /** Something grew or fell: the fields are laid out afresh before the next frame. */
  private fieldsChanged = false;
  private readonly crowd = new Crowd(this.scene);
  private readonly bubbles = new ThoughtBubbles();
  private bubblesWaited = 0;
  private readonly closeUp = new CloseUp(this.renderer, this.scene);
  private readonly treeMarks = new TreeMarks(this.scene);
  private lastMonth = -1;
  private oreOutcrops: THREE.InstancedMesh | null = null;
  private lastOutcropLayout: string | null = null;
  private placement: THREE.Vector3 | null = null;
  private readonly trees: THREE.Vector2[] = [];
  private readonly treeSlots = new WeakMap<THREE.Vector2, { instance: number; tileX: number; tileZ: number }>();
  private readonly treeDescriptions = new WeakMap<THREE.Vector2, TreePosition>();
  private treeGrove: ReturnType<typeof createTreeGrove> | null = null;
  private readonly placedModels: THREE.Group[] = [];
  private readonly batches = new BuildingBatches(this.scene);
  private batchesStale = true;
  private lastModelPlaced: WorldBuilding[] | null = null;
  private readonly residents = new Residents(this.scene, (x, z) => this.terrainHeight(x, z), this.trees, (index) => this.placedModels[index]);
  private readonly carts = new Carts(this.scene, (x, z) => this.terrainHeight(x, z), (from, to) => this.residents.routeBetween(from, to),
    (citizenId, office, seconds) => this.residents.holdInside(citizenId, office, seconds), (x, z) => this.residents.isRoad(x, z),
    (citizenId, profession) => this.residents.createHauler(citizenId, profession));
  private readonly dockStock = new DockStock(this.scene);
  // Ships keep to water deep enough for their hull; beyond the map edge it is all open sea.
  private readonly freighters = new Freighters(this.scene, (x, z) => this.terrain.heightAt(x, z) ?? -10, this.terrain.worldSize / 2);
  private readonly gunboats = new Gunboats(this.scene, (x, z) => this.terrain.heightAt(x, z) ?? -10, this.terrain.worldSize / 2, (ahead) => this.freighters.positionsAt(ahead));
  private readonly shipLoading = new ShipLoading(this.scene, {
    ground: (x, z) => this.terrainHeight(x, z),
    route: (from, to) => this.residents.routeBetween(from, to),
    dispatch: (citizenId, office, seconds) => this.residents.holdInside(citizenId, office, seconds),
    figure: (citizenId, profession) => this.residents.createHauler(citizenId, profession),
    modelAt: (index) => this.placedModels[index],
    visit: (dockId) => this.freighters.visit(dockId),
    cargo: (dockId, ship) => this.dockStock.cargoFor(dockId, ship, this.freighters.callersAt(dockId).find((caller) => caller.ship === ship)?.loaded ?? 1),
    busy: () => this.carts.haulers,
  });
  private readonly smoke = new Smoke(this.scene);
  private readonly cargoPlanes = new CargoPlanes(this.scene);
  private readonly touristWalkers = new TouristWalkers(this.scene, (x, z) => this.terrainHeight(x, z), (from, to) => this.residents.routeBetween(from, to),
    (gatewayId) => this.freighters.passengersDue(gatewayId));
  private readonly rebelCamp = new RebelCamp(this.scene, () => this.findHideout());
  private readonly weatherEffects = new WeatherEffects(this.scene);
  private readonly battles = new Battles(this.scene, {
    ground: (x, z) => this.terrainHeight(x, z),
    routes: (...args) => this.residents.battleRoutes(...args),
    figure: (citizenId, profession, uniform) => this.residents.createHauler(citizenId, profession, uniform),
    dispatch: (citizenId, building, seconds) => this.residents.holdInside(citizenId, building, seconds),
    hideout: () => this.findHideout(),
    beach: (x, z) => this.findBeach(x, z),
  });
  private pointerDown: { x: number; y: number } | null = null;
  private roadStroke = false;
  /** Whether the stroke has left the tile it began on: a click alone lays no road. */
  private roadDragged = false;
  private removingRoads = false;
  private lastRoadTile: GridTile | null = null;
  private roadSurface: THREE.Mesh | null = null;
  private readonly roadMaterial = createRoadMaterial();
  /** The ground moved, so the paving on it has to be laid again. */
  private roadsStale = false;
  private ready = false;
  private settlementReady = false;
  private syncingShacks = false;
  private dayElapsed = 0;
  private shadowElapsed = 0;
  private restoring = false;
  /** Sites whose trees the crew has already felled. */
  private readonly clearedSites = new Set<number>();

  public createSave(): WorldSave {
    if (!this.ready) throw new Error("Wait until the island has finished loading before saving.");
    const state = game.getSnapshot();
    this.residents.sync(state);
    return parseWorldSave({
      version: 25, savedAt: new Date().toISOString(), game: game.createSave(), terrain: this.terrain.createSave(),
      trees: this.trees.map((tree) => {
        const description = this.treeDescriptions.get(tree);
        if (!description) throw new Error("A tree has no saved appearance.");
        return { ...description, ...(this.residents.markedTrees.has(tree) ? { marked: true as const } : {}) };
      }),
      saplings: [...this.saplings].flatMap(([camp, young]) => young.map(({ at }) => ({ camp, ...at }))),
      residents: this.residents.createSave(state),
      view: {
        dayElapsed: this.dayElapsed,
        camera: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
        target: { x: this.controls.target.x, y: this.controls.target.y, z: this.controls.target.z },
        zoom: this.camera.zoom, grid: this.terrainMesh.grid,
      },
    });
  }

  /**
   * Loads a save, or, when it is on a different-sized island, parks it and reloads the
   * page at that size so it opens there. Returns false when a reload is under way.
   */
  public async restoreOrReload(value: unknown): Promise<boolean> {
    const save = parseWorldSave(value);
    if (save.terrain.size === this.terrain.size) {
      this.restoreSave(save);
      return true;
    }
    const size = islandSizeOf(save.terrain.size);
    if (!size) throw new Error("This save uses an unsupported island size.");
    await writePendingLoad(save);
    const url = new URL(window.location.href);
    // Any generated island of the right size will do: the save brings its own land.
    url.searchParams.delete("scenario");
    url.searchParams.delete("map");
    url.searchParams.delete("custom");
    url.searchParams.set("normal-start", "");
    url.searchParams.set("size", size);
    window.location.assign(url.href);
    return false;
  }

  public restoreSave(value: unknown) {
    if (!this.ready) throw new Error("Wait until the island has finished loading before loading a save.");
    const save = parseWorldSave(value);
    if (save.terrain.size !== this.terrain.size) throw new Error("This save uses an unsupported island size.");
    if (save.view.zoom < this.controls.minZoom || save.view.zoom > this.controls.maxZoom) throw new Error("Saved camera zoom is outside the supported range.");
    // Validate derived state and prepare replacement models before touching the current island.
    const restored = new GameState();
    restored.restoreSave(save.game);
    const terrain = new Terrain(save.terrain.size);
    terrain.restoreSave(save.terrain);
    const models = save.game.state.placed.map((building, index) => {
      const definition = buildings.find((item) => item.id === building.type)!;
      const site = terrain.evaluate(buildingFootprint(building), building.rotation ?? 0, !!definition.coastal);
      return this.makePlacedModel(index, building, new THREE.Vector3(building.x, site.height, building.z));
    });
    const grove = createTreeGrove([...save.trees, ...save.saplings]);
    this.finishRoadStroke();
    this.restoring = true;
    try {
      for (const model of this.placedModels) {
        this.scene.remove(model);
        this.buildingLights.remove(model);
        this.disposeBuilding(model);
      }
      if (this.treeGrove) {
        this.scene.remove(this.treeGrove.group);
        this.disposeBuilding(this.treeGrove.group);
      }
      if (this.ghost) {
        this.scene.remove(this.ghost);
        this.disposeBuilding(this.ghost);
        this.ghost = null;
      }
      this.ghostType = null;
      this.ghostCrop = null;
      this.placement = null;
      this.footprintOutline.visible = false;
      this.placedModels.splice(0, this.placedModels.length, ...models);
      this.batchesStale = true;
      this.trees.length = 0;
      this.residents.markedTrees.clear();
      save.trees.forEach(({ marked, ...description }, instance) => {
        const tree = new THREE.Vector2(description.x, description.z);
        this.treeSlots.set(tree, { instance, tileX: Math.floor(tree.x / GRID_TILE_SIZE), tileZ: Math.floor(tree.y / GRID_TILE_SIZE) });
        this.treeDescriptions.set(tree, description);
        this.trees.push(tree);
        if (marked) this.residents.markedTrees.add(tree);
      });
      this.saplings.clear();
      this.stumps.clear();
      save.saplings.forEach(({ camp, ...at }, i) => {
        if (!this.saplings.has(camp)) this.saplings.set(camp, []);
        this.saplings.get(camp)!.push({ at, slot: save.trees.length + i });
      });
      this.showTreeMarks();
      this.lastMonth = -1;
      this.subjectLocked = false;
      this.setSubject(null);
      this.treeGrove = grove;
      this.plantGrove(grove.group);
      this.terrain.restoreSave(save.terrain); this.weather.clear();
      this.water.refreshDepth();
      models.forEach((model, index) => {
        this.scene.add(model);
        const building = save.game.state.placed[index];
        if (!building.underConstruction && !building.demolishing) this.buildingLights.add(model, buildings.find((item) => item.id === building.type)!.tiles[1] * GRID_TILE_SIZE / 2 - 0.6);
      });
      game.restoreSave(save.game);
      this.clearedSites.clear();
      this.carts.clear(game.getSnapshot());
      this.rebelCamp.reset();
      this.battles.clear();
      sound.forget();
      this.freighters.clear(game.getSnapshot());
      this.dockStock.clear();
      this.shipLoading.clear();
      this.cargoPlanes.clear(game.getSnapshot());
      this.touristWalkers.clear(game.getSnapshot());
      this.lastModelPlaced = game.getSnapshot().placed;
      this.syncRoadSurface();
      this.lastFieldLayout = null;
      this.residents.restoreSave(save.residents, game.getSnapshot());
      this.dayElapsed = save.view.dayElapsed;
      this.camera.position.set(save.view.camera.x, save.view.camera.y, save.view.camera.z);
      this.controls.target.set(save.view.target.x, save.view.target.y, save.view.target.z);
      this.smoothZoom.stop();
      this.camera.zoom = save.view.zoom;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.terrainMesh.setGridMode(save.view.grid);
      this.clock.getDelta();
    } finally {
      this.restoring = false;
    }
    this.syncGhost();
    this.syncCropFields();
    this.lastOutcropLayout = null;
    this.syncOreOutcrops();
    this.syncConstruction(true);
    this.updateDaylight(0);
    this.renderer.shadowMap.needsUpdate = true;
    buildingOccupants.update(null, []);
  }

  private constructor() {
    const target = document.querySelector<HTMLDivElement>("#app");
    if (!target) throw new Error("Unable to find game container");
    this.raycaster.layers.enable(crowdLayer);
    // The scene itself never moves. Were it placed anew each frame, so would be everything in it.
    this.scene.matrixAutoUpdate = false;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    target.appendChild(this.renderer.domElement);
    this.controls = createMapControls(this.camera, this.renderer);
    this.smoothZoom = new SmoothZoom(this.camera, this.controls, this.renderer.domElement);
    this.sky = new SkySunController(this.scene);
    this.applyGraphics(loadGraphicsQuality());
    this.carts.away = () => this.shipLoading.crew;
    this.carts.aboard = (dockId, from) => this.shipLoading.aboard(dockId, from);
    // Deferred so the game never updates in the middle of the residents' own sync.
    this.residents.onUnreachable = (buildingId) => queueMicrotask(() => buildingId === null ? game.clearUnreachable() : game.reportUnreachable(buildingId));
    const heard = (cue: "hammer" | "shot" | "horn") => (x: number, z: number) => {
      const { loudness, pan } = this.hear(x, z);
      sound.play(cue, loudness, pan);
    };
    this.residents.onHammer = heard("hammer");
    this.battles.onShot = heard("shot");
    this.freighters.onHorn = heard("horn");
    this.residents.onFelled = (tree) => this.removeTree(tree);
    this.residents.onPatrol = (buildingId) => queueMicrotask(() => game.recordPatrol(buildingId));
    this.residents.onCrewOnSite = (citizenIds) => queueMicrotask(() => game.setLaborersOnSite(citizenIds));
    this.scene.add(this.ambientLight);
    this.updateDaylight(0);
    this.footprintOutline.visible = false;
    this.footprintOutline.renderOrder = 1;
    this.scene.add(this.footprintOutline);
    this.scene.add(this.coverageGroup);
    this.scene.add(this.qualityTiles.mesh);
    this.scene.add(this.infoOverlay.mesh);

    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", this.onKeyDown);
    this.renderer.domElement.addEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    this.renderer.domElement.addEventListener("pointerleave", this.onPointerLeave);
    this.renderer.domElement.addEventListener("pointercancel", this.onPointerLeave);
    this.renderer.domElement.addEventListener("contextmenu", this.onContextMenu);
    game.subscribe(this.syncGhost);
    game.subscribe(this.syncPlacedModels);
    game.subscribe(this.syncResidents);
    game.subscribe(this.syncCropFields);
    game.subscribe(this.syncMonth);
    game.subscribe(this.syncCloseUp);
    game.subscribe(this.syncOreOutcrops);
    game.subscribe(this.syncShacks);
    game.subscribe(this.syncRotation);
    game.subscribe(this.syncConstruction);
    game.subscribe(this.syncForestry);
    game.subscribe(this.syncAllyBases);
    game.subscribe(this.syncInfoOverlay);
  }

  public load = async () => {
    await ResourceManager.instance.load();
    this.terrainMesh = new TerrainMesh(this.terrain);
    this.scene.add(this.terrainMesh.mesh);
    this.terrain.onChange((corners) => {
      this.residents.invalidateTerrain({
        minX: corners.minX * GRID_TILE_SIZE, maxX: corners.maxX * GRID_TILE_SIZE, minZ: corners.minZ * GRID_TILE_SIZE, maxZ: corners.maxZ * GRID_TILE_SIZE,
      });
      this.roadsStale = true;
    });
    this.water = new WaterScene(this.scene, (x, z) => this.terrain.heightAt(x, z), this.terrain.worldSize);
    game.setOpenEnded(launch.scenario?.openEnded ?? false);
    this.createStartingSettlement();
    this.settlementReady = true;
    this.syncShacks();
    this.addTrees();
    this.ready = true;
    this.syncCropFields();
    // The founders planted on cleared ground.
    for (const tree of [...this.fieldTrees.values()].flat()) this.removeTree(tree);
    this.syncCropFields();
    this.syncOreOutcrops();
    this.syncGhost();
    this.syncResidents();
    // A recent autosave, or a save parked before this page loaded at its size.
    const save = await prepareResume();
    if (save) await this.restoreOrReload(save).catch((error) => game.notify(`Load failed: ${String(error)}`));
    this.renderer.domElement.dataset.ready = "true";
    this.warmShaders();
  };

  private warmShaders() {
    // Between them these are made of everything that can be built or sail in.
    const types = ["palace", "shack", "fishermans-wharf", "airport", "farm"] as const;
    // Ships and planes of a kind share their shapes and paint, which outlive these samples.
    const shared = (model: THREE.Group) => { model.traverse((part) => { part.userData.shared = true; }); return model; };
    this.shaders.prepare([
      () => [createFreighter(), createLiner(), createYacht()].map(shared),
      () => [shared(createAirliner())],
      ...types.flatMap((type) => [() => [createBuilding(type)], () => [createConstructionSite(createBuilding(type), 2, 2)], () => [createBuilding(type, true)]]),
    ], (samples) => this.disposeBuilding(samples));
  }

  public render = () => {
    requestAnimationFrame(this.render);
    const delta = Math.min(this.clock.getDelta(), 0.1);
    this.water.update(delta);
    const simulationDelta = game.advanceTime(delta);
    if (simulationDelta > 0) {
      for (const event of this.residents.update(simulationDelta, game.getSnapshot())) {
        const error = event.type === "service" ? game.completeCitizenService(event.citizenId, event.buildingIndex, event.need)
          : event.type === "school" ? game.completeSchoolAttendance(event.citizenId, event.buildingIndex)
          : event.type === "work" ? game.completeCitizenWork(event.citizenId, event.buildingIndex)
          : event.type === "arrived" ? game.completeCitizenOrder(event.orderId, event.witnesses)
          : event.type === "escaped" ? game.escapeCitizenOrder(event.orderId)
          : game.setCitizenOrderStatus(event.orderId, event.status);
        // One citizen's wasted visit is no news for the whole island.
        if (error && event.type !== "service") game.notify(error);
      }
    }
    for (const model of this.placedModels) animateConstruction(model, delta);
    if (this.ready) {
      const snapshot = game.getSnapshot();
      this.carts.sync(snapshot);
      this.freighters.sync(snapshot);
      this.gunboats.sync(snapshot);
      this.cargoPlanes.sync(snapshot, this.placedModels);
      this.touristWalkers.sync(snapshot);
    }
    if (this.ready) this.rebelCamp.sync(game.getSnapshot().rebels);
    if (this.ready) this.battles.update(game.getSnapshot(), game.monthFraction);
    this.carts.update(simulationDelta);
    this.freighters.update(simulationDelta, daylightAt(this.dayElapsed).daylight);
    this.shipLamps.update(this.freighters.models, 1 - daylightAt(this.dayElapsed).daylight);
    this.gunboats.update(simulationDelta);
    if (this.ready && this.dockStock.update(game.getSnapshot(), (index) => this.placedModels[index], (id) => this.freighters.callersAt(id),
      { x: this.camera.position.x - this.controls.target.x, z: this.camera.position.z - this.controls.target.z },
      this.harvestAt)) this.renderer.shadowMap.needsUpdate = true;
    if (this.ready) this.shipLoading.update(simulationDelta, game.getSnapshot());
    this.cargoPlanes.update(simulationDelta, daylightAt(this.dayElapsed).daylight);
    this.touristWalkers.update(simulationDelta);
    if (this.ready) this.smoke.setWind(this.wind);
    if (this.ready) this.smoke.update(simulationDelta, game.getSnapshot(), this.placedModels, daylightAt(this.dayElapsed).daylight);
    const inspectedBuilding = game.getSnapshot().inspectedBuilding;
    buildingOccupants.update(inspectedBuilding, inspectedBuilding === null ? [] : this.residents.occupantsOf(inspectedBuilding));
    if (this.fieldsChanged) this.syncCropFields();
    this.growNextField();
    this.surveyElapsed += delta;
    if (this.pendingSurvey && this.surveyElapsed >= 0.12) {
      this.surveyElapsed = 0;
      const survey = this.pendingSurvey;
      this.pendingSurvey = null;
      survey();
    }
    this.updateFollow(delta);
    this.smoothZoom.update(delta);
    this.controls.update();
    if (this.ready) this.weatherEffects.update(game.getSnapshot(), delta, simulationDelta > 0 ? delta : 0, this.controls.target,
      Math.max(this.camera.right, this.camera.top * 1.6) / this.camera.zoom, this.wind);
    if (this.ready && !this.restoring) this.updateSound(delta, simulationDelta > 0);
    this.updateDaylight(simulationDelta);
    this.shadowElapsed += delta;
    if (this.shadowElapsed >= 0.1) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowElapsed = 0;
    }
    if (this.ready) this.updateBubbles(delta);
    // The close-up may be looking at someone out of the main view.
    const pixel = (this.camera.top - this.camera.bottom) / this.camera.zoom / this.renderer.domElement.height;
    if (this.ready) this.crowd.draw(this.residents.figures(), this.subject ? null : this.camera, this.subject ? 0 : pixel / 2);
    this.treeGrove?.detail((this.camera.top - this.camera.bottom) / this.camera.zoom);
    if (this.roadsStale) this.syncRoadSurface();
    if (this.batchesStale) { this.batches.sync(this.placedModels); this.terrainMesh?.setWear(game.getSnapshot().placed.filter(({ type }) => type !== "road" && !isPlant(type)).map(buildingFootprint)); this.batchesStale = false; }
    if (this.ready) this.updateCloseUp(delta);
    // The shadows' square reaches furthest at its corners.
    this.batches.update(this.camera, this.controls.target, this.sky.shadowExtent * Math.SQRT2);
    this.crowd.aside(() => this.renderer.render(this.scene, this.camera));
    this.shaders.keep();
  };

  private readonly earshot = new THREE.Vector3();
  /** The land around the view, sampled now and then for its sounds. */
  private landscape = { sea: 0, trees: 0, people: 0, protesters: 0 };
  private listened = Infinity;

  /** How loud something at a place on the island sounds from here, and from which side. */
  private hear(x: number, z: number) {
    const spot = this.earshot.set(x, 0, z).project(this.camera);
    // Full volume in view, dying away within half a screen of its edge.
    const outside = Math.max(0, Math.abs(spot.x) - 1, Math.abs(spot.y) - 1);
    return { loudness: Math.max(0, 1 - outside * 2) * closeness(this.camera.zoom), pan: spot.x * 0.7 };
  }

  private updateSound(delta: number, running: boolean) {
    const { zoom } = this.camera;
    const reach = Math.min(this.camera.right, this.camera.top * 1.6) / zoom;
    this.listened += delta;
    if (this.listened > 0.4) {
      this.listened = 0;
      const { x, z } = this.controls.target;
      let sea = 0;
      for (let across = -3; across <= 3; across++) for (let down = -3; down <= 3; down++) {
        // Beyond the map is open sea.
        if ((this.terrainHeight(x + across * reach / 3, z + down * reach / 3) ?? -1) < 0) sea++;
      }
      let trees = 0;
      for (const tree of this.trees) if (Math.hypot(tree.x - x, tree.y - z) < reach) trees++;
      this.landscape = { sea: sea / 49, trees, ...this.residents.crowdAround(x, z, reach) };
    }
    const { rain, wind } = this.weatherEffects.now;
    const around: Surroundings = {
      ...this.landscape, rain, wind, zoom, daylight: daylightAt(this.dayElapsed).daylight,
      plane: this.cargoPlanes.engines().reduce((loudest, { x, z, power }) => Math.max(loudest, power * this.hear(x, z).loudness), 0),
    };
    sound.update(game.getSnapshot(), delta, running, this.weatherEffects.flash, around, (x, z) => this.hear(x, z));
  }

  private updateDaylight(delta: number) {
    this.dayElapsed += delta;
    const { elevation, azimuth, daylight: sunshine } = daylightAt(this.dayElapsed);
    const { cloud, drought, wind } = this.weatherEffects.now;
    const { flash } = this.weatherEffects;
    // Heavy cloud brings on dusk: lamps are lit and the sea darkens.
    const daylight = sunshine * (1 - cloud * 0.55);
    this.sky.setParameters(elevation, azimuth);
    this.sky.setTarget(this.controls.target);
    this.sky.setShadowExtent(Math.max(120, Math.hypot(this.camera.right, this.camera.top * 1.8) / this.camera.zoom));
    this.sky.sunlight.intensity = 2.8 * sunshine * (1 - cloud * 0.9) + drought * 0.25 * sunshine;
    this.sky.sunlight.color.copy(this.clearSun).lerp(this.harshSun, drought);
    this.ambientLight.intensity = 1.6 - 0.4 * daylight + flash * 1.4;
    this.ambientLight.color.copy(this.nightAmbient).lerp(this.dayAmbient, daylight);
    this.ambientLight.groundColor.copy(this.nightGround).lerp(this.dayGround, daylight);
    this.buildingLights.update(daylight, this.controls.target);
    this.workLights.update(daylight, this.controls.target, this.placedModels.filter((model) => model?.userData.underConstruction));
    this.interiors.update(delta, this.residents.insideCounts(), game.getSnapshot().placed, (index) => this.placedModels[index], daylight);
    if (this.terrainMesh) this.terrainMesh.mesh.material.color.copy(this.greenLand).lerp(this.parchedLand, drought);
    if (this.water) { this.water.setDaylight(daylight); this.water.setChop(Math.max(0, wind - 0.12) / 0.88); }
  }

  public graphicsQuality: GraphicsQuality = "high";

  /** Applies a graphics preset: render resolution, shadows and their detail, and smoke. */
  public applyGraphics(quality: GraphicsQuality) {
    const settings = graphicsPresets[quality];
    this.graphicsQuality = quality;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = settings.shadows;
    const shadow = this.sky.sunlight.shadow;
    if (shadow.mapSize.x !== settings.shadowMapSize) {
      shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
      shadow.map?.dispose();
      shadow.map = null;
    }
    this.renderer.shadowMap.needsUpdate = true;
    // Materials compiled with or without shadows must be rebuilt after the switch.
    this.scene.traverse((child) => {
      if (child instanceof THREE.Mesh) for (const material of Array.isArray(child.material) ? child.material : [child.material]) material.needsUpdate = true;
    });
    this.smoke.enabled = settings.smoke;
  }

  public zoom(factor: number) {
    this.smoothZoom.by(factor);
  }

  public rotate(angle: number) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  /** Pans the view across the ground, `right` and `forward` in screen terms (world units scaled by zoom). */
  public pan(right: number, forward: number) {
    const ahead = this.controls.target.clone().sub(this.camera.position).setY(0).normalize();
    const side = new THREE.Vector3(-ahead.z, 0, ahead.x);
    const scale = 1 / Math.max(0.2, this.camera.zoom);
    const target = this.controls.target.clone().addScaledVector(side, right * scale).addScaledVector(ahead, forward * scale);
    this.moveCameraTo(target.x, target.z);
  }

  public moveCameraTo(x: number, z: number) {
    const half = this.terrain.worldSize / 2;
    const targetX = THREE.MathUtils.clamp(x, -half, half);
    const targetZ = THREE.MathUtils.clamp(z, -half, half);
    const target = new THREE.Vector3(targetX, Math.max(0, this.terrain.heightAt(targetX, targetZ) ?? 0), targetZ);
    this.camera.position.add(target.clone().sub(this.controls.target));
    this.controls.target.copy(target);
    this.controls.update();
  }

  public locateCitizen(citizenId: number) {
    const position = this.residents.positionOf(citizenId);
    if (!position) {
      game.notify("This citizen has no known location on the map.");
      return;
    }
    this.moveCameraTo(position.x, position.z);
  }

  private followed: number | null = null;
  private followedTo: THREE.Vector3 | null = null;
  private readonly followListeners = new Set<() => void>();

  /** The citizen the camera stays with, until the view is moved by hand. */
  public get following() {
    return this.followed;
  }

  public follow(citizenId: number | null) {
    this.followed = citizenId;
    this.followedTo = null;
    if (citizenId !== null) this.locateCitizen(citizenId);
    for (const listener of this.followListeners) listener();
  }

  public onFollow = (listener: () => void) => {
    this.followListeners.add(listener);
    return () => { this.followListeners.delete(listener); };
  };

  private updateFollow(delta: number) {
    if (this.followed === null) return;
    const moved = this.followedTo && this.followedTo.distanceToSquared(this.controls.target) > 0.01;
    const position = moved ? null : this.residents.positionOf(this.followed);
    if (!position) { this.follow(null); return; }
    const target = this.controls.target.clone().lerp(position, 1 - Math.exp(-delta * 5));
    this.moveCameraTo(target.x, target.z);
    this.followedTo = this.controls.target.clone();
  }

  /** From close by, bubbles over people's heads show what they crave. */
  private updateBubbles(delta: number) {
    this.bubblesWaited += delta;
    if (this.bubblesWaited < 0.25) return;
    this.bubblesWaited = 0;
    const across = this.camera.right / this.camera.zoom;
    const { x, z } = this.controls.target;
    this.bubbles.show(across > bubbleView ? new Map() : this.residents.cravingsAround(game.getSnapshot(), x, z, across * 1.5));
  }

  private subject: CloseUpSubject | null = null;
  private subjectLocked = false;
  private readonly closeUpListeners = new Set<() => void>();

  /** Who or what the round window shows. */
  public get closeUpSubject() {
    return this.subject;
  }

  public get closeUpLocked() {
    return this.subjectLocked;
  }

  public onCloseUp = (listener: () => void) => {
    this.closeUpListeners.add(listener);
    return () => { this.closeUpListeners.delete(listener); };
  };

  public setCloseUpCanvas(canvas: HTMLCanvasElement | null) {
    this.closeUp.attach(canvas);
  }

  /** Locked, the round window keeps to its subject whatever else is clicked. */
  public lockCloseUp(locked: boolean) {
    this.subjectLocked = locked && this.subject !== null;
    if (!locked) this.syncCloseUp();
    this.closeUpListeners.forEach((listener) => listener());
  }

  /** Brings the island view to whatever the round window shows. */
  public goToCloseUp() {
    const position = this.closeUpFigure()?.position;
    if (position) this.moveCameraTo(position.x, position.z);
  }

  private setSubject(subject: CloseUpSubject | null) {
    if (subject?.kind === this.subject?.kind && subject?.id === this.subject?.id) return;
    this.subject = subject;
    if (!subject) this.subjectLocked = false;
    this.closeUpListeners.forEach((listener) => listener());
  }

  private syncCloseUp = () => {
    if (this.restoring || this.subjectLocked) return;
    const { inspectedBuilding, inspectedCitizen, inspectedTourist, placed } = game.getSnapshot();
    if (inspectedCitizen !== null) this.setSubject({ kind: "citizen", id: inspectedCitizen });
    else if (inspectedTourist !== null) this.setSubject({ kind: "tourist", id: inspectedTourist });
    else if (inspectedBuilding !== null) this.setSubject({ kind: "building", id: placed[inspectedBuilding].id });
  };

  /** The subject's own figure, or the building they are in; null once they are gone. */
  private closeUpFigure(): THREE.Object3D | null {
    if (!this.subject) return null;
    const state = game.getSnapshot();
    const { kind, id } = this.subject;
    const building = (buildingId: number) => this.placedModels[state.placed.findIndex((entry) => entry.id === buildingId)] ?? null;
    if (kind === "building") return building(id);
    if (kind === "tourist") {
      const tourist = state.visitors.find((entry) => entry.id === id);
      return tourist ? this.touristWalkers.figureOf(id) ?? building(tourist.lodgingId) : null;
    }
    const prison = state.prisoners.find((entry) => entry.citizenId === id);
    return prison ? this.placedModels[prison.buildingIndex] : this.residents.whereabouts(id);
  }

  private closeUpView(figure: THREE.Object3D): CloseUpView {
    if (figure.userData.buildingIndex === undefined) return { center: figure.position.clone().add(new THREE.Vector3(0, 1.6, 0)), radius: 2.2, clearance: 0.6 };
    const { tiles } = buildings.find((item) => item.id === figure.userData.buildingType)!;
    const radius = Math.max(4, Math.hypot(tiles[0], tiles[1]) * GRID_TILE_SIZE * 0.5);
    return { center: figure.position.clone().add(new THREE.Vector3(0, radius * 0.3, 0)), radius, clearance: 1.4 };
  }

  private updateCloseUp(delta: number) {
    if (!this.subject) return;
    const figure = this.closeUpFigure();
    if (!figure) { this.setSubject(null); return; }
    if (!this.closeUp.due(delta)) return;
    const view = this.closeUpView(figure);
    this.crowd.aside(() => this.closeUp.draw(view, this.camera.position.clone().sub(this.controls.target),
      (camera) => this.batches.update(camera, view.center, 0)));
  }

  /** Where a spot on the ground appears on screen, in pixels; null when out of view. */
  public screenPoint(x: number, z: number): { x: number; y: number } | null {
    this.camera.updateMatrixWorld();
    const point = new THREE.Vector3(x, Math.max(0, this.terrain.heightAt(x, z) ?? 0), z).project(this.camera);
    return Math.abs(point.x) > 1.1 || Math.abs(point.y) > 1.1 ? null
      : { x: (point.x + 1) / 2 * window.innerWidth, y: (1 - point.y) / 2 * window.innerHeight };
  }

  public get cameraView() {
    return this.camera;
  }

  public get cameraTarget() {
    return this.controls.target.clone();
  }

  public onCameraChange(listener: () => void) {
    this.controls.addEventListener("change", listener);
    window.addEventListener("resize", listener);
    return () => {
      this.controls.removeEventListener("change", listener);
      window.removeEventListener("resize", listener);
    };
  }

  public get island() {
    return this.terrain;
  }

  private resize = () => {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  private syncResidents = () => {
    if (this.restoring) return;
    const state = game.getSnapshot();
    if (!this.ready || !state.placed.every((_, index) => this.placedModels[index])) return;
    this.residents.sync(state);
    this.residents.syncRatings(state);
  };

  private syncGhost = () => {
    if (this.restoring) return;
    const { selected, farmCrop, targetingEdict } = game.getSnapshot();
    if (selected !== "road") this.finishRoadStroke();
    if (selected || targetingEdict) this.setBulldozing(false);
    this.renderer.domElement.style.cursor = targetingEdict || this.bulldozer ? "crosshair" : "";
    const crop = selected === "farm" ? farmCrop : null;
    if (!this.ready || (selected === this.ghostType && crop === this.ghostCrop)) return;
    if (this.ghost) {
      this.scene.remove(this.ghost);
      this.disposeBuilding(this.ghost);
      this.ghost = null;
    }
    this.ghostType = selected;
    this.ghostCrop = crop;
    this.placement = null;
    this.footprintOutline.visible = false;
    this.hideQualityTiles();
    this.showCoverage(null, null);
    if (selected) {
      this.ghost = selected === "road"
        ? new THREE.Group().add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })))
        : createBuilding(selected, true, farmCrop);
      this.ghost.visible = false;
      this.scene.add(this.ghost);
      // Redraw the preview (and its land-quality tiles) at once, e.g. after switching crops.
      if (this.lastPointer) this.updatePlacement(this.lastPointer);
    }
  };

  private disposeBuilding(group: THREE.Group) {
    group.traverse((child) => {
      // Shared parts (work lights) outlive any one building.
      if (child instanceof THREE.Mesh && !child.userData.shared) {
        if (child instanceof THREE.InstancedMesh) child.dispose();
        if (!child.userData.sharedGeometry) child.geometry.dispose();
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }

  private syncRotation = () => {
    const { placementRotation } = game.getSnapshot();
    if (placementRotation === this.ghostRotation) return;
    this.ghostRotation = placementRotation;
    if (this.lastPointer) this.updatePlacement(this.lastPointer);
  };

  private onContextMenu = (event: MouseEvent) => {
    if (this.bulldozer) { event.preventDefault(); this.setBulldozing(false); return; }
    if (game.getSnapshot().targetingEdict) {
      event.preventDefault();
      game.selectEdictTarget(null);
      return;
    }
    if (!game.getSnapshot().selected) return;
    event.preventDefault();
    game.rotatePlacement(1);
  };

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    if (event.key === "g" || event.key === "G") this.terrainMesh?.setGridMode(this.terrainMesh.grid === 1 ? 0 : 1);
    else if (event.key === "c" || event.key === "C") this.terrainMesh?.setGridMode(this.terrainMesh.grid === 2 ? 0 : 2);
    else if ((event.key === "[" || event.key === "]") && game.getSnapshot().selected) game.rotatePlacement(event.key === "]" ? 1 : -1);
    else if (event.key === "Escape" && this.bulldozer) this.setBulldozing(false);
    else if (event.key === "Escape" && game.getSnapshot().targetingEdict) game.selectEdictTarget(null);
    else if (event.key === "Escape" && game.getSnapshot().selected) game.select(null);
    else if (event.key === "Escape" && game.getSnapshot().inspectedCitizen !== null) game.inspectCitizen(null);
    else if (event.key === "Escape" && game.getSnapshot().inspectedTourist !== null) game.inspectTourist(null);
    else if (event.key === "Escape" && game.getSnapshot().inspectedBuilding !== null) game.inspectBuilding(null);
  };

  private terrainHeight(x: number, z: number): number | null {
    return this.terrain.heightAt(x, z);
  }

  /** Grades the ground under a new building and locks it so later grading leaves it level. */
  private gradeSite(building: PlacedBuilding, height: number) {
    if (building.type === "road") return;
    const definition = buildings.find((item) => item.id === building.type)!;
    this.terrain.grade(buildingFootprint(building), height, !!definition.coastal);
  }

  private groundHit(ray: THREE.Ray) {
    const distance = this.terrain.raycast(ray.origin, ray.direction);
    return distance === null ? null : { distance, point: ray.at(distance, new THREE.Vector3()) };
  }

  private makePlacedModel(index: number, building: PlacedBuilding, site: THREE.Vector3) {
    const definition = buildings.find((item) => item.id === building.type)!;
    const finished = createBuilding(building.type, false, building.crop, "id" in building ? building.id as number : 0);
    setUpgradeAdditions(finished, building.upgrades, definition.tiles[0] * GRID_TILE_SIZE, definition.tiles[1] * GRID_TILE_SIZE);
    floatAt(finished, site.y);
    const model = building.underConstruction || building.demolishing ? createConstructionSite(finished, definition.tiles[0], definition.tiles[1]) : finished;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && !child.userData.noShadow) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    model.position.copy(site);
    model.rotation.y = (building.rotation ?? 0) * Math.PI / 2;
    model.userData.buildingIndex = index;
    if ("id" in building) model.userData.buildingId = building.id;
    model.userData.buildingType = building.type;
    model.userData.crop = building.crop;
    if (building.ally) model.add(allyFlag(building.ally, definition.tiles[0] * GRID_TILE_SIZE, definition.tiles[1] * GRID_TILE_SIZE));
    if (building.type === "road") model.visible = false;
    return model;
  }

  private addPlacedModel(index: number, building: PlacedBuilding, site: THREE.Vector3) {
    if (!this.placedModels[index]) this.gradeSite(building, site.y);
    const model = this.makePlacedModel(index, building, site);
    this.placedModels[index] = model;
    this.scene.add(model);
    this.batchesStale = true;
    const definition = buildings.find((item) => item.id === building.type)!;
    // Unfinished sites have no lit windows; lights are added when the finished model replaces them.
    if (!building.underConstruction && !building.demolishing) this.buildingLights.add(model, definition.tiles[1] * GRID_TILE_SIZE / 2 - 0.6);
  }

  private syncPlacedModels = () => {
    if (this.restoring) return;
    const { placed } = game.getSnapshot();
    if (this.lastModelPlaced === placed) return;
    const models = new Map<number, THREE.Group>();
    this.placedModels.forEach((model, index) => {
      // Starting models precede state initialization; adopt their assigned identity once.
      const id = model.userData.buildingId ?? placed[index]?.id;
      if (id !== undefined) models.set(id, model);
    });
    const living = new Set(placed.map((building) => building.id));
    let removedPad = false;
    const releveled = new Set<number>();
    for (const [id, model] of models) {
      if (living.has(id)) continue;
      const removed = this.lastModelPlaced?.find((building) => building.id === id);
      if (removed) {
        // A shack cleared from a building site leaves its patch to be leveled with the rest of the lot.
        const lot = buildingFootprint(removed);
        const over = placed.findIndex((building) => building.underConstruction && footprintsOverlap(lot, buildingFootprint(building)));
        this.terrain.releaseBuildingPad(lot, placed.filter((_, index) => index !== over).map(buildingFootprint));
        if (over >= 0) releveled.add(over);
        removedPad = true;
      }
      this.scene.remove(model);
      this.batchesStale = true;
      this.buildingLights.remove(model);
      this.disposeBuilding(model);
    }
    if (removedPad) {
      for (const tree of this.trees) {
        const slot = this.treeSlots.get(tree);
        if (slot) this.terrain.lockTile(slot.tileX, slot.tileZ);
      }
    }
    this.placedModels.length = 0;
    placed.forEach((building, index) => {
      const model = models.get(building.id);
      if (model && model.userData.buildingType === building.type && (building.type !== "farm" || model.userData.crop === building.crop)
        && Boolean(model.userData.underConstruction) === Boolean(building.underConstruction || building.demolishing)) {
        this.placedModels[index] = model;
        // A newly bought upgrade appears on the building without rebuilding it.
        if (!model.userData.underConstruction && model.userData.upgrades !== upgradeKey(building.upgrades)) {
          const definition = buildings.find((item) => item.id === building.type)!;
          setUpgradeAdditions(model, building.upgrades, definition.tiles[0] * GRID_TILE_SIZE, definition.tiles[1] * GRID_TILE_SIZE);
          this.redecorated(model);
        }
      } else {
        const definition = buildings.find((item) => item.id === building.type)!;
        const site = model?.position.clone() ?? new THREE.Vector3(building.x,
          building.type === "road" ? this.terrainHeight(building.x, building.z) ?? 0
            : this.terrain.evaluate(buildingFootprint(building), building.rotation ?? 0, !!definition.coastal).height, building.z);
        if (model) {
          this.scene.remove(model);
          this.buildingLights.remove(model);
          this.placedModels[index] = model;
        }
        this.addPlacedModel(index, building, site);
        if (model) this.disposeBuilding(model);
      }
      if (Boolean(this.placedModels[index].userData.stormDamage) !== (building.repairedAt !== undefined)) {
        const { tiles } = buildings.find((item) => item.id === building.type)!;
        setStormDamage(this.placedModels[index], building.repairedAt !== undefined, tiles[0] * GRID_TILE_SIZE, tiles[1] * GRID_TILE_SIZE);
        this.redecorated(this.placedModels[index]);
      }
      this.placedModels[index].userData.buildingId = building.id;
      this.placedModels[index].userData.buildingIndex = index;
    });
    for (const index of releveled) this.gradeSite(placed[index], this.placedModels[index].position.y);
    this.lastModelPlaced = placed;
    this.syncRoadSurface();
    this.syncConstruction(true);
  };

  /** Something was added to a building or taken off it. */
  private redecorated(model: THREE.Group) {
    this.batches.touch(model);
    this.batchesStale = true;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Fells trees once a site's clearing phase ends and raises each structure with its progress. */
  private syncConstruction = (immediate: boolean | unknown = false) => {
    if (this.restoring || !this.ready) return;
    const { placed, constructionSites } = game.getSnapshot();
    const doomed = shacksMakingWay(constructionSites);
    for (const model of this.placedModels) {
      const id = model.userData.buildingId as number;
      const mark = model.getObjectByName("condemned");
      if (doomed.has(id) === Boolean(mark)) continue;
      if (mark) model.remove(mark);
      else model.add(createCondemnedMark());
      this.redecorated(model);
    }
    if (!constructionSites.length) {
      this.clearedSites.clear();
      return;
    }
    const indices = new Map(placed.map((building, index) => [building.id, index]));
    const active = new Set<number>();
    for (const site of constructionSites) {
      const index = indices.get(site.buildingId);
      const model = index === undefined ? undefined : this.placedModels[index];
      if (index === undefined || !model) continue;
      active.add(site.buildingId);
      // Work lights go up once the crew has started; planned sites stay dark.
      const lights = model.getObjectByName("work-lights");
      if (lights) lights.visible = site.progress > 0;
      // A demolition takes the building down course by course inside the scaffolding.
      if (site.demolition) {
        setConstructionProgress(model, "building", 1 - structureFraction(site), immediate === true);
        continue;
      }
      const phase = constructionPhase(site);
      if (phase !== "clearing" && !this.clearedSites.has(site.buildingId)) {
        this.clearTrees(buildingFootprint(placed[index]));
        this.clearedSites.add(site.buildingId);
      }
      setConstructionProgress(model, phase, structureFraction(site), immediate === true);
    }
    for (const id of this.clearedSites) if (!active.has(id)) this.clearedSites.delete(id);
  };

  private syncRoadSurface() {
    this.roadsStale = false;
    const tiles = game.getSnapshot().placed.filter((building) => building.type === "road")
      .map((road) => ({ x: Math.floor(road.x / GRID_TILE_SIZE), z: Math.floor(road.z / GRID_TILE_SIZE) }));
    if (!this.roadSurface) {
      if (!tiles.length) return;
      this.roadSurface = new THREE.Mesh(new THREE.BufferGeometry(), this.roadMaterial);
      this.roadSurface.receiveShadow = true;
      // Under everything else that is see-through.
      this.roadSurface.renderOrder = -1;
      this.scene.add(this.roadSurface);
    }
    this.roadSurface.geometry.dispose();
    this.roadSurface.geometry = roadSurfaceGeometry(tiles, this.terrain);
    this.roadSurface.visible = tiles.length > 0;
  }

  /** About half of all generated islands keep a Spanish fort, on a stretch of coast picked by the seed. */
  private oldFort(from: GridTile): { type: BuildingType; tx: number; tz: number }[] {
    const random = seededRandom(this.setup.seed * 53 + 11);
    if (random() < 0.5) return [];
    const angle = random() * Math.PI * 2;
    let shore = 0;
    for (let step = 1; step < this.terrain.half * 1.5; step++) {
      if ((this.terrain.heightAt((from.x + Math.sin(angle) * step) * GRID_TILE_SIZE, (from.z + Math.cos(angle) * step) * GRID_TILE_SIZE) ?? -1) <= 0) break;
      shore = step;
    }
    const back = Math.max(0, shore - 6);
    return [{ type: "colonial-fort", tx: Math.round(from.x + Math.sin(angle) * back), tz: Math.round(from.z + Math.cos(angle) * back) }];
  }

  private createStartingSettlement() {
    // The developer showcase is an explicit option: add ?showcase in development builds.
    if (launch.showcase) {
      this.createShowcase();
      return;
    }
    // The town grows up around its harbour: the Dock goes on the shore nearest the island's
    // heart, and the palace, farms and offices are laid out just inland from it.
    // On a real map, or a drawn one with a marked start, the palace is built right there.
    const start = this.custom ? this.custom.start : launch.map !== "palmarico" ? this.map.origin : null;
    const real = start !== null;
    const anchor = start ? { x: start.tx, z: start.tz } : landAnchor(this.terrain) ?? { x: 0, z: 0 };
    const landmarks: { building: PlacedBuilding; site: THREE.Vector3 }[] = [];
    const oldForts = launch.map === "palmarico" && !this.custom ? this.oldFort(anchor) : [];
    for (const landmark of [...this.map.landmarks, ...oldForts]) {
      try {
        const site = this.findSite(buildings.find((item) => item.id === landmark.type)!, landmarks.map((entry) => entry.building), landmark.tx, landmark.tz, 16);
        landmarks.push({ building: { type: landmark.type, x: site.x, z: site.z }, site });
      } catch {
        // A landmark with no room is simply left out.
      }
    }
    const historic = landmarks.map((entry) => entry.building);
    const dock = this.findShoreSite(buildings.find((item) => item.id === starterDock)!, historic,
      this.map.shoreProbes[0]?.tx ?? anchor.x, this.map.shoreProbes[0]?.tz ?? anchor.z, this.map.shoreProbes[0]);
    const dockBuilding: PlacedBuilding | null = dock ? { type: starterDock, x: dock.site.x, z: dock.site.z, rotation: dock.rotation } : null;
    const town = dock && !real
      ? { x: Math.round(dock.site.x / GRID_TILE_SIZE) - dock.direction.dx * 12, z: Math.round(dock.site.z / GRID_TILE_SIZE) - dock.direction.dz * 12 }
      : anchor;
    const sites: { building: PlacedBuilding; site: THREE.Vector3 }[] = [];
    const taken = () => [...historic, ...(dockBuilding ? [dockBuilding] : []), ...sites.map((entry) => entry.building)];
    // The founders' town is laid out loosely: each building keeps a little extra room from its
    // neighbours, picks one of several nearby spots and may face any way, so it never looks gridded.
    const random = seededRandom(this.setup.seed * 31 + 7);
    const add = (type: BuildingType) => {
      const definition = buildings.find((item) => item.id === type)!;
      const rotation = (type === "palace" ? 0 : Math.floor(random() * 4)) as Rotation;
      const site = this.scatterSite(definition, taken(), town.x, town.z, random, { extraGap: 1 + Math.floor(random() * 2), rotation });
      const footprint = footprintAt(site.x, site.z, ...rotatedTiles(definition.tiles, rotation));
      const building: PlacedBuilding = type === "farm"
        ? { type, x: site.x, z: site.z, rotation, crop: "corn", soil: this.surveySite(definition, footprint, rotation).soil }
        : { type, x: site.x, z: site.z, ...(rotation ? { rotation } : {}) };
      sites.push({ building, site });
    };
    // Bigger founding populations get more farms, as in the original.
    const farms = starterFarmCount(this.setup.population);
    for (const type of [...starterBuildings, ...Array.from({ length: farms - 1 }, () => "farm" as const)]) add(type);
    // The last farm grows something to sell; the rest feed the town.
    const last = sites.at(-1)!.building;
    if (farms > 1 && last.soil) last.crop = bestExportCrop(last.soil);
    const officesFrom = sites.length;
    if (dock) for (const type of starterOffices) add(type);
    // The settlement is listed palace, farms, Dock, then offices.
    const ordered = [...sites.slice(0, officesFrom), ...(dock && dockBuilding ? [{ building: dockBuilding, site: dock.site }] : []), ...sites.slice(officesFrom)];
    const placed = ordered.map((entry) => entry.building);
    [...ordered, ...landmarks].forEach((entry, index) => this.addPlacedModel(index, entry.building, entry.site));
    // Development builds start rich for testing unless the setup chose a difficulty.
    game.initializeIsland(placed, {
      money: launch.scenario?.startingMoney ?? startingMoney(this.setup, import.meta.env.DEV, devStartingMoney),
      population: this.setup.population, landmarks: historic, wind: this.wind,
      weatherSeed: Math.floor(Math.random() * 1e9),
    });
    this.moveCameraTo(placed[0].x, placed[0].z);
    const stability = stabilityDetails[this.setup.stability];
    if (stability.approval || stability.rebels) game.setSimulationModifiers({ approvalModifier: stability.approval, rebelsModifier: stability.rebels });
    game.setRules(launch.scenario ? { ...defaultRules, sandbox: launch.scenario.openEnded } : setupRules(this.setup));
    const leader = parseLeader(new URLSearchParams(window.location.search));
    if (leader) game.setLeader(leader);
  }

  // Lays out one of every building in packed rows; coastal buildings go on the eastern shore, facing the sea.
  private createShowcase() {
    const rows: BuildingType[][] = [
      ["palace", "colonial-fort", "farm", "ranch", "market", "clinic", "logging-camp", "mine"],
      ["shack", "rubble", "country-house", "house", "bungalow", "bunkhouse", "luxury-house", "condominium", "apartment", "tenement"],
      ["pub", "restaurant", "gourmet-restaurant", "cabaret", "movie-theater", "nightclub", "casino", "conservatory"],
      ["el-prez-home", "sports-complex", "archaeological-site", "small-fountain", "large-fountain", "statue", "church", "cathedral"],
      ["high-school", "college", "hospital", "teamsters-office", "construction-office", "bank", "electric-substation", "electric-power-plant"],
      ["guard-station", "immigration-office", "newspaper", "radio-station", "police-station", "diplomatic-ministry", "tv-station"],
      ["armory", "prison", "army-base", "jewelry-factory", "furniture-factory", "cigar-factory"],
      ["rum-distillery", "lumber-mill", "cannery", "duty-free-shop", "souvenir-shop", "scenic-outlook", "beach-villa"],
      ["pool", "spa", "tennis-court", "cheap-motel", "miniature-golf", "nature-preserve", "hotel", "luxury-hotel"],
      ["airport"],
    ];
    const coastal = buildings.filter((item) => item.coastal).map((item) => item.id);
    const missing = buildings.filter((item) => !item.coastal && !rows.flat().includes(item.id));
    if (missing.length) rows.push(missing.map((item) => item.id));
    const gap = 3;
    const tilesOf = (type: BuildingType) => buildings.find((item) => item.id === type)!.tiles;
    const depths = rows.map((row) => Math.max(...row.map((type) => tilesOf(type)[1])));
    const totalDepth = depths.reduce((sum, depth) => sum + depth + gap, -gap);
    const placed: PlacedBuilding[] = [];
    const add = (type: BuildingType, site: THREE.Vector3, rotation: Rotation) => {
      const building: PlacedBuilding = { type, x: site.x, z: site.z, rotation };
      if (type === "farm") building.crop = "corn";
      placed.push(building);
      this.addPlacedModel(placed.length - 1, building, site);
    };
    let rowZ = -totalDepth / 2;
    rows.forEach((row, rowIndex) => {
      const width = row.reduce((sum, type) => sum + tilesOf(type)[0] + gap, -gap);
      let columnX = -width / 2;
      const centerZ = rowZ + depths[rowIndex] / 2;
      for (const type of row) {
        const definition = buildings.find((item) => item.id === type)!;
        add(type, this.findSite(definition, placed, Math.round(columnX + definition.tiles[0] / 2), Math.round(centerZ), 6), 0);
        columnX += definition.tiles[0] + gap;
      }
      rowZ += depths[rowIndex] + gap;
    });
    // Walk east from the centre to the waterline, then line the coastal buildings up along that shore.
    let shoreX = 0;
    while ((this.terrainHeight(shoreX, 0) ?? -1) >= 0) shoreX += GRID_TILE_SIZE;
    let shoreZ = -((coastal.length - 1) * 8) / 2;
    for (const type of coastal) {
      const definition = buildings.find((item) => item.id === type)!;
      add(type, this.findSite(definition, placed, Math.round(shoreX / GRID_TILE_SIZE), Math.round(shoreZ), 16, 1), 1);
      shoreZ += 8;
    }
    game.initializeShowcase(placed, { money: devStartingMoney });
  }

  /**
   * Nearest shore site for a coastal building: walks from the island centre to the
   * waterline east, south, west and north, facing the sea in each direction.
   */
  /** The nearest shore to a point (tile coordinates), trying the closest coast (or the `first` direction) first. */
  private findShoreSite(definition: BuildingDefinition, placed: PlacedBuilding[], originX = 0, originZ = 0, first?: { dx: number; dz: number }):
    { site: THREE.Vector3; rotation: Rotation; direction: { dx: number; dz: number } } | null {
    const directions: { dx: number; dz: number; rotation: Rotation }[] = [
      { dx: 1, dz: 0, rotation: 1 }, { dx: 0, dz: 1, rotation: 0 }, { dx: -1, dz: 0, rotation: 3 }, { dx: 0, dz: -1, rotation: 2 },
    ];
    const shores = directions.flatMap((direction) => {
      let x = originX * GRID_TILE_SIZE;
      let z = originZ * GRID_TILE_SIZE;
      let steps = 0;
      while ((this.terrainHeight(x, z) ?? -1) >= 0) { x += direction.dx * GRID_TILE_SIZE; z += direction.dz * GRID_TILE_SIZE; steps++; }
      return this.terrainHeight(x, z) === null ? [] : [{ ...direction, x, z, steps }];
    }).sort((a, b) => Number(b.dx === first?.dx && b.dz === first?.dz) - Number(a.dx === first?.dx && a.dz === first?.dz) || a.steps - b.steps);
    for (const { dx, dz, rotation, x, z } of shores) {
      try {
        return { site: this.findSite(definition, placed, Math.round(x / GRID_TILE_SIZE), Math.round(z / GRID_TILE_SIZE), 16, rotation), rotation, direction: { dx, dz } };
      } catch {
        continue;
      }
    }
    return null;
  }

  /** A quick test for ground some building already stands on, ahead of the full survey. */
  private takenGround(placed: PlacedBuilding[]): (footprint: GridFootprint) => boolean {
    const taken = new Set<number>();
    const some = ({ minX, minZ, sizeX, sizeZ }: GridFootprint, test: (key: number) => boolean) => {
      for (let x = minX; x < minX + sizeX; x++) for (let z = minZ; z < minZ + sizeZ; z++) if (test(tileKey({ x, z }))) return true;
      return false;
    };
    for (const building of placed) if (!isPlant(building.type)) some(buildingFootprint(building), (key) => { taken.add(key); return false; });
    return (footprint) => some(footprint, (key) => taken.has(key));
  }

  private findSite(definition: BuildingDefinition, placed: PlacedBuilding[], originX = 0, originZ = 0, maxRing = 48, rotation: Rotation = 0): THREE.Vector3 {
    const isTaken = this.takenGround(placed);
    for (let ring = 0; ring <= maxRing; ring++) {
      for (let x = -ring; x <= ring; x++) {
        for (let z = -ring; z <= ring; z++) {
          if (Math.max(Math.abs(x), Math.abs(z)) !== ring) continue;
          const footprint = footprintAt((originX + x) * GRID_TILE_SIZE, (originZ + z) * GRID_TILE_SIZE, ...rotatedTiles(definition.tiles, rotation));
          if (isTaken(footprint)) continue;
          const center = footprintCenter(footprint);
          if (this.terrainHeight(center.x, center.z) === null) continue;
          const height = this.terrain.evaluate(footprint, rotation, !!definition.coastal).height;
          const candidate = new THREE.Vector3(center.x, height, center.z);
          if (!this.validate(candidate, definition, rotation, placed, true, true)) return candidate;
        }
      }
    }
    throw new Error(`Unable to find buildable land for ${definition.name}.`);
  }

  /**
   * Like findSite, but chooses at random among the open spots in the nearest few rings
   * (`spread`), optionally keeping `extraGap` more tiles from other buildings and favouring
   * spots by `weight`. Falls back to findSite when nothing qualifies.
   */
  private scatterSite(definition: BuildingDefinition, placed: PlacedBuilding[], originX: number, originZ: number, random: () => number,
    options: { extraGap?: number; spread?: number; rotation?: Rotation; maxRing?: number; weight?: (footprint: GridFootprint) => number } = {}): THREE.Vector3 {
    const { extraGap = 0, spread = 3, rotation = 0, maxRing = 48, weight } = options;
    const tiles = rotatedTiles(definition.tiles, rotation);
    const neighbours = placed.filter((building) => building.type !== "road").map(buildingFootprint);
    const isTaken = this.takenGround(placed);
    const candidates: { site: THREE.Vector3; weight: number }[] = [];
    let first = -1;
    for (let ring = 0; ring <= maxRing; ring++) {
      if (first >= 0 && ring > first + spread) break;
      for (let x = -ring; x <= ring; x++) {
        for (let z = -ring; z <= ring; z++) {
          if (Math.max(Math.abs(x), Math.abs(z)) !== ring) continue;
          const footprint = footprintAt((originX + x) * GRID_TILE_SIZE, (originZ + z) * GRID_TILE_SIZE, ...tiles);
          if (isTaken(footprint)) continue;
          const center = footprintCenter(footprint);
          if (this.terrainHeight(center.x, center.z) === null) continue;
          if (extraGap && neighbours.some((other) => footprintsCrowd(footprint, other, buildingGap + extraGap))) continue;
          const height = this.terrain.evaluate(footprint, rotation, !!definition.coastal).height;
          const candidate = new THREE.Vector3(center.x, height, center.z);
          if (this.validate(candidate, definition, rotation, placed, true, true)) continue;
          if (first < 0) first = ring;
          // Nearer rings stay likelier, so the town remains compact.
          candidates.push({ site: candidate, weight: (weight?.(footprint) ?? 1) / (1 + ring - first) });
        }
      }
    }
    if (!candidates.length) return this.findSite(definition, placed, originX, originZ, maxRing, rotation);
    let roll = random() * candidates.reduce((sum, entry) => sum + entry.weight, 0);
    for (const entry of candidates) {
      roll -= entry.weight;
      if (roll <= 0) return entry.site;
    }
    return candidates[candidates.length - 1].site;
  }

  private syncShacks = () => {
    if (this.restoring || this.syncingShacks || !this.settlementReady) return;
    if (game.shelterShortfall() <= 0) return;
    this.syncingShacks = true;
    try {
      const definition = buildings.find((item) => item.id === "shack")!;
      for (let guard = 0; guard < 500 && game.shelterShortfall() > 0; guard++) {
        // Founders' shacks gather around the palace rather than the middle of the map, in
        // irregular clumps: any nearby open spot will do, but one beside another shack is likelier.
        const { placed } = game.getSnapshot();
        const palace = placed.find((building) => building.type === "palace");
        const shacks = placed.filter((building) => building.type === "shack").map(buildingFootprint);
        const random = seededRandom(this.setup.seed * 17 + placed.length);
        const site = this.scatterSite(definition, placed,
          palace ? Math.round(palace.x / GRID_TILE_SIZE) : 0, palace ? Math.round(palace.z / GRID_TILE_SIZE) : 0, random,
          { spread: 4, weight: (footprint) => shacks.some((shack) => footprintsCrowd(footprint, shack, 1)) ? 5 : 1 });
        if (!game.addShack(site.x, site.z)) break;
      }
    } finally {
      this.syncingShacks = false;
    }
  };

  // Trees grow by terrain type: dense in jungle, scattered on grass and along the beach.
  private addTrees() {
    const footprints = game.getSnapshot().placed.map(buildingFootprint);
    const trees = scatterTrees(this.terrain, (x, z) => Math.hypot(x, z) < 30
      || footprints.some((footprint) => footprintIntersectsCircle(footprint, x, z, 3)), this.custom ? 0 : this.map.groves ?? Math.max(0, this.setup.vegetation - usualCover) * 0.07).map(({ tileX, tileZ, description }, instance) => {
      this.terrain.lockTile(tileX, tileZ);
      const tree = new THREE.Vector2(description.x, description.z);
      this.treeSlots.set(tree, { instance, tileX, tileZ });
      this.treeDescriptions.set(tree, description);
      this.trees.push(tree);
      return description;
    });
    this.treeGrove = createTreeGrove(trees);
    this.plantGrove(this.treeGrove.group);
  }

  // Construction crews clear trees standing on the new building's footprint.
  private clearTrees(footprint: GridFootprint) {
    for (let index = this.trees.length - 1; index >= 0; index--) {
      const tree = this.trees[index];
      if (!footprintIntersectsCircle(footprint, tree.x, tree.y, 2)) continue;
      this.removeTree(tree);
    }
  }

  private syncInfoOverlay = () => {
    if (this.restoring || !this.ready) return;
    const { overlay, placed, buildingOperation, farmCrop } = game.getSnapshot();
    const key = [overlay, placed, buildingOperation, farmCrop];
    if (key.every((value, index) => value === this.infoOverlayKey[index])) return;
    this.infoOverlayKey = key;
    if (!overlay) {
      this.infoOverlay.hide();
      return;
    }
    const step = 2;
    const half = this.terrain.half;
    const state = game.getSnapshot();
    this.infoOverlay.clear();
    for (let tx = -half; tx < half; tx += step) {
      for (let tz = -half; tz < half; tz += step) {
        const sample = this.tileSamples(tx, tz, 1, 1)[0];
        if (!sample || sample.height < 0.6) continue;
        const x = (tx + step / 2) * GRID_TILE_SIZE;
        const z = (tz + step / 2) * GRID_TILE_SIZE;
        const score = overlayScore(overlay, state, x, z, sample, farmCrop);
        if (score === null) continue;
        this.infoOverlay.add(tx, tz, step, GRID_TILE_SIZE * step * 0.03, overlayColor(score));
      }
    }
    this.infoOverlay.show();
  };

  /** Builds the base an alliance has just agreed to, on open land a little away from the palace. */
  private syncAllyBases = () => {
    if (this.restoring || !this.ready) return;
    const pending = game.pendingAllyBases();
    if (!pending.length) return;
    const palace = game.getSnapshot().placed.find((building) => building.type === "palace");
    const definition = buildings.find((item) => item.id === "army-base")!;
    for (const ally of pending) {
      const originX = Math.round((palace?.x ?? 0) / GRID_TILE_SIZE) + (ally === "us" ? 24 : -24);
      const originZ = Math.round((palace?.z ?? 0) / GRID_TILE_SIZE) + 18;
      try {
        const site = this.findSite(definition, game.getSnapshot().placed, originX, originZ, 40);
        this.clearTrees(footprintAt(site.x, site.z, ...definition.tiles));
        game.placeAllyBase(ally, site.x, site.z, 0);
      } catch {
        game.notify("No open land was found for the allied base.");
      }
    }
  };

  /**
   * Where marines come ashore to reach a spot: the nearest beach that is clear of buildings
   * and piers, or failing sand any open shore. Gives the edge of the land and where a boat lies.
   */
  private findBeach(x: number, z: number): { land: { x: number; z: number }; sea: { x: number; z: number } } | null {
    const footprints = game.getSnapshot().placed.map(buildingFootprint);
    let best: { land: { x: number; z: number }; sea: { x: number; z: number }; cost: number } | null = null;
    for (let ray = 0; ray < 96; ray++) {
      const angle = ray / 96 * Math.PI * 2;
      const at = (distance: number) => ({ x: x + Math.sin(angle) * distance, z: z + Math.cos(angle) * distance });
      const heightAt = (distance: number) => { const point = at(distance); return this.terrain.heightAt(point.x, point.z) ?? -10; };
      let dry = 0;
      for (let distance = 0; distance < this.terrain.worldSize; distance += 2) {
        const height = heightAt(distance);
        if (height >= 1.2) dry = distance;
        // Open sea, not a pond or a stream.
        if (height >= -0.5 || [8, 16, 24, 40].some((further) => heightAt(distance + further) >= -0.5)) continue;
        const land = at(dry);
        const sea = at(distance + 4);
        const sandy = this.terrain.tileType(Math.floor(land.x / GRID_TILE_SIZE), Math.floor(land.z / GRID_TILE_SIZE)) === "sand";
        const cost = distance + (sandy ? 0 : 120) + (dry < 40 ? 80 : 0);
        if ((!best || cost < best.cost) && !footprints.some((footprint) => footprintIntersectsCircle(footprint, sea.x, sea.z, 24) || footprintIntersectsCircle(footprint, land.x, land.z, 10))) best = { land, sea, cost };
        break;
      }
    }
    return best;
  }

  /** The jungle tile farthest from the palace, clear of buildings: where rebels hide. */
  private findHideout(): THREE.Vector3 | null {
    const palace = game.getSnapshot().placed.find((building) => building.type === "palace");
    if (!palace) return null;
    const footprints = game.getSnapshot().placed.map(buildingFootprint);
    let best: { x: number; z: number; distance: number } | null = null;
    for (let tz = -this.terrain.half; tz < this.terrain.half; tz += 2) {
      for (let tx = -this.terrain.half; tx < this.terrain.half; tx += 2) {
        if (this.terrain.tileType(tx, tz) !== "jungle") continue;
        const x = (tx + 0.5) * GRID_TILE_SIZE;
        const z = (tz + 0.5) * GRID_TILE_SIZE;
        const height = this.terrainHeight(x, z);
        if (height === null || height < 1.2 || footprints.some((footprint) => footprintIntersectsCircle(footprint, x, z, 12))) continue;
        const distance = Math.hypot(x - palace.x, z - palace.z);
        if (!best || distance > best.distance) best = { x, z, distance };
      }
    }
    return best ? new THREE.Vector3(best.x, this.terrainHeight(best.x, best.z) ?? 0, best.z) : null;
  }

  /** The island's own wind, or before it is founded the one its map and seed give. */
  private get wind() {
    return game.getSnapshot().wind ?? this.custom?.wind ?? (launch.map !== "palmarico" ? tradeWind : windForSeed(this.setup.seed));
  }
  private weatherWind = NaN;
  private readonly weather = new Map<number, Climate>();
  /** Rain and drainage of a tile, worked out once. */
  private climate(tx: number, tz: number): Climate {
    const { wind } = this;
    if (wind !== this.weatherWind) {
      this.weather.clear();
      this.weatherWind = wind;
    }
    const key = (tx + 4096) * 8192 + tz;
    let found = this.weather.get(key);
    if (!found) this.weather.set(key, found = climateAt((x, z) => this.terrain.tileType(x, z) ? this.terrain.tileCorners(x, z)[0] : null, tx, tz, wind));
    return found;
  }

  /** Terrain under and around a footprint, one sample per tile. */
  private tileSamples(minX: number, minZ: number, sizeX: number, sizeZ: number): TileSample[] {
    const samples: TileSample[] = [];
    for (let x = minX; x < minX + sizeX; x++) {
      for (let z = minZ; z < minZ + sizeZ; z++) {
        const type = this.terrain.tileType(x, z);
        if (!type) continue;
        const corners = this.terrain.tileCorners(x, z);
        samples.push({ type, height: corners.reduce((sum, height) => sum + height, 0) / 4, ore: veinAt(this.terrain.veins, x, z), ...this.climate(x, z) });
      }
    }
    return samples;
  }

  /** Resource survey for a building about to be placed, taken before the pad is graded. */
  private surveySite(definition: BuildingDefinition, footprint: GridFootprint, rotation: Rotation): SiteSurvey {
    const { minX, minZ, sizeX, sizeZ } = footprint;
    switch (definition.id) {
      case "farm": return { soil: soilSuitability(this.tileSamples(minX - FARM_FIELD_REACH, minZ - FARM_FIELD_REACH, sizeX + FARM_FIELD_REACH * 2, sizeZ + FARM_FIELD_REACH * 2)) };
      case "mine": {
        const center = footprintCenter(footprint);
        return { deposit: mineralDeposit(this.tileSamples(minX - 4, minZ - 4, sizeX + 8, sizeZ + 8), Math.round(center.x), Math.round(center.z)) };
      }
      case "logging-camp": {
        const center = footprintCenter(footprint);
        return { timber: this.trees.filter((tree) => Math.hypot(tree.x - center.x, tree.y - center.z) <= timberRadius
          && !footprintIntersectsCircle(footprint, tree.x, tree.y, 2)).length };
      }
      case "fishermans-wharf": {
        const [dx, dz] = frontDirection(rotation);
        const reach = 8;
        const x0 = dx > 0 ? minX + sizeX : dx < 0 ? minX - reach : minX;
        const z0 = dz > 0 ? minZ + sizeZ : dz < 0 ? minZ - reach : minZ;
        return { fishing: fishingQuality(this.tileSamples(x0, z0, dx ? reach : sizeX, dz ? reach : sizeZ)) };
      }
      case "ranch": {
        const tiles = this.tileSamples(minX - 3, minZ - 3, sizeX + 6, sizeZ + 6);
        return { rain: Math.round(tiles.reduce((sum, tile) => sum + tile.rain!, 0) / Math.max(1, tiles.length) * 100) / 100 };
      }
      default: return {};
    }
  }

  /**
   * Colors each surveyed tile around a farm (for the selected crop) or mine (for ore):
   * green is good, yellow fair, red poor. Other buildings hide the overlay.
   */
  private showQualityTiles(definition: BuildingDefinition, footprint: GridFootprint) {
    const reach = definition.id === "farm" ? FARM_FIELD_REACH : definition.id === "mine" ? 4 : -1;
    if (reach < 0) {
      this.hideQualityTiles();
      return;
    }
    const crop = game.getSnapshot().farmCrop;
    this.qualityTiles.clear();
    for (let x = footprint.minX - reach; x < footprint.minX + footprint.sizeX + reach; x++) {
      for (let z = footprint.minZ - reach; z < footprint.minZ + footprint.sizeZ + reach; z++) {
        const sample = this.tileSamples(x, z, 1, 1)[0];
        if (!sample) continue;
        const score = definition.id === "farm" ? cropTileScore(sample, crop) : oreTileScore(sample);
        this.qualityTiles.add(x, z, 1, GRID_TILE_SIZE * 0.05, score >= 0.7 ? 0x4fc35a : score >= 0.4 ? 0xe8c547 : 0xe0523f);
      }
    }
    this.qualityTiles.show();
  }

  private readonly coverageGroup = new THREE.Group();
  private coverageKey = "";
  private readonly coverageMaterials = {
    good: new THREE.MeshBasicMaterial({ color: 0x8be4b0, transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide }),
    goodDashed: new THREE.MeshBasicMaterial({ color: 0x8be4b0, transparent: true, opacity: 0.6, depthTest: false, side: THREE.DoubleSide }),
    bad: new THREE.MeshBasicMaterial({ color: 0xf08a5d, transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide }),
    faint: new THREE.MeshBasicMaterial({ color: 0xeee3c5, transparent: true, opacity: 0.35, depthTest: false, side: THREE.DoubleSide }),
  };

  /**
   * Rings over the ground showing what a building being placed would cover: service
   * reach, patrol range or power supply in green, crime or pollution reach in orange,
   * and faint rings around existing buildings of the same type to help spacing.
   */
  private showCoverage(type: BuildingType | null, center: THREE.Vector3 | null) {
    const rings = type && center ? coverageRings(type) : [];
    const key = rings.length && center ? `${type}:${Math.round(center.x)},${Math.round(center.z)}:${game.getSnapshot().placed.length}` : "";
    if (key === this.coverageKey) return;
    this.coverageKey = key;
    for (const child of [...this.coverageGroup.children]) {
      this.coverageGroup.remove(child);
      (child as THREE.Mesh).geometry.dispose();
    }
    if (!rings.length || !center || !type) return;
    // A narrow band hugging the ground (WebGL lines are only a pixel wide); dashed rings skip every other piece.
    const circle = (x: number, z: number, radius: number, material: THREE.MeshBasicMaterial) => {
      const dashed = material === this.coverageMaterials.goodDashed;
      const width = material === this.coverageMaterials.faint ? 0.5 : 0.9;
      const segments = Math.max(64, Math.round(radius / 1.5));
      const positions: number[] = [];
      const point = (angle: number, r: number) => {
        const px = x + Math.cos(angle) * r;
        const pz = z + Math.sin(angle) * r;
        return [px, Math.max(0.2, (this.terrainHeight(px, pz) ?? 0) + 0.3), pz];
      };
      for (let i = 0; i < segments; i++) {
        if (dashed && i % 2) continue;
        const a = i / segments * Math.PI * 2;
        const b = (i + 1) / segments * Math.PI * 2;
        const [ai, ao, bi, bo] = [point(a, radius - width / 2), point(a, radius + width / 2), point(b, radius - width / 2), point(b, radius + width / 2)];
        positions.push(...ai, ...ao, ...bo, ...ai, ...bo, ...bi);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      const band = new THREE.Mesh(geometry, material);
      band.renderOrder = 3;
      this.coverageGroup.add(band);
    };
    for (const ring of rings) {
      circle(center.x, center.z, ring.radius, ring.tone === "bad" ? this.coverageMaterials.bad : ring.dashed ? this.coverageMaterials.goodDashed : this.coverageMaterials.good);
    }
    const reach = rings[0].radius;
    for (const building of game.getSnapshot().placed) {
      if (building.type === type) circle(building.x, building.z, reach, this.coverageMaterials.faint);
    }
  }

  private hideQualityTiles() {
    this.qualityTiles.hide();
    this.lastSurveyKey = "";
    this.placementLook = "";
    this.pendingSurvey = null;
  }

  /** One-line summary of a survey for the status bar while placing. */
  private surveyText(survey: SiteSurvey): string | null {
    if (survey.soil) {
      const ranked = farmCrops.map((crop) => [crop, survey.soil![crop] ?? 0] as const).sort((a, b) => b[1] - a[1]);
      return `Soil: ${ranked.slice(0, 3).map(([crop, value]) => `${crop} ${Math.round(value * 100)}%`).join(" · ")}`;
    }
    if (survey.deposit) return `Ore: ${Object.entries(survey.deposit).sort(([, a], [, b]) => b - a).map(([resource, loads]) => `${resource} ${loads} loads`).join(" · ")}`;
    if (survey.timber !== undefined) return `Timber: ${survey.timber} trees within reach`;
    if (survey.rain !== undefined) return `Rain: ${Math.round(survey.rain * 100)}%`;
    if (survey.fishing !== undefined) return `Fishing grounds: ${Math.round(survey.fishing * 100)}%`;
    return null;
  }

  /** Young trees around each logging camp, oldest first, and the spots where others were felled. `slot` is their place in the grove, if they have one. */
  private readonly saplings = new Map<number, Sapling[]>();
  private readonly stumps = new Map<number, Sapling[]>();

  /** Keeps the trees around each logging camp in step with its timber: felled trees vanish, and young ones grow up where they stood. */
  private lastForestryPlaced: WorldBuilding[] | null = null;
  private syncForestry = () => {
    if (this.restoring || !this.ready) return;
    const { placed } = game.getSnapshot();
    if (placed === this.lastForestryPlaced) return;
    this.lastForestryPlaced = placed;
    let planted = false;
    const footprints = placed.map(buildingFootprint);
    // Trees around a camp that is gone stay as they are.
    for (const [id, young] of this.saplings) {
      if (placed.some((building) => building.id === id)) continue;
      for (const sapling of young) if (!this.spotTaken(sapling.at, footprints)) this.addTree(sapling);
      this.saplings.delete(id);
      this.stumps.delete(id);
    }
    for (const camp of placed) {
      if (camp.type !== "logging-camp" || camp.underConstruction || camp.timber === undefined) continue;
      const center = footprintCenter(buildingFootprint(camp));
      const ages = saplingsOf(camp);
      const old = this.saplings.get(camp.id) ?? [];
      const ripe = old.length ? maturedSaplings(old.map((sapling) => sapling.at.grown!), ages) : 0;
      // Those built or sown over come up somewhere else.
      const standing = old.filter((sapling) => {
        if (!this.spotTaken(sapling.at, footprints)) return true;
        if (sapling.slot >= 0) this.treeGrove?.remove(sapling.slot);
        return false;
      });
      const young = standing.slice(ripe);
      for (const sapling of standing.slice(0, ripe)) {
        const { grown: _, ...at } = sapling.at;
        this.addTree({ ...sapling, at });
      }
      const near = this.trees.filter((tree) => Math.hypot(tree.x - center.x, tree.y - center.z) <= timberRadius)
        .sort((a, b) => Math.hypot(a.x - center.x, a.y - center.z) - Math.hypot(b.x - center.x, b.y - center.z));
      const target = Math.floor(camp.timber);
      const stumps = this.stumps.get(camp.id) ?? [];
      for (const tree of near.slice(0, Math.max(0, near.length - target))) {
        stumps.push({ at: this.treeDescriptions.get(tree)!, slot: this.treeSlots.get(tree)!.instance });
        this.removeTree(tree);
      }
      while (young.length < ages.length && stumps.length) {
        const stump = stumps.shift()!;
        if (!this.spotTaken(stump.at, footprints)) young.push(stump);
      }
      this.saplings.set(camp.id, young);
      this.stumps.set(camp.id, stumps);
      if (young.length < ages.length) young.push(...this.freeSpots(camp.id, center, ages.length - young.length, footprints).map((at) => ({ at, slot: -1 })));
      young.length = Math.min(young.length, ages.length);
      young.forEach((sapling, i) => {
        sapling.at = { ...sapling.at, y: this.terrainHeight(sapling.at.x, sapling.at.z) ?? sapling.at.y, grown: ages[i] };
        if (sapling.slot < 0) planted = true;
        else this.treeGrove?.grow(sapling.slot, sapling.at);
      });
      if (near.length < target) for (const at of this.freeSpots(camp.id, center, target - near.length, footprints)) {
        this.addTree({ at, slot: -1 });
        planted = true;
      }
    }
    if (planted) this.rebuildGrove();
  };

  /** Whether a building or a field now covers this spot. */
  private spotTaken(at: TreePosition, footprints: readonly GridFootprint[]) {
    return this.fieldTiles.has(`${Math.floor(at.x / GRID_TILE_SIZE)},${Math.floor(at.z / GRID_TILE_SIZE)}`)
      || footprints.some((footprint) => footprintIntersectsCircle(footprint, at.x, at.z, 2));
  }

  private addTree({ at, slot }: Sapling) {
    const tree = new THREE.Vector2(at.x, at.z);
    const [tileX, tileZ] = [Math.floor(at.x / GRID_TILE_SIZE), Math.floor(at.z / GRID_TILE_SIZE)];
    this.treeSlots.set(tree, { instance: slot, tileX, tileZ });
    this.treeDescriptions.set(tree, at);
    this.terrain.lockTile(tileX, tileZ);
    this.trees.push(tree);
    if (slot >= 0) this.treeGrove?.grow(slot, at);
  }

  private removeTree(tree: THREE.Vector2) {
    const index = this.trees.indexOf(tree);
    if (index < 0) return;
    const slot = this.treeSlots.get(tree)!;
    if (this.treeGrove) this.treeGrove.remove(slot.instance);
    this.terrain.unlockTile(slot.tileX, slot.tileZ);
    this.trees.splice(index, 1);
    const marked = this.residents.markedTrees.has(tree);
    this.residents.treeGone(tree);
    if (marked) this.showTreeMarks();
    this.fieldsChanged = true;
  }

  private showTreeMarks() {
    this.treeMarks.show([...this.residents.markedTrees].map((tree) => this.treeDescriptions.get(tree)!));
  }

  /** Farmers and miners change the land a little each month. */
  private syncMonth = () => {
    if (this.restoring || !this.ready) return;
    const state = game.getSnapshot();
    const month = currentMonthIndex(state);
    if (month === this.lastMonth) return;
    const passed = this.lastMonth >= 0 && month === this.lastMonth + 1;
    this.lastMonth = month;
    if (!passed) return;
    let dug = false;
    state.placed.forEach((building, index) => {
      if (!(state.buildingOperation[index] > 0)) return;
      // With the crop in, farmers clear a tree out of their own fields; laborers are far quicker.
      if (building.type === "farm") {
        const tree = this.fieldTrees.get(building.id)?.[0];
        if (tree) this.removeTree(tree);
      }
      // Strip mines for iron and bauxite leave the ground around them pitted; gold is dug underground.
      if (building.type === "mine" && building.mineResource && building.mineResource !== "gold" && month % 3 === 0) {
        dug = this.terrain.scar(buildingFootprint(building), 5, 6, seededRandom(building.id * 7919 + month), (tx, tz) => this.fieldTiles.has(`${tx},${tz}`)) || dug;
      }
    });
    if (dug) { this.lastOutcropLayout = null; this.syncOreOutcrops(); }
  };

  /** Free tiles near a camp where trees could grow, always the same ones first. */
  private freeSpots(campId: number, center: { x: number; z: number }, count: number, footprints: readonly GridFootprint[]): TreePosition[] {
    const occupied = new Set([...this.trees.map((tree) => ({ x: tree.x, z: tree.y })), ...[...this.saplings.values()].flat().map((sapling) => sapling.at)]
      .map(({ x, z }) => `${Math.floor(x / GRID_TILE_SIZE)},${Math.floor(z / GRID_TILE_SIZE)}`));
    const radius = Math.floor(timberRadius / GRID_TILE_SIZE);
    const cx = Math.floor(center.x / GRID_TILE_SIZE);
    const cz = Math.floor(center.z / GRID_TILE_SIZE);
    const candidates: { tx: number; tz: number; order: number }[] = [];
    for (let tx = cx - radius; tx <= cx + radius; tx++) {
      for (let tz = cz - radius; tz <= cz + radius; tz++) {
        if (Math.hypot(tx - cx, tz - cz) > radius - 1) continue;
        const order = Math.abs(Math.sin(tx * 12.9898 + tz * 78.233 + campId * 3.7) * 43758.5453) % 1;
        candidates.push({ tx, tz, order });
      }
    }
    candidates.sort((a, b) => a.order - b.order);
    const spots: TreePosition[] = [];
    for (const { tx, tz, order } of candidates) {
      if (spots.length >= count) break;
      const type = this.terrain.tileType(tx, tz);
      if (type !== "grass" && type !== "jungle" && type !== "sand") continue;
      if (occupied.has(`${tx},${tz}`) || this.fieldTiles.has(`${tx},${tz}`)) continue;
      const px = (tx + 0.3 + order * 0.4) * GRID_TILE_SIZE;
      const pz = (tz + 0.3 + (1 - order) * 0.4) * GRID_TILE_SIZE;
      if (footprints.some((footprint) => footprintIntersectsCircle(footprint, px, pz, 3))) continue;
      const height = this.terrainHeight(px, pz);
      if (height === null || height < 1.2) continue;
      spots.push({ x: px, y: height, z: pz, seed: order, kind: treeKindForTerrain(type, order) });
    }
    return spots;
  }

  /** Trees stand still, so the scene need not go over them every frame. */
  private plantGrove(group: THREE.Object3D) {
    this.scene.add(group);
    group.updateMatrixWorld(true);
    group.matrixWorldAutoUpdate = false;
  }

  /** Recreates the instanced tree meshes from the current tree list. */
  private rebuildGrove() {
    const descriptions = this.trees.map((tree, instance) => {
      const slot = this.treeSlots.get(tree)!;
      slot.instance = instance;
      return this.treeDescriptions.get(tree)!;
    });
    for (const sapling of [...this.saplings.values()].flat()) sapling.slot = descriptions.push(sapling.at) - 1;
    for (const stump of [...this.stumps.values()].flat()) stump.slot = -1;
    if (this.treeGrove) {
      this.scene.remove(this.treeGrove.group);
      this.disposeBuilding(this.treeGrove.group);
    }
    this.treeGrove = createTreeGrove(descriptions);
    this.plantGrove(this.treeGrove.group);
    this.renderer.shadowMap.needsUpdate = true;
  }

  private validate(point: THREE.Vector3, definition: BuildingDefinition, rotation: Rotation, placedBuildings: PlacedBuilding[] = game.getSnapshot().placed, avoidFields = false, free = false): string | null {
    const footprint = footprintAt(point.x, point.z, ...rotatedTiles(definition.tiles, rotation));
    const error = definition.id === "road" ? this.terrain.roadError(footprint.minX, footprint.minZ)
      : this.terrain.evaluate(footprint, rotation, !!definition.coastal).error;
    if (error) return error;
    // Passers-by step off a construction site by themselves.
    if (definition.id !== "road" && !isPlant(definition.id) && (free || game.getSnapshot().constructionMode === "instant") && this.residents.blocksFootprint(footprint)) return "A resident is in the way.";
    const conflict = placementConflict(definition.id, footprint,
      // The player may plot over shacks: the crew clears them first.
      free || definition.id === "road" ? placedBuildings : placedBuildings.filter((building) => !clearable(building.type)));
    if (conflict) return conflict;
    // Automatic placement keeps to open ground; the player's construction crews clear trees instead.
    if (free && this.trees.some((tree) => footprintIntersectsCircle(footprint, tree.x, tree.y, 2))) return "A tree is in the way.";
    if (avoidFields) {
      for (let x = footprint.minX; x < footprint.minX + footprint.sizeX; x++) {
        for (let z = footprint.minZ; z < footprint.minZ + footprint.sizeZ; z++) {
          if (this.fieldTiles.has(`${x},${z}`)) return "Farm crops are planted here.";
        }
      }
    }
    if (!free && game.getSnapshot().money < buildingCost(definition.id, game.getSnapshot())) return "Not enough treasury funds.";
    return null;
  }

  private layoutSeen: { placed: readonly WorldBuilding[]; layout: string } | null = null;
  /** What stands where. Buildings also change in ways that leave the land around them alone, several times a month. */
  private layoutOf(placed: readonly WorldBuilding[]): string {
    if (this.layoutSeen?.placed !== placed) this.layoutSeen = { placed, layout: placed.map((building) =>
      [building.id, building.type, building.x, building.z, building.rotation, building.underConstruction, building.crop].join()).join(";") };
    return this.layoutSeen!.layout;
  }

  // Farms plant their crops on nearby open tiles, giving way to any building later placed over them.
  /** Boulders marking scattered ore veins, cleared from under buildings. */
  private syncOreOutcrops = () => {
    if (this.restoring || !this.ready) return;
    const { placed } = game.getSnapshot();
    const layout = this.layoutOf(placed);
    if (layout === this.lastOutcropLayout) return;
    this.lastOutcropLayout = layout;
    if (this.oreOutcrops) {
      this.scene.remove(this.oreOutcrops);
      this.oreOutcrops.geometry.dispose();
      (this.oreOutcrops.material as THREE.Material).dispose();
    }
    const footprints = placed.map(buildingFootprint);
    this.oreOutcrops = createOreOutcrops(this.terrain.veins, (x, z) => this.terrainHeight(x, z),
      (x, z) => footprints.some((footprint) => footprintIntersectsCircle(footprint, x, z, 1.5)));
    this.scene.add(this.oreOutcrops);
    this.renderer.shadowMap.needsUpdate = true;
  };

  /** Fields still to be redrawn a stage taller, by farm. */
  private readonly growth = new Map<number, () => void>();
  private growNextField() {
    for (const [id, plant] of this.growth) {
      this.growth.delete(id);
      plant();
      this.renderer.shadowMap.needsUpdate = true;
      return;
    }
  }

  private syncCropFields = () => {
    if (this.restoring) return;
    const state = game.getSnapshot();
    const { placed } = state;
    if (!this.ready) return;
    // Fields are rebuilt when buildings change or a farm's crop reaches its next growth stage.
    const month = currentMonthIndex(state);
    const stages = placed.map((building) => building.type === "farm" ? cropGrowthStage(building, month).toFixed(2) : "").join(",");
    const layout = this.layoutOf(placed);
    if (layout === this.lastFieldLayout && stages === this.lastFieldStages && !this.fieldsChanged) return;
    const growing = layout === this.lastFieldLayout;
    this.growth.clear();
    this.fieldsChanged = false;
    this.lastFieldLayout = layout;
    this.lastFieldStages = stages;
    const treesByTile = new Map<string, THREE.Vector2[]>();
    for (const tree of this.trees) {
      const tile = { x: Math.floor(tree.x / GRID_TILE_SIZE), z: Math.floor(tree.y / GRID_TILE_SIZE) };
      for (let x = tile.x - 1; x <= tile.x + 1; x++) for (let z = tile.z - 1; z <= tile.z + 1; z++) {
        if (!footprintIntersectsCircle({ minX: x, minZ: z, sizeX: 1, sizeZ: 1 }, tree.x, tree.y, 1.5)) continue;
        const key = `${x},${z}`;
        const others = treesByTile.get(key);
        if (others) others.push(tree);
        else treesByTile.set(key, [tree]);
      }
    }
    const drawn = new Set<number>();
    const occupied = new Set<string>();
    for (const building of placed) {
      const footprint = buildingFootprint(building);
      for (let x = footprint.minX; x < footprint.minX + footprint.sizeX; x++) {
        for (let z = footprint.minZ; z < footprint.minZ + footprint.sizeZ; z++) occupied.add(`${x},${z}`);
      }
    }
    const claimed = new Set<string>();
    this.fieldTrees.clear();
    const wooded = new Map<number, number>();
    placed.forEach((building) => {
      if (building.type !== "farm") return;
      const footprint = buildingFootprint(building);
      const candidates: { tile: CropTile; key: string; distance: number; trees: THREE.Vector2[] }[] = [];
      for (let x = footprint.minX - FARM_FIELD_REACH; x < footprint.minX + footprint.sizeX + FARM_FIELD_REACH; x++) {
        for (let z = footprint.minZ - FARM_FIELD_REACH; z < footprint.minZ + footprint.sizeZ + FARM_FIELD_REACH; z++) {
          const key = `${x},${z}`;
          if (occupied.has(key) || claimed.has(key) || !this.plantable(x, z)) continue;
          const tile = { x: (x + 0.5) * GRID_TILE_SIZE, z: (z + 0.5) * GRID_TILE_SIZE };
          candidates.push({ tile, key, distance: Math.hypot(tile.x - building.x, tile.z - building.z), trees: treesByTile.get(key) ?? [] });
        }
      }
      candidates.sort((a, b) => a.distance - b.distance || a.tile.x - b.tile.x || a.tile.z - b.tile.z);
      // The field takes the nearest ground; whatever still has a tree on it goes unplanted.
      const plot = candidates.slice(0, FARM_FIELD_TILES);
      plot.forEach(({ key }) => claimed.add(key));
      const tiles = plot.filter((entry) => !entry.trees.length);
      if (!building.underConstruction) {
        this.fieldTrees.set(building.id, [...new Set(plot.flatMap((entry) => entry.trees))]);
        wooded.set(building.id, plot.length ? 1 - tiles.length / plot.length : 0);
      }
      if (!tiles.length) return;
      drawn.add(building.id);
      const stage = cropGrowthStage(building, month);
      // Most fields are just as they were: only those that changed are drawn again.
      const look = [building.crop, stage.toFixed(2), ...tiles.map(({ tile }) => `${tile.x},${tile.z},${
        [[-2, -2], [2, -2], [-2, 2], [2, 2]].map(([dx, dz]) => this.terrainHeight(tile.x + dx, tile.z + dz)?.toFixed(2)).join()}`)].join("|");
      const last = this.cropFields.get(building.id);
      if (last?.look === look) return;
      const plant = () => {
        if (last) { this.scene.remove(last.field); this.disposeBuilding(last.field); }
        const kit = createKit(false);
        buildCropField(kit, building.crop ?? "corn", tiles.map(({ tile }) => tile), (x, z) => {
          const height = this.terrainHeight(x, z);
          if (height === null) throw new Error("A crop tile extends beyond the island terrain.");
          return height;
        }, stage);
        const field = weatherBuilding(bake(kit.finish()));
        this.cropFields.set(building.id, { look, field });
        this.scene.add(field);
      };
      // The month's growth shows on one farm after another rather than on all at once.
      if (last && growing) this.growth.set(building.id, plant);
      else plant();
    });
    for (const [id, { field }] of this.cropFields) {
      if (drawn.has(id)) continue;
      this.scene.remove(field);
      this.disposeBuilding(field);
      this.cropFields.delete(id);
    }
    this.fieldTiles = claimed;
    queueMicrotask(() => { if (!this.restoring) game.setFieldTrees(wooded); });
  };

  /** What stands in a farm's yard: the month's food, which the town carries off as the month goes by, and loads for the Dock until their cart comes. */
  private readonly harvestAt = (index: number) => {
    const { placed, inventories, foodStocks, buildingProductivity } = game.getSnapshot();
    const building = placed[index];
    const meals = (foodStocks[building.id] ?? 0) + mealsProduced(building, buildingProductivity[index] ?? 0) * (1 - game.monthFraction);
    return harvestCrates(building.crop ?? "corn", meals, inventories[building.id] ?? {}, this.carts.waitingAt(building.id));
  };

  private plantable(tileX: number, tileZ: number) {
    const heights = [[0, 0], [1, 0], [0, 1], [1, 1]]
      .map(([dx, dz]) => this.terrainHeight((tileX + dx) * GRID_TILE_SIZE, (tileZ + dz) * GRID_TILE_SIZE));
    if (heights.some((height) => height === null || height < 1)) return false;
    const values = heights as number[];
    if (Math.max(...values) - Math.min(...values) > 1.5) return false;
    return true;
  }

  private showFootprint(footprint: GridFootprint, invalid: boolean) {
    const points: number[] = [];
    const position = (x: number, z: number) => {
      const worldX = (footprint.minX + x) * GRID_TILE_SIZE;
      const worldZ = (footprint.minZ + z) * GRID_TILE_SIZE;
      return [worldX, (this.terrainHeight(worldX, worldZ) ?? 0) + 0.12, worldZ];
    };
    for (let x = 0; x <= footprint.sizeX; x++) {
      for (let z = 0; z < footprint.sizeZ; z++) points.push(...position(x, z), ...position(x, z + 1));
    }
    for (let z = 0; z <= footprint.sizeZ; z++) {
      for (let x = 0; x < footprint.sizeX; x++) points.push(...position(x, z), ...position(x + 1, z));
    }
    const geometry = this.footprintOutline.geometry;
    const previous = geometry.getAttribute("position");
    if (previous && previous.count === points.length / 3) {
      previous.array.set(points);
      previous.needsUpdate = true;
    } else {
      geometry.dispose();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    }
    this.footprintOutline.geometry.computeBoundingSphere();
    this.footprintOutline.material.color.set(invalid ? 0xe45a45 : 0x8be4b0);
    this.footprintOutline.visible = true;
  }

  private onPointerMove = (event: PointerEvent) => {
    this.lastPointer = { clientX: event.clientX, clientY: event.clientY };
    if (this.bulldozer) { this.bulldoze(event); return; }
    this.updatePlacement(this.lastPointer);
    if (this.roadStroke) {
      if (document.elementFromPoint(event.clientX, event.clientY) === this.renderer.domElement) this.paintRoad();
      else this.lastRoadTile = null;
    }
  };

  private updatePlacement(pointer: { clientX: number; clientY: number }) {
    if (!this.ready || !this.ghost || !this.ghostType) return;
    const mouse = new THREE.Vector2(pointer.clientX / window.innerWidth * 2 - 1, -(pointer.clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(mouse, this.camera);
    const hit = this.groundHit(this.raycaster.ray);
    if (!hit) {
      this.ghost.visible = false;
      this.placement = null;
      this.footprintOutline.visible = false;
      this.hideQualityTiles();
      this.showCoverage(null, null);
      return;
    }
    const definition = buildings.find((item) => item.id === this.ghostType)!;
    const rotation = game.getSnapshot().placementRotation;
    const footprint = footprintAt(hit.point.x, hit.point.z, ...rotatedTiles(definition.tiles, rotation));
    // Nothing changes until the pointer reaches another tile.
    const look = `${definition.id}:${footprint.minX},${footprint.minZ}:${rotation}:${game.getSnapshot().farmCrop}:${this.roadStroke && this.removingRoads}`;
    if (this.ghost.visible && look === this.placementLook && this.placementState === game.getSnapshot()) return;
    const center = footprintCenter(footprint);
    const ground = this.terrainHeight(center.x, center.z);
    const height = ground === null || definition.id === "road" ? ground
      : this.terrain.evaluate(footprint, rotation, !!definition.coastal).height;
    if (height === null) {
      this.ghost.visible = false;
      this.placement = null;
      this.footprintOutline.visible = false;
      this.hideQualityTiles();
      this.showCoverage(null, null);
      return;
    }
    this.placement = new THREE.Vector3(center.x, height, center.z);
    this.ghost.visible = true;
    this.ghost.position.copy(this.placement);
    floatAt(this.ghost, height);
    this.ghost.rotation.y = rotation * Math.PI / 2;
    if (definition.id === "road") {
      this.ghost.position.set(0, 0, 0);
      this.ghost.rotation.y = 0;
      const paving = this.ghost.children[0] as THREE.Mesh;
      paving.geometry.dispose();
      paving.geometry = roadSurfaceGeometry([{ x: footprint.minX, z: footprint.minZ }], this.terrain);
    }
    const invalid = this.ghostType === "road" && this.roadStroke && this.removingRoads
      ? null : this.validate(this.placement, definition, rotation);
    this.showFootprint(footprint, invalid !== null);
    this.showCoverage(this.ghostType, this.placement);
    const surveyKey = `${definition.id}:${footprint.minX},${footprint.minZ}:${rotation}:${game.getSnapshot().farmCrop}`;
    this.pendingSurvey = surveyKey === this.lastSurveyKey ? null : () => {
      this.lastSurveyKey = surveyKey;
      game.setPlacementSurvey(this.surveyText(this.surveySite(definition, footprint, rotation)));
      this.showQualityTiles(definition, footprint);
    };
    this.placementLook = look;
    this.placementState = game.getSnapshot();
    this.ghost.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
        child.material.color.set(invalid ? 0xe45a45 : 0x8be4b0);
      }
    });
  }

  private bulldozer = false;
  private marking: "mark" | "unmark" | "roads" | null = null;
  /** The building pressed on with the bulldozer; it goes once the pointer is let go there. */
  private condemned: { id: number; x: number; y: number } | null = null;
  private readonly bulldozeListeners = new Set<() => void>();

  /** Whether the pointer demolishes buildings, lifts roads and marks trees for the laborers to fell. */
  public get bulldozing() {
    return this.bulldozer;
  }

  public setBulldozing(bulldozing: boolean) {
    if (bulldozing === this.bulldozer) return;
    if (bulldozing) {
      game.select(null);
      game.inspectBuilding(null);
    }
    this.bulldozer = bulldozing;
    this.finishMarking();
    this.footprintOutline.visible = false;
    this.renderer.domElement.style.cursor = bulldozing ? "crosshair" : "";
    for (const listener of this.bulldozeListeners) listener();
  }

  public onBulldozing = (listener: () => void) => {
    this.bulldozeListeners.add(listener);
    return () => { this.bulldozeListeners.delete(listener); };
  };

  private finishMarking() {
    this.condemned = null;
    if (!this.marking) return;
    this.lastRoadTile = null;
    this.marking = null;
    this.controls.enabled = true;
  }

  /** Outlines what the bulldozer would take, and carries on a stroke over roads or trees. */
  private bulldoze(event: PointerEvent) {
    const hit = this.aim(event);
    if (this.marking === "roads") {
      if (!hit) { this.lastRoadTile = null; return; }
      const tile = { x: Math.floor(hit.point.x / GRID_TILE_SIZE), z: Math.floor(hit.point.z / GRID_TILE_SIZE) };
      this.showFootprint({ minX: tile.x, minZ: tile.z, sizeX: 1, sizeZ: 1 }, true);
      if (this.lastRoadTile?.x === tile.x && this.lastRoadTile.z === tile.z) return;
      const error = game.removeRoadTiles(continuousTiles(this.lastRoadTile ?? tile, tile));
      this.lastRoadTile = tile;
      if (error) { game.notify(error); this.finishMarking(); }
      return;
    }
    const target = this.marking ? null : this.buildingAt(hit) ?? this.roadAt(event);
    if (target !== null) {
      const building = game.getSnapshot().placed[target];
      if (game.demolitionUnavailableReason(building.id)) this.footprintOutline.visible = false;
      else this.showFootprint(buildingFootprint(building), true);
      return;
    }
    this.markTrees(hit);
  }

  /** Marks (or with Shift, unmarks) the trees in the three-tile square under the pointer. */
  private markTrees(hit: ReturnType<GameScene["groundHit"]>) {
    if (!hit) { this.footprintOutline.visible = false; return; }
    const brush = footprintAt(hit.point.x, hit.point.z, 3, 3);
    this.showFootprint(brush, false);
    if (!this.marking) return;
    const { markedTrees } = this.residents;
    const before = markedTrees.size;
    for (const tree of this.trees) {
      if (!footprintIntersectsCircle(brush, tree.x, tree.y, 0.5)) continue;
      if (this.marking === "mark") markedTrees.add(tree);
      else markedTrees.delete(tree);
    }
    if (markedTrees.size !== before) this.showTreeMarks();
  }

  private onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    if (this.bulldozer) {
      const target = this.buildingAt(this.aim(event)) ?? this.roadAt(event);
      const building = target === null ? null : game.getSnapshot().placed[target];
      if (building && building.type !== "road") {
        this.condemned = { id: building.id, x: event.clientX, y: event.clientY };
        return;
      }
      this.marking = event.shiftKey ? "unmark" : building ? "roads" : "mark";
      this.lastRoadTile = null;
      this.controls.enabled = false;
      this.bulldoze(event);
      return;
    }
    this.pointerDown = { x: event.clientX, y: event.clientY };
    if (game.getSnapshot().selected === "road" && !(game.getSnapshot().paused && this.thingAt(event)?.building)) {
      this.roadStroke = true;
      this.roadDragged = false;
      this.removingRoads = event.shiftKey;
      this.lastRoadTile = null;
      this.controls.enabled = false;
      this.updatePlacement(event);
      this.paintRoad();
    }
  };

  private aim(event: PointerEvent) {
    const mouse = new THREE.Vector2(event.clientX / window.innerWidth * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(mouse, this.camera);
    return this.groundHit(this.raycaster.ray);
  }

  /** The citizen, tourist or building standing under the pointer, whichever is nearest. */
  private thingAt(event: PointerEvent): { citizenId?: number; touristId?: number; building?: number } | null {
    const ground = this.aim(event);
    const building = this.raycaster.intersectObjects(this.placedModels, true)[0];
    const visible = (hit: { distance: number }) => (!building || building.distance > hit.distance) && (!ground || ground.distance > hit.distance);
    // A teamster pushing a handcart is the same citizen, so clicking the cart inspects them.
    const person = [this.residents.pick(this.raycaster), this.carts.pick(this.raycaster), this.shipLoading.pick(this.raycaster)]
      .flatMap((hit) => hit ? [hit] : []).sort((a, b) => a.distance - b.distance)[0];
    if (person && visible(person)) return { citizenId: person.citizenId };
    // Tourists walking about can be clicked too, while they are still on the island.
    const tourist = this.touristWalkers.pick(this.raycaster);
    if (tourist && visible(tourist) && game.getSnapshot().visitors.some((entry) => entry.id === tourist.touristId)) return { touristId: tourist.touristId };
    const index = this.buildingAt(ground, building);
    return index === null ? null : { building: index };
  }

  /** The building in front of the ground the raycaster is aimed at. */
  private buildingAt(ground: ReturnType<GameScene["groundHit"]>, hit = this.raycaster.intersectObjects(this.placedModels, true)[0]): number | null {
    let object: THREE.Object3D | null = hit && (!ground || hit.distance < ground.distance) ? hit.object : null;
    while (object && object.userData.buildingIndex === undefined) object = object.parent;
    return object ? object.userData.buildingIndex : null;
  }

  /** The road under the pointer. Roads have no shape of their own to hit: they lie on the ground. */
  private roadAt(event: PointerEvent): number | null {
    const ground = this.aim(event);
    if (!ground) return null;
    const index = game.getSnapshot().placed.findIndex((site) => site.type === "road"
      && Math.floor(site.x / GRID_TILE_SIZE) === Math.floor(ground.point.x / GRID_TILE_SIZE)
      && Math.floor(site.z / GRID_TILE_SIZE) === Math.floor(ground.point.z / GRID_TILE_SIZE));
    return index < 0 ? null : index;
  }

  private finishRoadStroke() {
    if (!this.roadStroke) return;
    this.roadStroke = false;
    this.removingRoads = false;
    this.lastRoadTile = null;
    this.pointerDown = null;
    this.controls.enabled = true;
  }

  private paintRoad() {
    if (!this.placement || game.getSnapshot().selected !== "road") return;
    const tile = { x: Math.floor(this.placement.x / GRID_TILE_SIZE), z: Math.floor(this.placement.z / GRID_TILE_SIZE) };
    if (this.lastRoadTile?.x === tile.x && this.lastRoadTile.z === tile.z) return;
    if (!this.roadDragged && !this.removingRoads) {
      const [from, to] = [this.pointerDown, this.lastPointer];
      if (!this.lastRoadTile) { this.lastRoadTile = tile; return; }
      if (from && to && Math.hypot(to.clientX - from.x, to.clientY - from.y) <= 5) return;
      this.roadDragged = true;
    }
    const tiles = continuousTiles(this.lastRoadTile ?? tile, tile);
    if (this.removingRoads) {
      const error = game.removeRoadTiles(tiles);
      if (error) { game.notify(error); this.finishRoadStroke(); return; }
    } else {
      const definition = buildings.find((item) => item.id === "road")!;
      const covered = new Set(game.getSnapshot().placed.filter((site) => site.type === "road")
        .map((site) => `${Math.floor(site.x / GRID_TILE_SIZE)},${Math.floor(site.z / GRID_TILE_SIZE)}`));
      const fresh = tiles.filter((tile) => !covered.has(`${tile.x},${tile.z}`));
      // Whatever is in the way is passed over, and the road carries on beyond it.
      let error: string | null = null;
      const open = fresh.filter((tile) => {
        const center = footprintCenter({ minX: tile.x, minZ: tile.z, sizeX: 1, sizeZ: 1 });
        const problem = this.validate(new THREE.Vector3(center.x, 0, center.z), definition, 0);
        error ??= problem;
        return !problem;
      });
      if (open.length) error = game.placeRoadTiles(open) ?? error;
      if (error) game.notify(error);
      open.forEach((tile) => this.clearTrees({ minX: tile.x, minZ: tile.z, sizeX: 1, sizeZ: 1 }));
    }
    this.lastRoadTile = tile;
    if (this.lastPointer) this.updatePlacement(this.lastPointer);
  }

  private onPointerUp = (event: PointerEvent) => {
    if (this.bulldozer) {
      if (event.button !== 0) return;
      const { condemned } = this;
      this.finishMarking();
      if (!condemned || Math.hypot(event.clientX - condemned.x, event.clientY - condemned.y) > 5) return;
      const error = event.shiftKey ? game.cancelDemolition(condemned.id) : game.demolishBuilding(condemned.id);
      if (error) game.notify(error);
      this.bulldoze(event);
      return;
    }
    if (this.roadStroke && event.button === 0) { this.finishRoadStroke(); return; }
    const down = this.pointerDown;
    this.pointerDown = null;
    if (!down || event.button !== 0 || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
    const { selected: type, targetingEdict, paused } = game.getSnapshot();
    if (targetingEdict) {
      const person = this.thingAt(event)?.citizenId;
      const error = person === undefined ? "Click a visible citizen, not the ground or a building. Esc cancels without payment." : game.issueEdict(targetingEdict, person);
      if (error) game.notify(error);
      return;
    }
    // While paused, whoever or whatever is clicked shows itself, even with a building still in hand.
    const thing = !type || paused ? this.thingAt(event) : null;
    if (!type || thing) {
      if (thing?.citizenId !== undefined) game.inspectCitizen(thing.citizenId);
      else if (thing?.touristId !== undefined) game.inspectTourist(thing.touristId);
      else game.inspectBuilding(thing?.building ?? this.roadAt(event));
      return;
    }
    if (!this.placement) return;
    const definition = buildings.find((item) => item.id === type)!;
    const invalid = this.validate(this.placement, definition, game.getSnapshot().placementRotation);
    if (invalid) {
      game.notify(invalid);
      return;
    }
    const footprint = footprintAt(this.placement.x, this.placement.z, ...rotatedTiles(definition.tiles, game.getSnapshot().placementRotation));
    const trees = this.trees.filter((tree) => footprintIntersectsCircle(footprint, tree.x, tree.y, 2)).length;
    const survey = this.surveySite(definition, footprint, game.getSnapshot().placementRotation);
    if (game.place(type, this.placement.x, this.placement.z, trees, survey)) {
      // Construction crews fell trees during the clearing phase; instant placement clears them now.
      const placed = game.getSnapshot().placed;
      if (!placed[placed.length - 1]?.underConstruction) this.clearTrees(footprint);
      this.onPointerMove(event);
    }
  };

  private onPointerLeave = () => {
    this.finishMarking();
    this.finishRoadStroke();
    this.pointerDown = null;
    this.placement = null;
    if (this.ghost) this.ghost.visible = false;
    this.footprintOutline.visible = false;
    this.hideQualityTiles();
  };
}

export default GameScene;

/** A small deterministic random sequence (mulberry32) for repeatable layouts. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
