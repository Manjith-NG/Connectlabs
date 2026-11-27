import type { MpSdk } from "@matterport/sdk";
import type * as Three from "three";
import type { Position } from "./matterport";

type SceneComponent = {
  context: { three: typeof Three };
  outputs: { objectRoot?: Three.Object3D; collider?: Three.Object3D };
};

export type AvatarScene = {
  register(
    name: string,
    factory: () => {
      inputs: Record<string, never>;
      outputs: Record<string, never>;
      events: Record<string, boolean>;
      onEvent(event: string): void;
      onInit(this: SceneComponent): void;
      onTick(delta: number): void;
      onDestroy(): void;
    },
  ): Promise<{ dispose(): void } | null>;
  createObjects(count: number): Promise<
    {
      addNode(): { addComponent(name: string): void };
      start(): void;
      stop(): void;
    }[]
  >;
};

export async function createMatterportAvatar(
  sdk: MpSdk,
  reducedMotion: boolean,
  onFollow?: () => void,
) {
  const scene = (sdk as MpSdk & { Scene?: AvatarScene }).Scene;
  if (!scene?.register || !scene.createObjects)
    throw new Error("The Matterport scene editor is unavailable.");
  return createAvatarInScene(scene, reducedMotion, onFollow);
}

export async function createAvatarInScene(
  scene: AvatarScene,
  reducedMotion: boolean,
  onFollow?: () => void,
) {
  let target: Position | undefined;
  let placed = false;
  let root: Three.Group | undefined;
  let character: Three.Group;
  let arrow: Three.Group;
  let limbs: Three.Group[];
  let modelLegs: { joint: Three.Object3D; rest: number; direction: number }[] =
    [];
  let stride = 0;
  let leadHeading: number | undefined;
  let snap = false;
  const name = `connectlabs.avatar.${crypto.randomUUID()}`;
  const registration = await scene.register(name, () => {
    const resources: { dispose(): void }[] = [];
    return {
      inputs: {},
      outputs: {},
      events: { "INTERACTION.CLICK": Boolean(onFollow) },
      onEvent(event) {
        if (event === "INTERACTION.CLICK" && placed) onFollow?.();
      },
      onInit() {
        const T = this.context.three;
        const figure = new T.Group();
        character = new T.Group();
        arrow = new T.Group();
        figure.add(character, arrow);
        figure.visible = false;
        root = figure;
        this.outputs.objectRoot = figure;
        if (onFollow) this.outputs.collider = character;

        const sphere = new T.SphereGeometry(1, 20, 14);
        const shaft = new T.CylinderGeometry(0.027, 0.027, 0.32, 12);
        const tip = new T.ConeGeometry(0.075, 0.17, 16);
        resources.push(sphere, shaft, tip);
        const materials = new Map<number, Three.MeshBasicMaterial>();
        function mesh(
          parent: Three.Group,
          geometry: Three.BufferGeometry,
          color: number,
        ) {
          let material = materials.get(color);
          if (!material) {
            material = new T.MeshBasicMaterial({ color });
            materials.set(color, material);
            resources.push(material);
          }
          const item = new T.Mesh(geometry, material);
          parent.add(item);
          return item;
        }
        function shape(
          parent: Three.Group,
          color: number,
          x: number,
          y: number,
          z: number,
          w: number,
          h: number,
          d: number,
        ) {
          const item = mesh(parent, sphere, color);
          item.position.set(x, y, z);
          item.scale.set(w, h, d);
        }
        const skin = 0xc18464;
        const jacket = 0xa94a32;
        const pants = 0x263443;
        const hair = 0x332423;
        shape(character, jacket, 0, 1.11, 0, 0.21, 0.29, 0.12);
        shape(character, 0xf2dfc7, 0, 1.24, 0.105, 0.085, 0.17, 0.035);
        shape(character, skin, 0, 1.43, 0, 0.065, 0.09, 0.063);
        shape(character, hair, 0, 1.56, -0.035, 0.14, 0.19, 0.11);
        shape(character, skin, 0, 1.56, 0.035, 0.115, 0.15, 0.101);
        shape(character, hair, 0, 1.67, 0, 0.126, 0.075, 0.113);
        shape(character, skin, 0, 1.55, 0.142, 0.023, 0.033, 0.022);
        limbs = [];
        for (const side of [-1, 1]) {
          shape(
            character,
            hair,
            side * 0.047,
            1.595,
            0.126,
            0.014,
            0.011,
            0.011,
          );
          const leg = new T.Group();
          const arm = new T.Group();
          leg.position.set(side * 0.104, 0.86, 0);
          arm.position.set(side * 0.203, 1.3, 0);
          character.add(leg, arm);
          shape(leg, pants, 0, -0.37, 0, 0.075, 0.39, 0.077);
          shape(leg, 0x241e20, 0, -0.805, 0.045, 0.079, 0.051, 0.13);
          shape(arm, jacket, 0, -0.22, 0, 0.054, 0.235, 0.063);
          shape(arm, skin, 0, -0.46, 0, 0.048, 0.07, 0.047);
          limbs.push(leg, arm);
        }
        const stem = mesh(arrow, shaft, 0x21cfed);
        const point = mesh(arrow, tip, 0x21cfed);
        stem.rotation.x = point.rotation.x = Math.PI / 2;
        stem.position.set(0, 0.12, 0.44);
        point.position.set(0, 0.12, 0.685);
        arrow.visible = false;
      },
      onTick(delta) {
        if (!root || !target) return;
        if (!placed || snap) {
          root.position.set(target.x, target.y, target.z);
          root.visible = placed = true;
          snap = false;
          arrow.visible = leadHeading !== undefined;
          if (leadHeading !== undefined) root.rotation.y = leadHeading;
          character.position.y = 0;
          limbs.forEach((limb) => {
            limb.rotation.x = 0;
          });
          modelLegs.forEach(({ joint, rest }) => {
            joint.rotation.x = rest;
          });
          target = undefined;
          return;
        }
        const dx = target.x - root.position.x;
        const dz = target.z - root.position.z;
        const distance = Math.hypot(dx, dz);
        const step = reducedMotion ? distance : Math.min(delta, 60) * 0.0012;
        if (distance > 0.001) root.rotation.y = Math.atan2(dx, dz);
        if (distance <= Math.max(step, 0.005)) {
          root.position.set(target.x, target.y, target.z);
          target = undefined;
          arrow.visible = leadHeading !== undefined;
          if (leadHeading !== undefined) root.rotation.y = leadHeading;
          character.position.y = 0;
          limbs.forEach((limb) => {
            limb.rotation.x = 0;
          });
          modelLegs.forEach(({ joint, rest }) => {
            joint.rotation.x = rest;
          });
          return;
        }
        arrow.visible = true;
        root.position.x += (dx * step) / distance;
        root.position.z += (dz * step) / distance;
        root.position.y += ((target.y - root.position.y) * step) / distance;
        stride += step * 9;
        character.position.y = Math.abs(Math.sin(stride)) * 0.025;
        limbs.forEach((limb, index) => {
          limb.rotation.x =
            Math.sin(stride) * (index === 0 || index === 3 ? 0.34 : -0.34);
        });
        modelLegs.forEach(({ joint, rest, direction }) => {
          joint.rotation.x = rest + Math.sin(stride) * direction * 0.24;
        });
      },
      onDestroy() {
        root = undefined;
        resources.forEach((resource) => resource.dispose());
      },
    };
  });
  if (!registration)
    throw new Error("Matterport could not register the avatar.");
  let object:
    Awaited<ReturnType<AvatarScene["createObjects"]>>[number] | undefined;
  try {
    [object] = await scene.createObjects(1);
    object.addNode().addComponent(name);
    object.start();
  } catch (error) {
    try {
      object?.stop();
    } finally {
      registration.dispose();
    }
    throw error;
  }
  return {
    replaceCharacter(model: Three.Object3D) {
      character.clear();
      character.add(model);
      limbs = [];
      modelLegs = ["LeftUpLeg", "RightUpLeg"].flatMap((name, index) => {
        const joint = model.getObjectByName(name);
        return joint
          ? [{ joint, rest: joint.rotation.x, direction: index === 0 ? 1 : -1 }]
          : [];
      });
    },
    faceViewer(position: Position) {
      if (!root?.visible) return;
      const dx = position.x - root.position.x;
      const dz = position.z - root.position.z;
      if (Math.hypot(dx, dz) > 0.001)
        character.rotation.y = Math.atan2(dx, dz) - root.rotation.y;
    },
    leadTo(position: Position, from: Position, animate: boolean) {
      leadHeading = Math.atan2(position.x - from.x, position.z - from.z);
      snap = !animate;
      target = position;
    },
    hide() {
      target = undefined;
      placed = false;
      if (root) root.visible = false;
    },
    move(position: Position) {
      if (placed && root) {
        const { x, y, z } = root.position;
        if (
          Math.abs(y - position.y) > 0.35 ||
          Math.hypot(x - position.x, z - position.z) > 3
        )
          throw new Error("Choose a nearby floor point on the same level.");
      }
      target = position;
    },
    dispose() {
      try {
        object?.stop();
      } finally {
        registration.dispose();
      }
    },
  };
}
