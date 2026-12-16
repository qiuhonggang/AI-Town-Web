interface CameraInput {
  pan(dx: number, dy: number): void;
  orbit(yaw: number, pitch: number): void;
  magnify(factor: number, origin?: { x: number; y: number }): void;
  click(event: PointerEvent): void;
  hover(event: PointerEvent): void;
  clearHover(): void;
}

interface Drag {
  id: number;
  button: 0 | 1;
  mode: 'pan' | 'orbit';
  x: number;
  y: number;
  moved: boolean;
}

interface WebKitGesture extends Event {
  rotation?: number;
  scale?: number;
  clientX?: number;
  clientY?: number;
}

const rotateSpeed = .007;
const tiltSpeed = .005;

export function bindCameraInput(canvas: HTMLCanvasElement, input: CameraInput) {
  const mac = /Mac/i.test(navigator.platform);
  if (mac) canvas.parentElement?.classList.add('has-mac-controls');
  let drag: Drag | null = null;
  let pointer: { x: number; y: number } | undefined;
  let gesture: { rotation: number; scale: number } | null = null;
  let wheelBurst = { time: -Infinity, pan: false };

  function stopDrag() {
    const id = drag?.id;
    drag = null;
    canvas.classList.remove('is-dragging', 'is-orbiting');
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' && !event.isPrimary) {
      stopDrag();
      input.clearHover();
      return;
    }
    if (drag || (event.button !== 0 && event.button !== 1)) return;
    const orbit = event.button === 1 || event.altKey;
    drag = {
      id: event.pointerId,
      button: event.button,
      mode: orbit ? 'orbit' : 'pan',
      x: event.clientX,
      y: event.clientY,
      moved: false,
    };
    if (orbit) {
      event.preventDefault();
      input.clearHover();
      canvas.classList.add('is-orbiting');
    }
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', event => {
    pointer = { x: event.clientX, y: event.clientY };
    if (!drag) {
      input.hover(event);
      return;
    }
    if (event.pointerId !== drag.id) return;
    const held = drag.button === 1 ? 4 : 1;
    if (event.pointerType === 'mouse' && !(event.buttons & held)) {
      stopDrag();
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < (drag.mode === 'orbit' ? 2 : 5)) return;
    drag.moved = true;
    drag.x = event.clientX;
    drag.y = event.clientY;
    input.clearHover();
    if (drag.mode === 'orbit') {
      input.orbit(-dx * rotateSpeed, dy * tiltSpeed);
    } else {
      canvas.classList.add('is-dragging');
      input.pan(dx, dy);
    }
  });

  canvas.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const shouldClick = drag.mode === 'pan' && !drag.moved && event.button === 0;
    stopDrag();
    if (shouldClick) input.click(event);
  });
  function cancelPointer(event: PointerEvent) {
    if (event.pointerId !== drag?.id) return;
    stopDrag();
    input.clearHover();
  }
  canvas.addEventListener('pointercancel', cancelPointer);
  canvas.addEventListener('lostpointercapture', cancelPointer);
  canvas.addEventListener('pointerleave', () => { pointer = undefined; input.clearHover(); });
  // Some browsers start middle-button auto-scroll on mousedown, before auxclick.
  canvas.addEventListener('mousedown', event => {
    if (event.button === 1) event.preventDefault();
  });
  canvas.addEventListener('auxclick', event => {
    if (event.button === 1) event.preventDefault();
  });

  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    if (gesture || drag) return;
    const mode = event.deltaMode;
    const units = mode === WheelEvent.DOM_DELTA_LINE ? 16
      : mode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1;
    const dx = event.deltaX * units;
    const dy = event.deltaY * units;
    const origin = { x: event.clientX, y: event.clientY };
    if (event.ctrlKey || event.metaKey) {
      input.magnify(Math.exp(-Math.max(-120, Math.min(120, dy)) * .014), origin);
      return;
    }
    if (event.altKey) {
      input.orbit((dx || dy) * rotateSpeed, dx ? -dy * tiltSpeed : 0);
      return;
    }

    // Wheel events don't expose a device type. Retain the first continuous
    // signal across the same gesture so a fast trackpad swipe won't switch modes.
    const legacyY = (event as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
    const notched = typeof legacyY === 'number' && legacyY !== 0 && legacyY % 120 === 0;
    const continuousMac = mac && mode === WheelEvent.DOM_DELTA_PIXEL
      && (typeof legacyY === 'number' ? !notched : Math.abs(dy) < 55 || !Number.isInteger(dy));
    const now = event.timeStamp;
    const pan = Math.abs(dx) > 0 || continuousMac || (now - wheelBurst.time < 140 && wheelBurst.pan);
    wheelBurst = { time: now, pan };
    if (pan) input.pan(-dx, -dy);
    else if (dy) input.magnify(Math.exp(-Math.max(-150, Math.min(150, dy)) * .0038), origin);
  }, { passive: false });

  // Safari exposes native pinch and two-finger twist through WebKit gestures.
  canvas.addEventListener('gesturestart', (event: WebKitGesture) => {
    event.preventDefault();
    if (drag) return;
    gesture = { rotation: event.rotation ?? 0, scale: event.scale ?? 1 };
  }, { passive: false });
  canvas.addEventListener('gesturechange', (event: WebKitGesture) => {
    event.preventDefault();
    if (!gesture) return;
    const scale = event.scale ?? gesture.scale;
    const rotation = event.rotation ?? gesture.rotation;
    if (Number.isFinite(scale) && scale > 0 && gesture.scale > 0 && scale !== gesture.scale) {
      const origin = typeof event.clientX === 'number' && typeof event.clientY === 'number'
        ? { x: event.clientX, y: event.clientY } : pointer;
      input.magnify(scale / gesture.scale, origin);
      gesture.scale = scale;
    }
    if (Number.isFinite(rotation)) {
      input.orbit((rotation - gesture.rotation) * Math.PI / 180, 0);
      gesture.rotation = rotation;
    }
  }, { passive: false });
  window.addEventListener('gestureend', event => {
    if (!gesture) return;
    event.preventDefault();
    gesture = null;
  }, { capture: true, passive: false });

  window.addEventListener('blur', () => {
    stopDrag();
    gesture = null;
    input.clearHover();
  });
}
