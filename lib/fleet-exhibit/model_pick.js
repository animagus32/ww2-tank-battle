import {Raycaster, Vector2} from '../../runtime/vendor/fleet-three.mjs';

// OrbitControls owns pointer capture. A drag, a cancelled touch or a second
// finger invalidates the tap even if the pointer returns to its starting pixel.
export function onModelTap(canvas, resolve, holdTarget) {
  let down = null;
  let hoverTimer;
  function clearHover() {
    clearTimeout(hoverTimer);
    canvas.style.cursor = '';
    canvas.removeAttribute('title');
  }
  const cancel = () => { down = null; };
  canvas.addEventListener('pointerdown', event => {
    clearHover();
    down = event.isPrimary && event.button === 0 && event.buttons === 1
      ? {id:event.pointerId, x:event.clientX, y:event.clientY} : null;
    // A rolling aircraft can cross the pointer between touch-down and release.
    if(down&&holdTarget?.())down.target=resolve(event);
  });
  function moved(event) {
    return Math.hypot(event.clientX-down.x,event.clientY-down.y) > 6;
  }
  canvas.addEventListener('pointermove', event => {
    if (down && (event.buttons !== 1 || moved(event))) cancel();
    if (event.pointerType === 'mouse' && !event.buttons) {
      clearHover();
      // Only raycast once the mouse settles on a part, even on the full fleet.
      hoverTimer = setTimeout(() => {
        const part = resolve(event);
        if (part) { canvas.style.cursor='pointer'; canvas.title=part.label; }
      },140);
    }
  });
  canvas.addEventListener('pointerup', event => {
    const tap = down && event.pointerId === down.id && !moved(event);
    const target=tap&&('target' in down?down.target:resolve(event));
    cancel();
    if(target)target.activate();
  });
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  canvas.addEventListener('pointerleave', clearHover);
  window.addEventListener('blur', cancel);
  return ()=>{cancel();clearHover();};
}

const ray = new Raycaster(), ndc = new Vector2();
export function pickModel(event, canvas, camera, group) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(2*(event.clientX-rect.left)/rect.width-1, 1-2*(event.clientY-rect.top)/rect.height);
  ray.setFromCamera(ndc,camera);
  ray.near = camera.near; ray.far = camera.far;
  const meshes = [];
  group.traverseVisible(node => {
    // Mist, wake and exhaust aren't solid exhibit parts.
    if (node.isMesh && !node.material.isShaderMaterial) meshes.push(node);
  });
  return ray.intersectObjects(meshes, false)[0];
}
