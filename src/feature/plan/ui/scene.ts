import {
  BoxGeometry,
  BoxHelper,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Shape,
  Vector2,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { roomContext } from '../model/analysis';
import { at, planBox, shapeOf } from '../model/geometry';
import { itemById } from '../model/types';
import type { PlanDocument, Point, Room, RoomType } from '../model/types';
import { sillOf, structureOf, topOf } from '../model/walls';
import { furniture3D, materialOf } from './furniture3d';

export type Camera = 'orbit' | 'top' | 'inside';

export interface SceneState {
  readonly doc: PlanDocument;
  readonly itemId: string | null;
  /** Walls cut at 1.10 m, to see inside. */
  readonly cut: boolean;
  readonly dark: boolean;
}

const CUT = 110;
const WALL = '#f2f0eb';
const FLOORS: Partial<Record<RoomType, string>> = {
  cuisine: '#d9d5cc',
  sdb: '#dcdcd8',
  wc: '#dcdcd8',
  entree: '#bdb6aa',
  loggia: '#a9a49b',
};
const WOOD = '#c9a57c';

/** The plan in 3D, in centimetres: x and y of the plan are x and z here. */
export const createScene = (
  host: HTMLElement,
  onPick: (itemId: string | null) => void,
) => {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Vue du logement en 3D');
  host.append(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, 5, 30_000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;

  const sun = new DirectionalLight('#fff2dc', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 2;
  const content = new Group();
  scene.add(content, new HemisphereLight('#ffffff', '#8d8576', 2.2));
  scene.add(sun, sun.target);
  let frame: BoxHelper | null = null;
  let doc: PlanDocument | null = null;

  /* Drawn only when something moves: a still scene costs nothing. */
  let request = 0;
  const render = () => {
    request = 0;
    // Damping goes on after the gesture: `update` says so by an event.
    controls.update();
    renderer.render(scene, camera);
  };
  const invalidate = () => {
    if (!request) request = requestAnimationFrame(render);
  };
  controls.addEventListener('change', invalidate);

  const observer = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    // At once: a resized canvas is blank until the next image.
    render();
  });
  observer.observe(host);

  let press: Point | null = null;
  const onDown = (event: PointerEvent) => {
    press = { x: event.clientX, y: event.clientY };
  };
  const onUp = (event: PointerEvent) => {
    const from = press;
    press = null;
    if (!from) return;
    if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > 5) return;
    const box = canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(
      new Vector2(
        ((event.clientX - box.left) / box.width) * 2 - 1,
        1 - ((event.clientY - box.top) / box.height) * 2,
      ),
      camera,
    );
    // The first thing touched: an item behind a wall is not picked.
    const [hit] = ray.intersectObjects(content.children, true);
    let target: Object3D | null = hit?.object ?? null;
    while (target && !target.userData.itemId) target = target.parent;
    onPick((target?.userData.itemId as string | undefined) ?? null);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);

  const clear = () => {
    content.traverse((object) => {
      if (object instanceof Mesh) object.geometry.dispose();
    });
    content.clear();
  };

  /** A box along a direction of the plan. */
  const slab = (
    center: Point,
    u: Point,
    length: number,
    thickness: number,
    bottom: number,
    top: number,
    color: string,
    glass = false,
  ) => {
    const mesh = new Mesh(
      new BoxGeometry(length, top - bottom, thickness),
      materialOf(color, glass ? 'glass' : 'matt'),
    );
    mesh.position.set(center.x, (bottom + top) / 2, center.y);
    mesh.rotation.y = -Math.atan2(u.y, u.x);
    mesh.castShadow = !glass;
    mesh.receiveShadow = true;
    content.add(mesh);
  };

  const build = ({ doc: plan, cut }: SceneState) => {
    clear();
    const { walls, openings } = structureOf(plan);
    for (const room of plan.rooms) {
      const outline = new Shape(
        room.points.map(({ x, y }) => new Vector2(x, y)),
      );
      const floor = new Mesh(
        new ExtrudeGeometry(outline, { depth: 2, bevelEnabled: false }),
        materialOf(FLOORS[room.type] ?? WOOD),
      );
      floor.rotation.x = Math.PI / 2;
      floor.receiveShadow = true;
      content.add(floor);
    }
    for (const { a, u, o, from, to, near, far, bottom, top } of walls) {
      const height = cut ? Math.min(top, CUT) : top;
      if (height - bottom < 1) continue;
      const center = at(a, u, (from + to) / 2, o, (near + far) / 2);
      slab(center, u, to - from, far - near, bottom, height, WALL);
      if (cut && top > CUT) {
        slab(center, u, to - from, far - near, CUT, CUT + 1, '#2a2a28');
      }
    }
    for (const view of openings) {
      const { opening, mid, u, n, ownerN, p0, p1, length, rooms } = view;
      const { kind } = opening;
      if (kind === 'window' || kind === 'french') {
        const bottom = sillOf(opening);
        const top = cut ? Math.min(topOf(opening), CUT) : topOf(opening);
        if (top <= bottom) continue;
        const center = at(mid, n, rooms.length < 2 ? -10 : 0);
        slab(center, u, length, 2, bottom, top, '#bfe0ec', true);
      } else if (kind === 'door') {
        const side = opening.inward ? 1 : -1;
        const into = { x: ownerN.x * side, y: ownerN.y * side };
        const pivot = opening.hinge === 'end' ? p1 : p0;
        const center = at(pivot, into, length / 2);
        const top = topOf(opening) - 2;
        slab(
          center,
          into,
          length,
          4,
          0,
          cut ? Math.min(top, CUT) : top,
          '#ece8e0',
        );
      }
    }
    for (const item of plan.items) {
      const group = furniture3D(
        cut && item.fixed && item.height >= 240
          ? { ...item, height: CUT }
          : item,
      );
      const support = itemById(plan, item.on);
      group.position.set(item.x, support?.height ?? 0, item.y);
      group.rotation.y = (-item.rotation * Math.PI) / 180;
      group.userData.itemId = item.id;
      content.add(group);
    }

    const { x0, y0, x1, y1 } = planBox(plan);
    const x = (x0 + x1) / 2;
    const z = (y0 + y1) / 2;
    const size = Math.max(x1 - x0, y1 - y0);
    // Early afternoon: a little west of south.
    const azimuth = ((plan.north + 200) * Math.PI) / 180;
    sun.position.set(
      x + Math.sin(azimuth) * size,
      size * 1.1,
      z - Math.cos(azimuth) * size,
    );
    sun.target.position.set(x, 0, z);
    const shadow = sun.shadow.camera;
    shadow.left = shadow.bottom = -size;
    shadow.right = shadow.top = size;
    shadow.near = 10;
    shadow.far = size * 4;
    shadow.updateProjectionMatrix();
  };

  let last: SceneState | null = null;
  return {
    update: (state: SceneState) => {
      ({ doc } = state);
      if (state.doc !== last?.doc || state.cut !== last.cut) build(state);
      if (state.dark !== last?.dark) {
        scene.background = new Color(state.dark ? '#161615' : '#e7e5df');
      }
      frame?.removeFromParent();
      frame?.dispose();
      frame = null;
      const picked = content.children.find(
        ({ userData }) => state.itemId && userData.itemId === state.itemId,
      );
      if (picked) {
        frame = new BoxHelper(picked, '#ffd400');
        scene.add(frame);
      }
      last = state;
      invalidate();
    },

    look: (from: Camera, room?: Room) => {
      if (!doc) return;
      const { x0, y0, x1, y1 } = planBox(doc);
      const x = (x0 + x1) / 2;
      const z = (y0 + y1) / 2;
      // Far enough for the whole plan, on the shorter side of the screen.
      const radius = Math.hypot(x1 - x0, y1 - y0) / 2;
      const half = Math.tan((camera.fov * Math.PI) / 360);
      const far = radius / (half * Math.min(1, camera.aspect));
      if (from === 'inside' && room) {
        const { center } = shapeOf(room);
        const { main } = roomContext(doc, room);
        const eye = main ? at(main.mid, main.n, 50) : room.points[0]!;
        camera.position.set(eye.x, 160, eye.y);
        controls.target.set(center.x, 90, center.y);
      } else if (from === 'top') {
        camera.position.set(x, far, z + 1);
        controls.target.set(x, 0, z);
      } else {
        camera.position.set(x + far * 0.42, far * 0.88, z + far * 0.84);
        controls.target.set(x, 0, z);
      }
      controls.update();
      invalidate();
    },

    dispose: () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      controls.dispose();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      clear();
      frame?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
};

export type PlanScene = ReturnType<typeof createScene>;
