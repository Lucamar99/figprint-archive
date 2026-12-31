"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Lazy Three.js GLB viewer. Keyboard: arrow keys rotate, R resets.
 * OrbitControls for pointer/touch. Everything is disposed on unmount.
 */
export default function GlbViewer({ src, label }: { src: string; label: string }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const rotateRef = useRef<(dx: number, dy: number) => void>(() => {});
  const resetRef = useRef<() => void>(() => {});
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      try {
        const THREE = await import("three");
        const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
        const { OrbitControls } = await import("three/addons/controls/OrbitControls.js");
        const mount = mountRef.current;
        if (!mount || disposed) return;
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.NeutralToneMapping;
        renderer.toneMappingExposure = 1.12;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        mount.appendChild(renderer.domElement);
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
        camera.position.set(0, 0.35, 8.4);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x91a7c4, 1.75));
        const key = new THREE.DirectionalLight(0xffffff, 2.7);
        key.position.set(3.5, 6, 6); key.castShadow = true;
        key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; scene.add(key);
        const fill = new THREE.DirectionalLight(0xdbeafe, 1.05);
        fill.position.set(-5, 2.5, 4); scene.add(fill);
        const rim = new THREE.DirectionalLight(0xfff2c4, 0.9);
        rim.position.set(-2, 4, -6); scene.add(rim);
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.minDistance = 3.5; controls.maxDistance = 13;
        controls.enablePan = false;

        const gltf = await new GLTFLoader().loadAsync(src);
        if (disposed) return;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        model.position.sub(center);
        model.traverse((o) => { const mesh = o as { isMesh?: boolean; castShadow?: boolean }; if (mesh.isMesh) mesh.castShadow = true; });
        const group = new THREE.Group();
        group.add(model); scene.add(group);
        const ground = new THREE.Mesh(new THREE.CircleGeometry(2.15, 64), new THREE.ShadowMaterial({ opacity: 0.22 }));
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -(box.max.y - box.min.y) / 2 - 0.015;
        ground.receiveShadow = true; scene.add(ground);
        const home = { x: 0.03, y: -0.19 };
        group.rotation.set(home.x, home.y, 0);
        rotateRef.current = (dx, dy) => {
          group.rotation.y += dx;
          group.rotation.x = Math.max(-1.2, Math.min(1.2, group.rotation.x + dy));
        };
        resetRef.current = () => { group.rotation.set(home.x, home.y, 0); controls.target.set(0, 0, 0); };
        setStatus("ready");

        let raf = 0;
        const resize = () => {
          const w = mount.clientWidth, h = renderer.domElement.clientHeight || 420;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          const fitHeight = (box.max.y - box.min.y) * 1.22;
          const distance = fitHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
          camera.position.setLength(Math.max(distance, 5.8));
          camera.lookAt(0, 0, 0);
          camera.updateProjectionMatrix();
        };
        resize();
        const ro = new ResizeObserver(resize); ro.observe(mount);
        const loop = () => {
          raf = requestAnimationFrame(loop);
          controls.update();
          renderer.render(scene, camera);
        };
        loop();
        cleanup = () => {
          cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
          scene.traverse((o) => {
            const mesh = o as { geometry?: { dispose(): void }; material?: { dispose(): void } | { dispose(): void }[] };
            mesh.geometry?.dispose();
            if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
            else mesh.material?.dispose();
          });
          renderer.dispose();
          renderer.domElement.remove();
        };
      } catch {
        if (!disposed) setStatus("error");
      }
    })();
    return () => { disposed = true; cleanup(); };
  }, [src]);

  return (
    <div className="viewer">
      <div ref={mountRef} tabIndex={0} role="application"
        aria-label={`3D preview: ${label}. Drag to rotate, scroll to zoom. Arrow keys rotate, R resets.`}
        onKeyDown={(e) => {
          const step = 0.25;
          if (e.key === "ArrowLeft") { rotateRef.current(-step, 0); e.preventDefault(); }
          else if (e.key === "ArrowRight") { rotateRef.current(step, 0); e.preventDefault(); }
          else if (e.key === "ArrowUp") { rotateRef.current(0, -step); e.preventDefault(); }
          else if (e.key === "ArrowDown") { rotateRef.current(0, step); e.preventDefault(); }
          else if (e.key.toLowerCase() === "r") { resetRef.current(); e.preventDefault(); }
        }} />
      <div className="bar">
        <button type="button" className="secondary" onClick={() => rotateRef.current(-0.5, 0)}>⟲ Rotate left</button>
        <button type="button" className="secondary" onClick={() => rotateRef.current(0.5, 0)}>Rotate right ⟳</button>
        <button type="button" className="secondary" onClick={() => resetRef.current()}>Reset view</button>
        <span className="meta" aria-live="polite">
          {status === "loading" && "Loading 3D preview…"}
          {status === "ready" && "Drag to rotate · arrow keys work too"}
          {status === "error" && "3D preview could not load; the model files below still work."}
        </span>
      </div>
    </div>
  );
}
