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

interface ZoetropeCanvas3DProps {
  processedStrip: ProcessedStrip | null;
  speed: number;
  lightingTheme: LightingTheme;
  strobeSync: boolean;
}

export function ZoetropeCanvas3D({
  processedStrip,
  speed,
  lightingTheme,
  strobeSync,
}: ZoetropeCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef(speed);
  const strobeRef = useRef(strobeSync);

  speedRef.current = speed;
  strobeRef.current = strobeSync;

  const sceneRefs = useRef<{
    scene: THREE.Scene;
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
    camera.position.set(0, 2.45, 6.25);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 9.2;
    controls.minPolarAngle = 0.34;
    controls.maxPolarAngle = 1.56;
    controls.target.set(0, 0.85, 0);
    controls.update();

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
    };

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
    let continuousAngle = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const s = speedRef.current;
      const fps = s <= 0.001 ? 0 : 2 + s * 22;
      const omega = (fps / 12) * Math.PI * 2;
      continuousAngle += omega * dt;

      if (strobeRef.current && fps > 0) {
        const step = (Math.PI * 2) / 12;
        drumGroup.rotation.y = Math.floor(continuousAngle / step) * step;
      } else {
        drumGroup.rotation.y = continuousAngle;
      }

      controls.update();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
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
  }, [processedStrip]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 w-full h-full cursor-grab active:cursor-grabbing transition-colors duration-500"
      style={{
        background:
          lightingTheme === 'light'
            ? 'radial-gradient(circle at 52% 46%, #f3f0e4 0%, #ede9da 62%, #e3decb 100%)'
            : 'radial-gradient(circle at 50% 42%, #191817 0%, #0d0d0c 60%, #070707 100%)',
      }}
      aria-label="Interactive 3D Digital Zoetrope"
    />
  );
}
