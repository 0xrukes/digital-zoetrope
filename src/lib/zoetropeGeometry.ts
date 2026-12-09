import * as THREE from 'three';

// Zoetrope shared physical dimensions (world units, scaled ~10x to mm on STL export)
export const DRUM_OUTER_RADIUS = 1.85;
export const DRUM_INNER_RADIUS = 1.77;
export const DRUM_TOTAL_HEIGHT = 1.24;
export const SLIT_BOTTOM_Y = 0.72; // relative to drum bottom (y = 0)
export const SLIT_TOP_Y = 1.21;
export const SLIT_COUNT = 12;
export const SLIT_ANGLE = (Math.PI * 2) / 56; // ~6.4 deg viewing slit width
export const STRIP_BOTTOM_Y = 0.06;
export const STRIP_TOP_Y = 0.68;
export const PEDESTAL_HEIGHT = 0.62;

export interface ZoetropeMaterials {
  blackDrum: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  ivoryFloor: THREE.MeshStandardMaterial;
  walnut: THREE.MeshStandardMaterial;
}

export function createWalnutWoodTexture(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const width = 512;
  const height = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;

  ctx.fillStyle = '#4a3122';
  ctx.fillRect(0, 0, width, height);

  rCtx.fillStyle = '#757575';
  rCtx.fillRect(0, 0, width, height);

  // Procedural fine turned-walnut grain rings
  for (let y = 0; y < height; y++) {
    const wave =
      Math.sin(y * 0.09) * 0.5 +
      Math.sin(y * 0.23 + 1.4) * 0.3 +
      Math.sin(y * 0.51 + 2.8) * 0.2;
    const tone = Math.round(wave * 18);
    const r = Math.min(255, Math.max(20, 74 + tone));
    const g = Math.min(255, Math.max(15, 49 + Math.round(tone * 0.68)));
    const b = Math.min(255, Math.max(10, 34 + Math.round(tone * 0.45)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, width, 1);

    const roughVal = Math.min(230, Math.max(55, 118 - tone * 2));
    rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
    rCtx.fillRect(0, y, width, 1);
  }

  // Subtle vertical wood pores
  ctx.globalAlpha = 0.14;
  for (let i = 0; i < 420; i++) {
    const x = (i * 97) % width;
    const y = (i * 53) % height;
    const h = 14 + (i % 28);
    ctx.fillStyle = i % 2 === 0 ? '#24140c' : '#6e4a34';
    ctx.fillRect(x, y, 1.5, h);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap };
}

export function createZoetropeMaterials(): {
  materials: ZoetropeMaterials;
  textures: THREE.Texture[];
} {
  const { map: walnutMap, roughnessMap: walnutRough } = createWalnutWoodTexture();

  const blackDrum = new THREE.MeshStandardMaterial({
    color: 0x111214,
    roughness: 0.32,
    metalness: 0.18,
  });

  const brass = new THREE.MeshStandardMaterial({
    color: 0xc9a85c,
    roughness: 0.28,
    metalness: 0.88,
  });

  const ivoryFloor = new THREE.MeshStandardMaterial({
    color: 0xeae2cd,
    roughness: 0.65,
    metalness: 0.04,
  });

  const walnut = new THREE.MeshStandardMaterial({
    map: walnutMap,
    roughnessMap: walnutRough,
    roughness: 0.44,
    metalness: 0.06,
  });

  return {
    materials: { blackDrum, brass, ivoryFloor, walnut },
    textures: [walnutMap, walnutRough],
  };
}

/**
 * Creates a thick hollow cylindrical arc segment (with solid inner/outer walls and end caps)
 * so the 12 viewing slits have authentic 3D thickness and cast clean slit shadows.
 */
function createThickArcSegmentGeometry(
  innerR: number,
  outerR: number,
  height: number,
  thetaStart: number,
  thetaLength: number,
  radialSegments = 8
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const segments = Math.max(4, radialSegments);

  for (let i = 0; i <= segments; i++) {
    const a = thetaStart + (i / segments) * thetaLength;
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segments; i >= 0; i--) {
    const a = thetaStart + (i / segments) * thetaLength;
    const x = Math.cos(a) * innerR;
    const y = Math.sin(a) * innerR;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: segments,
  });
  // Rotate so extrusion lies along +Y (bottom at y=0, top at y=height)
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Builds the rotating 12-slit black-and-brass drum group (origin y=0 at drum underside).
 */
export function buildDrumAssembly(
  materials: ZoetropeMaterials,
  includeInnerStripMesh = true
): {
  drumGroup: THREE.Group;
  stripMesh: THREE.Mesh | null;
  stripMaterial: THREE.MeshStandardMaterial | null;
} {
  const drumGroup = new THREE.Group();
  drumGroup.name = 'ZoetropeDrum';

  // 1. Lower solid black cylinder wall (thick hollow ring from y=0.03 to y=SLIT_BOTTOM_Y)
  const lowerWallGeo = createThickArcSegmentGeometry(
    DRUM_INNER_RADIUS,
    DRUM_OUTER_RADIUS,
    SLIT_BOTTOM_Y - 0.03,
    0,
    Math.PI * 2,
    72
  );
  const lowerWall = new THREE.Mesh(lowerWallGeo, materials.blackDrum);
  lowerWall.position.y = 0.03;
  lowerWall.castShadow = true;
  lowerWall.receiveShadow = true;
  drumGroup.add(lowerWall);

  // 2. Upper 12 slotted wall segments
  const stepAngle = (Math.PI * 2) / SLIT_COUNT;
  const solidArcAngle = stepAngle - SLIT_ANGLE;
  const slitWallHeight = SLIT_TOP_Y - SLIT_BOTTOM_Y;
  const sharedSlitWallGeo = createThickArcSegmentGeometry(
    DRUM_INNER_RADIUS,
    DRUM_OUTER_RADIUS,
    slitWallHeight,
    0,
    solidArcAngle,
    8
  );

  for (let i = 0; i < SLIT_COUNT; i++) {
    const seg = new THREE.Mesh(sharedSlitWallGeo, materials.blackDrum);
    seg.position.y = SLIT_BOTTOM_Y;
    seg.rotation.y = i * stepAngle + SLIT_ANGLE / 2;
    seg.castShadow = true;
    seg.receiveShadow = true;
    drumGroup.add(seg);
  }

  // 3. Ivory interior floor plate + dark underside base plate
  const floorThickness = 0.05;
  const floorGeo = new THREE.CylinderGeometry(
    DRUM_INNER_RADIUS + 0.005,
    DRUM_INNER_RADIUS + 0.005,
    floorThickness,
    72
  );
  const floorMesh = new THREE.Mesh(floorGeo, materials.ivoryFloor);
  floorMesh.position.y = floorThickness / 2 + 0.015;
  floorMesh.receiveShadow = true;
  floorMesh.castShadow = true;
  drumGroup.add(floorMesh);

  const bottomCapGeo = new THREE.CylinderGeometry(
    DRUM_OUTER_RADIUS - 0.02,
    DRUM_OUTER_RADIUS - 0.02,
    0.025,
    72
  );
  const bottomCap = new THREE.Mesh(bottomCapGeo, materials.blackDrum);
  bottomCap.position.y = 0.0125;
  bottomCap.castShadow = true;
  bottomCap.receiveShadow = true;
  drumGroup.add(bottomCap);

  // 4. Brushed brass trim rings (top lip, mid band below slits, bottom collar, inner floor trim)
  const addBrassBand = (
    y: number,
    height: number,
    innerR: number,
    outerR: number
  ) => {
    const geo = createThickArcSegmentGeometry(innerR, outerR, height, 0, Math.PI * 2, 72);
    const mesh = new THREE.Mesh(geo, materials.brass);
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    drumGroup.add(mesh);
  };

  // Top rim lip (bridges over all 12 slits cleanly)
  addBrassBand(SLIT_TOP_Y, 0.036, DRUM_INNER_RADIUS - 0.012, DRUM_OUTER_RADIUS + 0.016);
  // Mid band right beneath the slits
  addBrassBand(SLIT_BOTTOM_Y - 0.026, 0.026, DRUM_OUTER_RADIUS - 0.01, DRUM_OUTER_RADIUS + 0.018);
  // Bottom brass collar
  addBrassBand(0.0, 0.042, DRUM_OUTER_RADIUS - 0.02, DRUM_OUTER_RADIUS + 0.016);
  // Inner ivory floor brass accent ring
  addBrassBand(0.062, 0.014, DRUM_INNER_RADIUS - 0.045, DRUM_INNER_RADIUS - 0.012);

  // Central small brass spindle cap inside drum floor
  const hubGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.035, 36);
  const hub = new THREE.Mesh(hubGeo, materials.brass);
  hub.position.y = 0.075;
  hub.castShadow = true;
  hub.receiveShadow = true;
  drumGroup.add(hub);

  // 5. Inner 12-frame strip cylinder (BackSide, facing inward)
  let stripMesh: THREE.Mesh | null = null;
  let stripMaterial: THREE.MeshStandardMaterial | null = null;

  if (includeInnerStripMesh) {
    const stripHeight = STRIP_TOP_Y - STRIP_BOTTOM_Y;
    const stripGeo = new THREE.CylinderGeometry(
      DRUM_INNER_RADIUS - 0.012,
      DRUM_INNER_RADIUS - 0.012,
      stripHeight,
      96,
      1,
      true
    );
    stripMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.BackSide,
    });
    stripMesh = new THREE.Mesh(stripGeo, stripMaterial);
    stripMesh.position.y = STRIP_BOTTOM_Y + stripHeight / 2;
    stripMesh.receiveShadow = true;
    drumGroup.add(stripMesh);
  }

  return { drumGroup, stripMesh, stripMaterial };
}

