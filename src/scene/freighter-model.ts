import * as THREE from "three";

/**
 * An original container feeder ship: a long pale-blue hull with a dark red boot-topping
 * band, a raised flared bow and a flat transom stern; stacks of corrugated containers
 * between red lashing frames; and a tall white accommodation block aft with bridge wings,
 * a black-topped funnel, a radar mast and an orange lifeboat. At night its windows glow
 * and it shows red (port) and green (starboard) sidelights, white masthead and stern
 * lights and deck floodlights. The bow points along +z so `lookAt` aims it at its
 * destination.
 */
export const LENGTH = 24;
export const BEAM = 5;
export const DECK = 1.7;
/** Full length of the foam trail behind the stern at sea speed. */
const WAKE_LENGTH = 30;
/** Containers: width across the ship, height and length; at a ship's usual scale they stand as tall as a person. */
const BOX_W = 1.32;
const BOX_H = 1.2;
const BOX_L = 1.7;

/** Top-view hull outline, bow at +z, scaled toward the centre by `inset`. */
export function hullShape(inset = 0) {
  const half = BEAM / 2 - inset;
  const stern = -LENGTH / 2 + inset;
  const bow = LENGTH / 2 - inset;
  const shape = new THREE.Shape();
  // Shape space (x, y) becomes world (x, -z) once the extrusion is stood upright, so the
  // bow is drawn at negative y. A long fine entry, parallel sides and a square transom.
  shape.moveTo(-half, -(bow - 6));
  shape.bezierCurveTo(-half, -(bow - 2.4), -half * 0.35, -(bow - 0.4), 0, -bow);
  shape.bezierCurveTo(half * 0.35, -(bow - 0.4), half, -(bow - 2.4), half, -(bow - 6));
  shape.lineTo(half, -(stern + 0.6));
  shape.quadraticCurveTo(half, -stern, half - 0.5, -stern);
  shape.lineTo(-half + 0.5, -stern);
  shape.quadraticCurveTo(-half, -stern, -half, -(stern + 0.6));
  shape.closePath();
  return shape;
}

export function upright(geometry: THREE.BufferGeometry, y: number) {
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, y, 0);
  return geometry;
}

/** Vertical ribs for container sides, tinted per container by instance colour. */
function corrugatedTexture(): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 16;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 64, 16);
  for (let x = 0; x < 64; x += 4) {
    context.fillStyle = "#c9c9c9";
    context.fillRect(x, 0, 1.5, 16);
  }
  context.fillStyle = "#9a9a9a";
  context.fillRect(0, 0, 64, 1);
  context.fillRect(0, 15, 64, 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(2, 1);
  return texture;
}

const lit = (color: number, emissive: number) => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0, roughness: 0.4 });
let containerMaterial: THREE.MeshStandardMaterial | null = null;
export const shipMaterials = {
  hull: new THREE.MeshStandardMaterial({ color: 0x4f8fc2, roughness: 0.55 }),
  bootTop: new THREE.MeshStandardMaterial({ color: 0x7e2a24, roughness: 0.8 }),
  bootLine: new THREE.MeshStandardMaterial({ color: 0xf0ede4, roughness: 0.6 }),
  deck: new THREE.MeshStandardMaterial({ color: 0x8a5145, roughness: 0.9 }),
  lashing: new THREE.MeshStandardMaterial({ color: 0xc0503a, roughness: 0.7 }),
  rail: new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.6 }),
  white: new THREE.MeshStandardMaterial({ color: 0xeceae2, roughness: 0.55 }),
  gallery: new THREE.MeshStandardMaterial({ color: 0x8d918f, roughness: 0.7 }),
  funnel: new THREE.MeshStandardMaterial({ color: 0xbfd9e8, roughness: 0.5 }),
  black: new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.7 }),
  mast: new THREE.MeshStandardMaterial({ color: 0xdedbd1, roughness: 0.5 }),
  lifeboat: new THREE.MeshStandardMaterial({ color: 0xf07a2a, roughness: 0.5 }),
  window: lit(0x26343f, 0xffd08a),
  port: lit(0x5a1712, 0xff2a1a),
  starboard: lit(0x10461f, 0x2aff5a),
  white_light: lit(0xd8d4c8, 0xfff4d8),
  flood: lit(0xd8d4c8, 0xfff0c0),
};
const nightMaterials: [THREE.MeshStandardMaterial, number][] = [
  [shipMaterials.window, 1.1], [shipMaterials.port, 2.2], [shipMaterials.starboard, 2.2], [shipMaterials.white_light, 2.2], [shipMaterials.flood, 1.6],
];

