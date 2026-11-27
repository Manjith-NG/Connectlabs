import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { MpSdk } from "@matterport/sdk";
import { createAvatarInScene, type AvatarScene } from "./matterport-avatar";

export async function createProjectedAvatar(
  sdk: MpSdk,
  button: HTMLButtonElement,
  canvas: HTMLCanvasElement,
  iframe: HTMLIFrameElement,
  reducedMotion: boolean,
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(180, 208, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6eb, 0xc5d0df, 2.1));
  const key = new THREE.DirectionalLight(0xfff3e4, 2.4);
  scene.add(key, key.target);
  const camera = new THREE.OrthographicCamera(
    -0.87,
    0.87,
    1.005,
    -1.005,
    0.1,
    25,
  );
  const aim = new THREE.Vector3(0, 0.85, 0);
  const canvasFeet = new THREE.Vector3();
  const canvasHead = new THREE.Vector3();
  let component: ReturnType<Parameters<AvatarScene["register"]>[1]> | undefined;
  let root: THREE.Object3D | undefined;
  const adapter: AvatarScene = {
    async register(_name, factory) {
      component = factory();
      return { dispose() {} };
    },
    async createObjects() {
      return [
        {
          addNode: () => ({ addComponent() {} }),
          start() {
            const instance = component!;
            const outputs: { objectRoot?: THREE.Object3D } = instance.outputs;
            instance.onInit.call({ context: { three: THREE }, outputs });
            root = outputs.objectRoot;
            if (root) scene.add(root);
          },
          stop() {
            component?.onDestroy();
          },
        },
      ];
    },
  };
  let avatar: Awaited<ReturnType<typeof createAvatarInScene>>;
  let model: THREE.Object3D | undefined;
  function disposeModel() {
    const resources = new Set<{ dispose(): void }>();
    model?.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      resources.add(object.geometry);
      for (const material of [object.material].flat()) {
        resources.add(material);
        Object.values(material).forEach((value) => {
          if (value instanceof THREE.Texture) resources.add(value);
        });
      }
      if (object instanceof THREE.SkinnedMesh) resources.add(object.skeleton);
    });
    resources.forEach((resource) => resource.dispose());
  }
  try {
    model = (
      await new GLTFLoader().loadAsync(
        `${import.meta.env.BASE_URL}images/walking-guide-avatar.glb`,
      )
    ).scene;
    const box = new THREE.Box3().setFromObject(model);
    const modelHeight = box.max.y - box.min.y;
    if (!Number.isFinite(modelHeight) || modelHeight <= 0)
      throw new Error("The walking guide model has no visible geometry.");
    const center = box.getCenter(new THREE.Vector3());
    const scale = 1.74 / modelHeight;
    const upright = new THREE.Group();
    upright.scale.setScalar(scale);
    upright.position.set(
      -center.x * scale,
      -box.min.y * scale,
      -center.z * scale,
    );
    upright.add(model);
    avatar = await createAvatarInScene(adapter, reducedMotion);
    avatar.replaceCharacter(upright);
  } catch (error) {
    disposeModel();
    renderer.dispose();
    throw error;
  }

  let previous = performance.now();
  renderer.setAnimationLoop((time) => {
    component?.onTick(Math.max(0, time - previous));
    previous = time;
    const pose = latestPose;
    const width = iframe.clientWidth;
    const height = iframe.clientHeight;
    if (!root?.visible || !pose || !width || !height) {
      button.hidden = true;
      return;
    }
    const size = { w: width, h: height };
    const feet = sdk.Conversion.worldToScreen(root.position, pose, size);
    const head = sdk.Conversion.worldToScreen(
      { x: root.position.x, y: root.position.y + 1.74, z: root.position.z },
      pose,
      size,
    );
    const projectedHeight = feet.y - head.y;
    if (
      !Number.isFinite(projectedHeight) ||
      projectedHeight <= 0 ||
      !(feet.z >= 0 && feet.z <= 1) ||
      !(head.z >= 0 && head.z <= 1) ||
      feet.x < 0 ||
      feet.x > width ||
      feet.y < 0 ||
      head.y > height
    ) {
      button.hidden = true;
      return;
    }
    aim.set(root.position.x, root.position.y + 0.85, root.position.z);
    camera.position
      .set(
        pose.position.x - aim.x,
        pose.position.y - aim.y,
        pose.position.z - aim.z,
      )
      .normalize()
      .multiplyScalar(5)
      .add(aim);
    camera.lookAt(aim);
    key.position.copy(camera.position).add(new THREE.Vector3(-2, 2, 0));
    key.target.position.copy(aim);
    camera.updateMatrixWorld();
    canvasFeet.copy(root.position).project(camera);
    canvasHead.copy(root.position);
    canvasHead.y += 1.74;
    canvasHead.project(camera);

    // Match the model's actual foot and head positions to the scan projection.
    const canvasSpan = (canvasHead.y - canvasFeet.y) / 2;
    const displayHeight = projectedHeight / canvasSpan;
    if (
      !Number.isFinite(displayHeight) ||
      displayHeight < 12 ||
      displayHeight > height * 1.5
    ) {
      button.hidden = true;
      return;
    }
    const displayWidth = (displayHeight * 180) / 208;
    const anchorX = ((canvasFeet.x + 1) * displayWidth) / 2;
    const anchorY = ((1 - canvasFeet.y) * displayHeight) / 2;
    const frameBounds = iframe.getBoundingClientRect();
    button.hidden = false;
    const parent = button.offsetParent;
    const parentBounds = parent?.getBoundingClientRect();
    const left =
      frameBounds.left +
      iframe.clientLeft -
      (parentBounds?.left ?? 0) -
      (parent?.clientLeft ?? 0);
    const top =
      frameBounds.top +
      iframe.clientTop -
      (parentBounds?.top ?? 0) -
      (parent?.clientTop ?? 0);
    button.style.left = `${left + feet.x - anchorX}px`;
    button.style.top = `${top + feet.y - anchorY}px`;
    button.style.height = `${displayHeight}px`;
    button.style.width = `${displayWidth}px`;
    button.style.transformOrigin = `${anchorX}px ${anchorY}px`;
    button.style.transform = `rotate(${Math.atan2(head.x - feet.x, projectedHeight)}rad)`;
    avatar.faceViewer(pose.position);
    renderer.render(scene, camera);
  });
  let latestPose: MpSdk.Camera.Pose | undefined;
  const poseSubscription = sdk.Camera.pose.subscribe((pose) => {
    latestPose = pose;
  });
  return {
    leadTo: avatar.leadTo,
    hide: avatar.hide,
    dispose() {
      renderer.setAnimationLoop(null);
      poseSubscription.cancel();
      try {
        avatar.dispose();
      } finally {
        disposeModel();
        renderer.dispose();
      }
    },
  };
}
