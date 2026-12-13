const enabled = matchMedia('(prefers-reduced-motion: no-preference)');
const poses = new WeakMap();
let pointer = null;
let frame = 0;
let previous = 0;

function aim(event) {
  if (event && event.pointerType !== 'mouse') {
    if (pointer) reset();
    return;
  }
  if (!event && !pointer) return;
  pointer = event || null;
  if (!frame) {
    previous = performance.now();
    frame = requestAnimationFrame(paint);
  }
}

function paint(now) {
  // Approach 95% in 200 ms. Cap long frames to avoid jumps after a stall.
  const weight = 1 - Math.exp(-Math.min(32, Math.max(0, now - previous)) / 66);
  previous = now;
  frame = 0;
  for (const stage of document.querySelectorAll('.brand-stage')) {
    const box = stage.getBoundingClientRect();
    if (!box.width) continue;
    const dx = pointer ? pointer.clientX - box.left - box.width / 2 : 0;
    const dy = pointer ? pointer.clientY - box.top - box.height / 2 : 0;
    const distance = Math.hypot(dx, dy);
    const strength = Math.min(1, Math.max(0, distance - 8) / 150);
    const x = strength * dx / (distance || 1);
    const y = strength * dy / (distance || 1);
    const pose = poses.get(stage) || {x: 0, y: 0};
    if (Math.hypot(x - pose.x, y - pose.y) < .002) {
      pose.x = x;
      pose.y = y;
    } else {
      pose.x += (x - pose.x) * weight;
      pose.y += (y - pose.y) * weight;
      if (!frame) frame = requestAnimationFrame(paint);
    }
    poses.set(stage, pose);
    const units = .4 * stage.firstElementChild.viewBox.baseVal.width / box.width;
    stage.toggleAttribute('data-turned', Boolean(pose.x || pose.y));
    stage.style.setProperty('--yaw', pose.x * 8 + 'deg');
    stage.style.setProperty('--pitch', -pose.y * 4 + 'deg');
    stage.style.setProperty('--gaze-x', pose.x * units + 'px');
    stage.style.setProperty('--gaze-y', pose.y * units + 'px');
  }
}

function reset() {
  cancelAnimationFrame(frame);
  frame = 0;
  pointer = null;
  for (const stage of document.querySelectorAll('.brand-stage')) {
    poses.delete(stage);
    stage.removeAttribute('data-turned');
    for (const property of ['--yaw', '--pitch', '--gaze-x', '--gaze-y']) {
      stage.style.removeProperty(property);
    }
  }
}

function handleContact(event) {
  if (event.pointerType !== 'mouse') reset();
}

function leave(event) {
  if (!event.relatedTarget && event.pointerType !== 'touch') aim(null);
}

function configure() {
  reset();
  if (enabled.matches) {
    window.addEventListener('pointermove', aim, {passive:true});
    window.addEventListener('pointerdown', handleContact, {passive:true});
    window.addEventListener('pointerout', leave);
    window.addEventListener('blur', leave);
  } else {
    window.removeEventListener('pointermove', aim);
    window.removeEventListener('pointerdown', handleContact);
    window.removeEventListener('pointerout', leave);
    window.removeEventListener('blur', leave);
  }
}
window.addEventListener('pagehide', reset);
enabled.addEventListener('change', configure);
configure();