/** Mixed container colours: blues, greys, salmon, rust, green and navy. */
const containerColours = [0x3f6fae, 0xc9c6bd, 0xd5776a, 0xc6662c, 0x4f9e5e, 0x2e3f72, 0xb8b4aa, 0x5a86c0, 0xb5463c];

function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

/** `scale` sizes the whole ship: 1 is a 24 × 5 hull. */
export function createFreighter(seed = 1, scale = 1): THREE.Group {
  const ship = new THREE.Group();
  const random = seeded(seed * 7919 + 17);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    ship.add(mesh);
    return mesh;
  };
  const box = (material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, shadow = true) =>
    add(new THREE.BoxGeometry(w, h, d), material, x, y, z, shadow);
  const bevel = { bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2, curveSegments: 20 };

  // Hull: dark red below the waterline, a thin white boot line, pale-blue topsides.
  add(upright(new THREE.ExtrudeGeometry(hullShape(0.2), { depth: 0.6, ...bevel }), -0.55), shipMaterials.bootTop);
  add(upright(new THREE.ExtrudeGeometry(hullShape(0.06), { depth: 0.08, bevelEnabled: false, curveSegments: 20 }), 0.05), shipMaterials.bootLine);
  add(upright(new THREE.ExtrudeGeometry(hullShape(0), { depth: DECK - 0.25, ...bevel }), 0.12), shipMaterials.hull);
  add(upright(new THREE.ExtrudeGeometry(hullShape(0.18), { depth: 0.05, bevelEnabled: false, curveSegments: 20 }), DECK), shipMaterials.deck);
  // Raised forecastle: the bow sweeps up above the deck line.
  const forecastle = new THREE.Shape();
  const fore = hullShape(0).getPoints(80).filter((point) => -point.y > LENGTH / 2 - 4.2);
  forecastle.setFromPoints(fore);
  add(upright(new THREE.ExtrudeGeometry(forecastle, { depth: 0.75, bevelEnabled: false }), DECK - 0.1), shipMaterials.hull);
  add(upright(new THREE.ExtrudeGeometry(forecastle, { depth: 0.05, bevelEnabled: false }), DECK + 0.66), shipMaterials.deck);
  // A low white rail along the deck edge.
  const rail = new THREE.Shape();
  rail.add(hullShape(0.05));
  rail.holes.push(new THREE.Path(hullShape(0.14).getPoints(60).reverse()));
  add(upright(new THREE.ExtrudeGeometry(rail, { depth: 0.22, bevelEnabled: false, curveSegments: 20 }), DECK + 0.02), shipMaterials.rail, 0, 0, 0, false);

  // Container bays forward of the accommodation, separated by red lashing bridges.
  const containers: { x: number; y: number; z: number; colour: number }[] = [];
  // Amidships the deck is left clear for the gangway and the hatch.
  const rows = 3;
  const bays = [-4.6, 3.2, 5.0, 6.75];
  for (const [bayIndex, z] of bays.entries()) {
    box(shipMaterials.lashing, 0, DECK + 0.35, z - BOX_L / 2 - 0.06, BEAM - 0.5, 0.7, 0.1);
    for (const x of [-BEAM / 2 + 0.35, BEAM / 2 - 0.35]) box(shipMaterials.lashing, x, DECK + 0.45, z - BOX_L / 2 - 0.06, 0.12, 0.9, 0.12);
    // The forward bays narrow with the bow.
    const across = bayIndex >= bays.length - 1 ? rows - 1 : rows;
    for (let row = 0; row < across; row++) {
      const x = (row - (across - 1) / 2) * (BOX_W + 0.04);
      const tiers = 1 + Math.floor(random() * 1.9);
      for (let tier = 0; tier < tiers; tier++) {
        containers.push({ x, y: DECK + 0.08 + BOX_H / 2 + tier * (BOX_H + 0.02), z, colour: containerColours[Math.floor(random() * containerColours.length)] });
      }
    }
  }
  // The open hatch, with a dark hold below.
  box(shipMaterials.lashing, 0, DECK + 0.14, -0.6, 2.3, 0.28, 3.6);
  box(shipMaterials.black, 0, DECK + 0.285, -0.6, 2.0, 0.02, 3.3, false);
  containerMaterial ??= new THREE.MeshStandardMaterial({ map: corrugatedTexture(), roughness: 0.75 });
  const stack = new THREE.InstancedMesh(new THREE.BoxGeometry(BOX_W, BOX_H, BOX_L), containerMaterial, containers.length);
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  containers.forEach((container, index) => {
    matrix.makeTranslation(container.x, container.y, container.z);
    stack.setMatrixAt(index, matrix);
    stack.setColorAt(index, colour.setHex(container.colour).offsetHSL(0, 0, (random() - 0.5) * 0.06));
  });
  stack.castShadow = true;
  stack.receiveShadow = true;
  ship.add(stack);

  // Accommodation block aft: three stepped decks with grey galleries and window rows.
  const blockZ = -7.6;
  const levels = [
    { w: 4.4, d: 3.4 }, { w: 4.0, d: 3.2 }, { w: 3.7, d: 2.9 },
  ];
  const windowGeometry = new THREE.BoxGeometry(0.34, 0.4, 0.04);
  const sideWindowGeometry = new THREE.BoxGeometry(0.04, 0.4, 0.34);
  const windows: THREE.Matrix4[] = [];
  const sideWindows: THREE.Matrix4[] = [];
  let y = DECK;
  for (const [level, { w, d }] of levels.entries()) {
    const height = 1.15;
    box(shipMaterials.white, 0, y + height / 2, blockZ, w, height, d);
    box(shipMaterials.gallery, 0, y + height + 0.03, blockZ, w + 0.3, 0.06, d + 0.3, false);
    for (let x = -w / 2 + 0.4; x <= w / 2 - 0.35; x += 0.72) {
      if (random() < 0.85) windows.push(new THREE.Matrix4().makeTranslation(x, y + 0.68, blockZ + d / 2 + 0.02));
    }
    for (let z = -d / 2 + 0.4; z <= d / 2 - 0.35; z += 0.72) {
      for (const side of [-1, 1]) if (random() < 0.8) sideWindows.push(new THREE.Matrix4().makeTranslation(side * (w / 2 + 0.02), y + 0.68, blockZ + z));
    }
    y += height + 0.06;
    if (level === levels.length - 1) break;
  }
  // Bridge on top: a wide wheelhouse with a band of glass and wings out to the ship's sides.
  const bridgeY = y;
  box(shipMaterials.white, 0, bridgeY + 0.35, blockZ + 0.3, 3.8, 0.7, 2.0);
  box(shipMaterials.window, 0, bridgeY + 0.42, blockZ + 1.31, 3.7, 0.3, 0.04, false);
  box(shipMaterials.white, 0, bridgeY + 0.25, blockZ + 0.9, BEAM + 0.1, 0.12, 0.8);
  for (const side of [-1, 1]) box(shipMaterials.rail, side * (BEAM / 2), bridgeY + 0.45, blockZ + 0.9, 0.06, 0.3, 0.8, false);
  box(shipMaterials.gallery, 0, bridgeY + 0.74, blockZ + 0.3, 4.0, 0.06, 2.2, false);
  const windowMesh = new THREE.InstancedMesh(windowGeometry, shipMaterials.window, windows.length);
  windows.forEach((transform, index) => windowMesh.setMatrixAt(index, transform));
  ship.add(windowMesh);
  const sideWindowMesh = new THREE.InstancedMesh(sideWindowGeometry, shipMaterials.window, sideWindows.length);
  sideWindows.forEach((transform, index) => sideWindowMesh.setMatrixAt(index, transform));
  ship.add(sideWindowMesh);

  // Funnel behind the bridge: pale blue with a black top, and a radar mast in front.
  box(shipMaterials.funnel, 0, bridgeY + 0.75, blockZ - 1.0, 1.3, 1.5, 1.0);
  box(shipMaterials.black, 0, bridgeY + 1.58, blockZ - 1.0, 1.32, 0.2, 1.02);
  add(new THREE.CylinderGeometry(0.06, 0.08, 1.8, 8), shipMaterials.mast, 0, bridgeY + 1.65, blockZ + 0.3);
  box(shipMaterials.mast, 0, bridgeY + 2.2, blockZ + 0.3, 1.2, 0.05, 0.05, false);
  box(shipMaterials.mast, 0, bridgeY + 2.45, blockZ + 0.45, 0.9, 0.06, 0.16, false);
  // Mooring deck at the stern and an orange lifeboat in davits on the port quarter.
  box(shipMaterials.white, BEAM / 2 - 0.55, DECK + 0.45, -LENGTH / 2 + 1.6, 0.5, 0.9, 1.2);
  const boat = add(new THREE.CapsuleGeometry(0.32, 1.3, 4, 10), shipMaterials.lifeboat, BEAM / 2 - 0.25, DECK + 1.15, -LENGTH / 2 + 2.0);
  boat.rotation.x = Math.PI / 2 + 0.25;
  // Foremast on the forecastle.
  add(new THREE.CylinderGeometry(0.05, 0.07, 1.6, 8), shipMaterials.mast, 0, DECK + 1.5, LENGTH / 2 - 2.0);

  // Lights: red to port (+x when facing the bow), green to starboard, white masthead,
  // foremast and stern lights, and floodlights on the bridge front looking over the cargo.
  const lamp = (material: THREE.Material, x: number, ly: number, z: number, size = 0.13) =>
    add(new THREE.SphereGeometry(size, 8, 6), material, x, ly, z, false);
  lamp(shipMaterials.port, BEAM / 2 + 0.02, bridgeY + 0.5, blockZ + 0.9);
  lamp(shipMaterials.starboard, -BEAM / 2 - 0.02, bridgeY + 0.5, blockZ + 0.9);
  lamp(shipMaterials.white_light, 0, bridgeY + 2.6, blockZ + 0.3);
  lamp(shipMaterials.white_light, 0, DECK + 2.35, LENGTH / 2 - 2.0);
  lamp(shipMaterials.white_light, 0, DECK + 0.5, -LENGTH / 2 - 0.05, 0.1);
  for (const x of [-1.2, 1.2]) lamp(shipMaterials.flood, x, bridgeY + 0.15, blockZ + 1.75, 0.1);
  const deckLight = new THREE.PointLight(0xffe2b0, 0, 16 * scale, 2);
  deckLight.position.set(0, bridgeY + 1.2, blockZ + 5);
  deckLight.name = "deck-light";
  ship.add(deckLight);
  const cabinLight = new THREE.PointLight(0xffc580, 0, 9 * scale, 2);
  cabinLight.position.set(0, bridgeY - 1, blockZ + 2.6);
  cabinLight.name = "cabin-light";
  ship.add(cabinLight);

  addFoam(ship);
  ship.scale.setScalar(scale);
  return ship;
}

