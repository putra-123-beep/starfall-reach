// STARFALL REACH — keyboard and mouse.
// One job: turn key presses and clicks into a plain controls object plus
// one-shot actions the main loop consumes. No game logic lives here.

export function createInput(canvas, hooks) {
  const keys = new Set();
  const input = {
    thrust: false,
    left: false,
    right: false,
    brake: false,
  };
  // One-shot actions, set by an event and cleared by the loop after read.
  const actions = {
    scan: false,
    pause: false,
    restart: false,
    launch: false,
    beaconSite: false,
    click: null, // { x, y } in canvas pixels, or null
  };

  function syncHeld() {
    input.thrust = keys.has('KeyW') || keys.has('ArrowUp');
    input.left = keys.has('KeyA') || keys.has('ArrowLeft');
    input.right = keys.has('KeyD') || keys.has('ArrowRight');
    input.brake = keys.has('KeyS') || keys.has('ArrowDown');
  }

  function onKeyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys.add(event.code);
    syncHeld();
    if (event.code === 'KeyE') actions.scan = true;
    if (event.code === 'KeyP' || event.code === 'Escape') actions.pause = true;
    if (event.code === 'KeyR') actions.restart = true;
    if (event.code === 'Enter' || event.code === 'Space') actions.launch = true;
    if (event.code === 'KeyB') actions.beaconSite = true;
    if (hooks && hooks.onKey) hooks.onKey(event.code);
  }

  function onKeyUp(event) {
    keys.delete(event.code);
    syncHeld();
  }

  function onClick(event) {
    const rect = canvas.getBoundingClientRect();
    actions.click = {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  function onBlur() {
    keys.clear();
    syncHeld();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousedown', onClick);

  return {
    held: input,
    actions,
    consumeClick() {
      const click = actions.click;
      actions.click = null;
      return click;
    },
  };
}
