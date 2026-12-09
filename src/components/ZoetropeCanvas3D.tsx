import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  buildDrumAssembly,
  buildPedestalAssembly,
  createZoetropeMaterials,
  PEDESTAL_HEIGHT,
} from '../lib/zoetropeGeometry';
import { LightingTheme, ProcessedStrip } from '../types';

export type CameraPreset = 'overview' | 'peephole';

const OVERVIEW_POS = new THREE.Vector3(0, 2.45, 6.25);
const OVERVIEW_TARGET = new THREE.Vector3(0, 0.85, 0);
// Eye-level at the front viewing slit looking across to the opposite inner strip wall
const PEEPHOLE_POS = new THREE.Vector3(0, 1.58, 2.85);
const PEEPHOLE_TARGET = new THREE.Vector3(0, 1.06, -1.2);

interface ZoetropeCanvas3DProps {
  processedStrip: ProcessedStrip | null;
  speed: number;
  lightingTheme: LightingTheme;
  strobeSync: boolean;
  isActive: boolean;
  isPlaying: boolean;
  isReversed: boolean;
  cameraPreset: CameraPreset;
  stepTrigger: { seq: number; delta: number };
}

export function ZoetropeCanvas3D({
  processedStrip,
  speed,
  lightingTheme,
  strobeSync,
  isActive,
  isPlaying,
  isReversed,
  cameraPreset,
  stepTrigger,
}: ZoetropeCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef(speed);
  const strobeRef = useRef(strobeSync);
  const isActiveRef = useRef(isActive);
  const isPlayingRef = useRef(isPlaying);
  const isReversedRef = useRef(isReversed);
  const continuousAngleRef = useRef(0);
  const manualVelocityRef = useRef(0);

  speedRef.current = speed;
  strobeRef.current = strobeSync;
  isActiveRef.current = isActive;
  isPlayingRef.current = isPlaying;
  isReversedRef.current = isReversed;

  const sceneRefs = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    renderer: THREE.WebGLRenderer;
    stripMaterial: THREE.MeshStandardMaterial | null;
    currentStripTexture: THREE.CanvasTexture | null;
    keyLight: THREE.DirectionalLight;
    fillLight: THREE.DirectionalLight;
    ambientLight: THREE.AmbientLight;
    spotLight: THREE.SpotLight;
    shadowFloor: THREE.Mesh;
    shadowMat: THREE.ShadowMaterial;
    darkFloorMat: THREE.MeshStandardMaterial;
    cameraGoalPos: THREE.Vector3 | null;
    cameraGoalTarget: THREE.Vector3 | null;
    startLoop: () => void;
    stopLoop: () => void;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    camera.position.copy(OVERVIEW_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 2.1;
    controls.maxDistance = 9.2;
    controls.minPolarAngle = 0.34;
    controls.maxPolarAngle = 1.56;
    controls.target.copy(OVERVIEW_TARGET);
    controls.update();

    const cancelCameraLerp = () => {
      if (sceneRefs.current) {
        sceneRefs.current.cameraGoalPos = null;
        sceneRefs.current.cameraGoalTarget = null;
      }
    };
    controls.addEventListener('start', cancelCameraLerp);

    // Lighting rig
    const ambientLight = new THREE.AmbientLight(0xfff8eb, 0.65);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xfff6e5, 2.5);
    keyLight.position.set(5.2, 6.8, 3.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -4.2;
    keyLight.shadow.camera.right = 4.2;
    keyLight.shadow.camera.top = 4.2;
    keyLight.shadow.camera.bottom = -4.2;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.radius = 2.4;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xd9e1f0, 0.55);
    fillLight.position.set(-4.5, 2.5, -3.5);
    scene.add(fillLight);

    // Dramatic overhead theater spotlight + interior glow for dark mode
    const spotLight = new THREE.SpotLight(0xffe9c2, 0, 18, Math.PI / 4.2, 0.55, 1.2);
    spotLight.position.set(1.6, 6.4, 2.4);
    spotLight.castShadow = true;
    spotLight.shadow.mapSize.set(1024, 1024);
    spotLight.shadow.bias = -0.0004;
    scene.add(spotLight);
    scene.add(spotLight.target);
    spotLight.target.position.set(0, 0.85, 0);

    // Floor plane for crisp slit shadows
    const floorGeo = new THREE.CircleGeometry(14, 64);
    floorGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.22 });
    const darkFloorMat = new THREE.MeshStandardMaterial({
      color: 0x0b0b0b,
      roughness: 0.88,
      metalness: 0.08,
    });
    const shadowFloor = new THREE.Mesh(floorGeo, shadowMat);
    shadowFloor.position.y = 0;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    // Zoetrope Pedestal & Drum assembly
    const { materials, textures } = createZoetropeMaterials();
    const pedestalGroup = buildPedestalAssembly(materials);
    scene.add(pedestalGroup);

    const { drumGroup, stripMaterial } = buildDrumAssembly(materials, true);
    drumGroup.position.y = PEDESTAL_HEIGHT + 0.02;
    scene.add(drumGroup);

    sceneRefs.current = {
      scene,
      camera,
      controls,
      renderer,
      stripMaterial,
      currentStripTexture: null,
      keyLight,
      fillLight,
      ambientLight,
      spotLight,
      shadowFloor,
      shadowMat,
      darkFloorMat,
      cameraGoalPos: null,
      cameraGoalTarget: null,
      startLoop: () => {},
      stopLoop: () => {},
    };

    // Manual drum spin physics when paused or speed is 0
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let draggingDrum = false;
    let lastPointerX = 0;
    let lastPointerTime = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (!isActiveRef.current) return;
      if (isPlayingRef.current && speedRef.current > 0.001) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(drumGroup, true);
      if (hits.length > 0) {
        draggingDrum = true;
        controls.enabled = false;
        lastPointerX = e.clientX;
        lastPointerTime = performance.now();
        manualVelocityRef.current = 0;
        e.stopPropagation();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!draggingDrum) return;
      const now = performance.now();
      const dtSec = Math.max(0.004, (now - lastPointerTime) / 1000);
      const dx = e.clientX - lastPointerX;
      const deltaAngle = dx * 0.008;
      continuousAngleRef.current += deltaAngle;
      manualVelocityRef.current = Math.max(
        -14,
        Math.min(14, deltaAngle / dtSec)
      );
      lastPointerX = e.clientX;
      lastPointerTime = now;
    };

    const onPointerUp = () => {
      if (!draggingDrum) return;
      draggingDrum = false;
      controls.enabled = true;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    let lastTime = performance.now();

    const animate = (now: number) => {
      if (!isActiveRef.current) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const s = speedRef.current;
      const playing = isPlayingRef.current && s > 0.001;
      const fps = playing ? 2 + s * 22 : 0;

      if (playing) {
        const dir = isReversedRef.current ? -1 : 1;
        const omega = (fps / 12) * Math.PI * 2 * dir;
        continuousAngleRef.current += omega * dt;
        manualVelocityRef.current = 0;
      } else if (!draggingDrum && Math.abs(manualVelocityRef.current) > 0.001) {
        continuousAngleRef.current += manualVelocityRef.current * dt;
        manualVelocityRef.current *= Math.exp(-2.4 * dt);
        if (Math.abs(manualVelocityRef.current) <= 0.001) {
          manualVelocityRef.current = 0;
        }
      }

      if (strobeRef.current && playing) {
        const step = (Math.PI * 2) / 12;
        drumGroup.rotation.y =
          Math.floor(continuousAngleRef.current / step) * step;
      } else {
        drumGroup.rotation.y = continuousAngleRef.current;
      }

      const refs = sceneRefs.current;
      if (refs?.cameraGoalPos && refs.cameraGoalTarget) {
        const alpha = 1 - Math.exp(-7 * dt);
        camera.position.lerp(refs.cameraGoalPos, alpha);
        controls.target.lerp(refs.cameraGoalTarget, alpha);
        if (
          camera.position.distanceToSquared(refs.cameraGoalPos) < 0.0004 &&
          controls.target.distanceToSquared(refs.cameraGoalTarget) < 0.0004
        ) {
          camera.position.copy(refs.cameraGoalPos);
          controls.target.copy(refs.cameraGoalTarget);
          refs.cameraGoalPos = null;
          refs.cameraGoalTarget = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    const startLoop = () => {
      lastTime = performance.now();
      controls.update();
      renderer.render(scene, camera);
      if (!rafId) {
        rafId = requestAnimationFrame(animate);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    if (sceneRefs.current) {
      sceneRefs.current.startLoop = startLoop;
      sceneRefs.current.stopLoop = stopLoop;
    }

    if (isActiveRef.current) {
      startLoop();
    }

    return () => {
      stopLoop();
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      controls.removeEventListener('start', cancelCameraLerp);
      controls.dispose();

      if (sceneRefs.current?.currentStripTexture) {
        sceneRefs.current.currentStripTexture.dispose();
      }
      sceneRefs.current = null;

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      Object.values(materials).forEach((m) => m.dispose());
      stripMaterial?.dispose();
      shadowMat.dispose();
      darkFloorMat.dispose();
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Pause RAF when hidden in 2D mode; render immediately & resume when returning to 3D
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    if (isActive) {
      refs.startLoop();
    } else {
      refs.stopLoop();
    }
  }, [isActive]);

  // Smoothly glide camera between Overview and Peephole slit-level view
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    if (cameraPreset === 'peephole') {
      refs.cameraGoalPos = PEEPHOLE_POS.clone();
      refs.cameraGoalTarget = PEEPHOLE_TARGET.clone();
    } else {
      refs.cameraGoalPos = OVERVIEW_POS.clone();
      refs.cameraGoalTarget = OVERVIEW_TARGET.clone();
    }
  }, [cameraPreset]);

  // Step 1/12 revolution when user steps frames via keyboard in 3D view
  useEffect(() => {
    if (stepTrigger.seq === 0) return;
    continuousAngleRef.current += stepTrigger.delta * ((Math.PI * 2) / 12);
    manualVelocityRef.current = 0;
  }, [stepTrigger]);

  // Sync studio vs. theater lighting
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;

    if (lightingTheme === 'light') {
      refs.scene.environmentIntensity = 0.78;
      refs.ambientLight.intensity = 0.65;
      refs.keyLight.intensity = 2.5;
      refs.fillLight.intensity = 0.55;
      refs.spotLight.intensity = 0;
      refs.shadowFloor.material = refs.shadowMat;
      if (refs.stripMaterial) {
        refs.stripMaterial.emissive.setHex(0x111111);
        refs.stripMaterial.emissiveIntensity = 0.25;
      }
    } else {
      refs.scene.environmentIntensity = 0.42;
      refs.ambientLight.intensity = 0.22;
      refs.keyLight.intensity = 0.4;
      refs.fillLight.intensity = 0.2;
      refs.spotLight.intensity = 26;
      refs.shadowFloor.material = refs.darkFloorMat;
      if (refs.stripMaterial) {
        refs.stripMaterial.emissive.setHex(0xffffff);
        refs.stripMaterial.emissiveIntensity = 0.16;
      }
    }
  }, [lightingTheme]);

  // Sync active 12-frame strip texture inside drum
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs || !refs.stripMaterial || !processedStrip) return;

    const tex = new THREE.CanvasTexture(processedStrip.stripCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    // Flip X so inward-facing BackSide cylinder reads left-to-right without horizontal mirroring
    tex.repeat.set(-1, 1);
    tex.offset.set(1, 0);
    tex.anisotropy = Math.min(8, refs.renderer.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;

    const prevTex = refs.currentStripTexture;
    refs.stripMaterial.map = tex;
    refs.stripMaterial.emissiveMap = tex;
    refs.stripMaterial.needsUpdate = true;
    refs.currentStripTexture = tex;

    if (prevTex) {
      prevTex.dispose();
    }
    if (isActiveRef.current) {
      refs.renderer.render(refs.scene, refs.camera);
    }
  }, [processedStrip]);

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 z-0 w-full h-full cursor-grab active:cursor-grabbing transition-opacity duration-150 ${
        isActive
          ? 'opacity-100 pointer-events-auto'
          : 'opacity-0 pointer-events-none'
      }`}
      style={{
        background:
          lightingTheme === 'light'
            ? 'radial-gradient(circle at 52% 46%, #f3f0e4 0%, #ede9da 62%, #e3decb 100%)'
            : 'radial-gradient(circle at 50% 42%, #191817 0%, #0d0d0c 60%, #070707 100%)',
      }}
      aria-hidden={!isActive}
      aria-label="Interactive 3D Digital Zoetrope"
    />
  );
}