/** The wake and bow wave every hull carries, set going by `setWake`. */
export function addFoam(ship: THREE.Group) {
  // Foam: a churning V-shaped wake trailing the stern and a bow wave, both fading with speed.
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(14, WAKE_LENGTH, 1, 1), wakeMaterial());
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.06, -LENGTH / 2 - WAKE_LENGTH / 2 + 0.4);
  wake.name = "wake";
  wake.renderOrder = 1;
  ship.add(wake);
  const bowWave = new THREE.Mesh(new THREE.PlaneGeometry(BEAM + 3, 6), new THREE.MeshBasicMaterial({
    map: foamTexture("bow"), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
  }));
  bowWave.rotation.x = -Math.PI / 2;
  bowWave.position.set(0, 0.07, LENGTH / 2 - 1.6);
  bowWave.name = "bow-wave";
  bowWave.renderOrder = 1;
  ship.add(bowWave);
}

/**
 * A procedural wake: churned propeller foam down the middle that drifts away from the stern,
 * two rippling Kelvin arms spreading out behind, and faint transverse swells between them.
 * The foam pattern moves with `uTime`, so the water never looks frozen.
 */
export function wakeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uSpeed: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uSpeed;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float total = 0.0;
        float amplitude = 0.55;
        for (int i = 0; i < 4; i++) { total += noise(p) * amplitude; p *= 2.03; amplitude *= 0.5; }
        return total;
      }
      void main() {
        // vUv.y is 0 at the stern and 1 at the far end of the trail; x is 0 on the centreline.
        float d = vUv.y;
        float x = abs(vUv.x - 0.5) * 2.0;
        // Foam flows back from the stern as the ship pushes on.
        float flow = d * 9.0 - uTime * (0.6 + 1.4 * uSpeed);
        // Centre trail: wide, bubbling foam that spreads and breaks up with distance.
        float trailWidth = 0.08 + d * 0.32;
        float churn = fbm(vec2(vUv.x * 10.0 + sin(flow * 0.7) * 0.3, flow * 1.6));
        float trail = smoothstep(trailWidth, trailWidth * 0.25, x) * smoothstep(0.32, 0.75, churn + (1.0 - d) * 0.25);
        // Kelvin arms: thin wavering lines diverging from the stern.
        float arm = 0.14 + d * 0.8 + sin(d * 38.0 - uTime * 2.6) * 0.012 + (noise(vec2(d * 30.0, uTime * 0.8)) - 0.5) * 0.03;
        float armWidth = 0.025 + d * 0.03;
        float arms = exp(-pow((x - arm) / armWidth, 2.0)) * (0.55 + 0.45 * noise(vec2(d * 60.0 - uTime * 3.0, x * 4.0)));
        // Transverse swells: soft bands between the arms that roll away from the ship.
        float inside = smoothstep(arm, arm - 0.12, x);
        float swells = inside * pow(0.5 + 0.5 * sin(d * 70.0 - uTime * 3.4), 6.0) * 0.35;
        float fade = pow(1.0 - d, 1.3) * smoothstep(0.0, 0.03, d + 0.01);
        float alpha = (trail * 0.75 + arms * 0.8 + swells) * fade * uOpacity;
        gl_FragColor = vec4(vec3(0.97, 0.99, 1.0), alpha);
      }`,
  });
}

/** Sets the foam to the ship's speed, 0 when stopped to 1 at full speed; `time` animates it. */
export function setWake(ship: THREE.Object3D, speed: number, time = 0) {
  const s = Math.max(0, Math.min(1, speed));
  const moving = s > 0.02;
  // The trail stays short and steady near the dock and stretches out to full size at sea,
  // anchored at the stern so it never reaches back over the shore.
  const wake = ship.getObjectByName("wake") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined;
  if (wake) {
    const length = 0.12 + 0.88 * s ** 1.5;
    const width = 0.45 + 0.55 * s;
    wake.scale.set(width, length, 1);
    wake.position.z = -LENGTH / 2 + 0.4 - WAKE_LENGTH * length / 2;
    const material = wake.material as unknown as THREE.ShaderMaterial;
    material.uniforms.uOpacity.value = moving ? 0.55 + 0.4 * s : 0;
    material.uniforms.uSpeed.value = s;
    material.uniforms.uTime.value = time;
    wake.visible = moving;
  }
  const bow = ship.getObjectByName("bow-wave") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined;
  if (bow) {
    // The bow wave surges and slackens a little as the hull rides the swell.
    bow.scale.setScalar((0.6 + 0.4 * s) * (1 + Math.sin(time * 2.1) * 0.06));
    bow.material.opacity = moving ? 0.25 + 0.35 * s : 0;
    bow.visible = moving;
  }
}

/** Kept for callers that only toggle the wake. */
export function setUnderWay(ship: THREE.Object3D, underWay: boolean) {
  setWake(ship, underWay ? 1 : 0);
}

const foamTextures = new Map<string, THREE.Texture | null>();
/**
 * Soft foam drawn on a canvas: the wake is a turbulent centre trail between two thin
 * diverging arms that fade with distance; the bow wave is a crescent of spray.
 */
function foamTexture(kind: "wake" | "bow"): THREE.Texture | null {
  if (foamTextures.has(kind)) return foamTextures.get(kind)!;
  if (typeof document === "undefined") {
    foamTextures.set(kind, null);
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const random = seeded(kind === "wake" ? 5 : 9);
  if (kind === "wake") {
    // y = 0 is the far end of the trail, y = 256 the stern.
    for (let i = 0; i < 900; i++) {
      const along = random();
      const y = 256 - along * 256;
      const fade = (1 - along) ** 1.6;
      const spread = 6 + along * 20;
      const x = 64 + (random() - 0.5) * spread * 2;
      context.fillStyle = `rgba(255,255,255,${0.3 * fade})`;
      context.beginPath();
      context.arc(x, y, 1.5 + random() * 3, 0, Math.PI * 2);
      context.fill();
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 260; i++) {
        const along = random();
        const y = 256 - along * 256;
        const fade = (1 - along) ** 1.3;
        const x = 64 + side * (8 + along * 54) + (random() - 0.5) * 3;
        context.fillStyle = `rgba(255,255,255,${0.55 * fade})`;
        context.beginPath();
        context.arc(x, y, 0.8 + random() * 1.6, 0, Math.PI * 2);
        context.fill();
      }
    }
  } else {
    for (let i = 0; i < 500; i++) {
      const angle = Math.PI * (0.15 + random() * 0.7);
      const radius = 70 + random() * 26;
      const x = 64 + Math.cos(angle) * radius * 0.62;
      const y = 40 + Math.sin(angle) * radius * 1.6;
      context.fillStyle = `rgba(255,255,255,${0.12 + random() * 0.18})`;
      context.beginPath();
      context.arc(x, Math.min(250, y), 1 + random() * 2.5, 0, Math.PI * 2);
      context.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  foamTextures.set(kind, texture);
  return texture;
}

/** Turns the ship's lights up as night falls (`night` 0 by day to 1 at midnight). */
export function setShipLights(ship: THREE.Object3D, night: number) {
  for (const [material, strength] of nightMaterials) material.emissiveIntensity = night * strength;
  const deck = ship.getObjectByName("deck-light") as THREE.PointLight | undefined;
  const cabin = ship.getObjectByName("cabin-light") as THREE.PointLight | undefined;
  if (deck) deck.intensity = night * 14 * ship.scale.x ** 2;
  if (cabin) cabin.intensity = night * 6 * ship.scale.x ** 2;
}
