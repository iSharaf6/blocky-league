import * as THREE from 'three';

const PIXEL = new Uint8Array(4);

/**
 * Draw everything in `scene` once, the hidden things too, into one pixel that the next real frame paints over: every
 * shader is built and used, and every texture and shape is on the graphics chip, before the match begins.
 *
 * Why it matters (measured on an iPhone 15, Low Power Mode, busy): the see-through look a footballer takes when he
 * stands by a replay's lens was built the first time anyone wore it, and that one shader stopped the whole game for 3.9
 * seconds. iOS keeps it after that, so it struck the first match after every install or update, and never again when
 * anyone went looking for it. Asking three.js to compile() was not enough: that only starts a shader off, and the chip
 * finishes the job at its first draw.
 *
 * And it waits for the chip to be done. Without that the page ran on ahead of it: on a fresh install the press room and the
 * cup lift began, played for up to a second into a queue nobody saw, and stopped dead for 0.8 to 1.4 seconds in the middle
 * (22 December 2026). Reading the one pixel back holds the page here instead, before anything moves.
 *
 * Call it straight before a real render, in the same task (the pixel must not reach the screen by itself). Lamps stay as
 * they are: how many are lit is part of every shader.
 */
export function drawOnce(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
  const undo: (() => void)[] = [];
  const visit = (o: THREE.Object3D, lit: boolean): void => {
    const on = lit && o.visible;
    const was = o.visible;
    const want = (o as THREE.Light).isLight ? on : true;
    if (was !== want) {
      o.visible = want;
      undo.push(() => { o.visible = was; });
    }
    if (o.frustumCulled) {
      o.frustumCulled = false;
      undo.push(() => { o.frustumCulled = true; });
    }
    const many = o as THREE.InstancedMesh;
    if (many.isInstancedMesh && many.count === 0 && many.instanceMatrix.count > 0) {
      many.count = 1;
      undo.push(() => { many.count = 0; });
    }
    for (const c of o.children) visit(c, on);
  };
  const box = new THREE.Vector4();
  renderer.getScissor(box);
  const test = renderer.getScissorTest();
  try {
    for (const c of scene.children) visit(c, scene.visible);
    renderer.setScissor(0, 0, 1, 1);
    renderer.setScissorTest(true);
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PIXEL);
  } finally {
    for (const f of undo) f();
    renderer.setScissor(box);
    renderer.setScissorTest(test);
  }
}