/**
 * Builds the stationary turned dark-walnut pedestal base with brass trim rings
 * and a small blank rectangular brass nameplate plaque on the front base lip.
 */
export function buildPedestalAssembly(materials: ZoetropeMaterials): THREE.Group {
  const pedestalGroup = new THREE.Group();
  pedestalGroup.name = 'ZoetropePedestal';

  // Turned Victorian lathe profile from y=0 (floor) up to y=PEDESTAL_HEIGHT
  const profilePoints: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(1.24, 0.0),
    new THREE.Vector2(1.24, 0.045),
    new THREE.Vector2(1.18, 0.075),
    new THREE.Vector2(1.13, 0.115),
    new THREE.Vector2(0.96, 0.175),
    new THREE.Vector2(0.76, 0.22),
    new THREE.Vector2(0.56, 0.275),
    new THREE.Vector2(0.42, 0.34),
    new THREE.Vector2(0.36, 0.42),
    new THREE.Vector2(0.41, 0.49),
    new THREE.Vector2(0.56, 0.545),
    new THREE.Vector2(0.72, 0.585),
    new THREE.Vector2(0.74, PEDESTAL_HEIGHT),
    new THREE.Vector2(0.0, PEDESTAL_HEIGHT),
  ];

  const latheGeo = new THREE.LatheGeometry(profilePoints, 72);
  const woodMesh = new THREE.Mesh(latheGeo, materials.walnut);
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  pedestalGroup.add(woodMesh);

  // Concentric brass trim rings around the pedestal
  const ring1 = new THREE.Mesh(
    new THREE.TorusGeometry(1.185, 0.015, 16, 72),
    materials.brass
  );
  ring1.rotation.x = Math.PI / 2;
  ring1.position.y = 0.078;
  ring1.castShadow = true;
  pedestalGroup.add(ring1);

  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(0.405, 0.014, 16, 48),
    materials.brass
  );
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = 0.485;
  ring2.castShadow = true;
  pedestalGroup.add(ring2);

  // Brass bearing collar supporting the drum underside
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.38, 0.045, 48),
    materials.brass
  );
  collar.position.y = PEDESTAL_HEIGHT + 0.015;
  collar.castShadow = true;
  pedestalGroup.add(collar);

  // Blank rectangular brass nameplate plaque centered on the front lower rim
  const plaqueGeo = new THREE.BoxGeometry(0.34, 0.055, 0.022);
  const plaque = new THREE.Mesh(plaqueGeo, materials.brass);
  plaque.position.set(0, 0.068, 1.195);
  plaque.rotation.x = -0.32;
  plaque.castShadow = true;
  pedestalGroup.add(plaque);

  return pedestalGroup;
}
