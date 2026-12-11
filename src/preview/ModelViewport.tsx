import { useEffect, useRef, useState } from 'react';
import {
  Box3,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Spherical,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { DielineConfig } from '../core/config';
import { createPreviewModel, type PreviewMode } from './models';

const arrowDirections = new Map([
  ['ArrowLeft', [-1, 0]],
  ['ArrowRight', [1, 0]],
  ['ArrowUp', [0, -1]],
  ['ArrowDown', [0, 1]],
]);

export default function ModelViewport({
  config,
  mode,
}: {
  config: DielineConfig;
  mode: PreviewMode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{
    scene: Scene;
    frame: (object: ReturnType<typeof createPreviewModel>['object']) => void;
  } | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const viewport = host.current!;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setUnavailable(true);
      return;
    }
    const scene = new Scene();
    scene.background = new Color('#f3f4f6');
    const camera = new PerspectiveCamera(36, 1, 0.1, 20_000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Rotatable model. Use arrow keys to rotate.');
    const render = () => {
      if (!renderer.getContext().isContextLost()) {
        renderer.render(scene, camera);
      }
    };
    const resize = () => {
      const { clientWidth, clientHeight } = viewport;
      if (clientWidth === 0 || clientHeight === 0) {
        return;
      }
      renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
      renderer.setSize(clientWidth, clientHeight, false);
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      render();
    };
    const frame = (object: ReturnType<typeof createPreviewModel>['object']) => {
      const box = new Box3().setFromObject(object);
      const centre = box.getCenter(new Vector3());
      const radius = Math.max(box.getSize(new Vector3()).length() / 2, 1);
      const verticalHalfFov = (camera.fov * Math.PI) / 360;
      const horizontalHalfFov = Math.atan(Math.tan(verticalHalfFov) * Math.max(camera.aspect, 0.7));
      const distance = (radius * 1.03) / Math.sin(Math.min(verticalHalfFov, horizontalHalfFov));
      camera.position
        .copy(centre)
        .addScaledVector(new Vector3(0.72, 0.46, 1).normalize(), distance);
      controls.target.copy(centre);
      controls.minDistance = radius * 0.7;
      controls.maxDistance = distance * 3;
      controls.update();
      render();
    };
    const rotateWithKeys = (event: KeyboardEvent) => {
      const direction = arrowDirections.get(event.key);
      if (!direction) {
        return;
      }
      event.preventDefault();
      const offset = camera.position.clone().sub(controls.target);
      const angle = new Spherical().setFromVector3(offset);
      angle.theta += direction[0]! * 0.15;
      angle.phi += direction[1]! * 0.15;
      camera.position.copy(controls.target).add(offset.setFromSpherical(angle.makeSafe()));
      controls.update();
    };
    const missingContext = (event: Event) => {
      event.preventDefault();
      setUnavailable(true);
    };
    const restoredContext = () => {
      setUnavailable(false);
      render();
    };

    const key = new DirectionalLight('#ffffff', 2.2);
    key.position.set(-1, 2, 2);
    const fill = new DirectionalLight('#ffffff', 1.1);
    fill.position.set(0, 1, -2);
    scene.add(new HemisphereLight('#ffffff', '#a5b3aa', 1.5), key, fill);
    controls.addEventListener('change', render);
    canvas.addEventListener('keydown', rotateWithKeys);
    canvas.addEventListener('webglcontextlost', missingContext);
    canvas.addEventListener('webglcontextrestored', restoredContext);
    viewport.append(canvas);
    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    resize();
    sceneRef.current = { scene, frame };
    return () => {
      sceneRef.current = null;
      observer.disconnect();
      canvas.removeEventListener('keydown', rotateWithKeys);
      canvas.removeEventListener('webglcontextlost', missingContext);
      canvas.removeEventListener('webglcontextrestored', restoredContext);
      controls.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, []);

  useEffect(() => {
    const viewport = sceneRef.current;
    if (!viewport) {
      return;
    }
    const model = createPreviewModel(config, mode);
    viewport.scene.add(model.object);
    viewport.frame(model.object);
    return () => {
      viewport.scene.remove(model.object);
      model.dispose();
    };
  }, [config, mode]);

  return (
    <div className="model-frame">
      <div
        className="model-viewport"
        ref={host}
        data-webgl={unavailable ? 'unavailable' : 'available'}
      />
      {unavailable && (
        <p className="model-fallback" role="status">
          3D preview is unavailable. You can still view and download the dieline.
        </p>
      )}
    </div>
  );
}
