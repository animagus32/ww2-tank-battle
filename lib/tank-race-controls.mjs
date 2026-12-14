const TAP_WINDOW_MS = 300;

export const keyBindings = {
    KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
    ShiftLeft: 'boost', ShiftRight: 'boost', Space: 'drift', KeyJ: 'fire', KeyF: 'fire',
};

// Key codes and numeric pointer IDs identify physical inputs. Browsers may assign
// different pointer IDs to successive taps, even when the same thumb makes both.
export function raceControls() {
    const pressed = new Map();
    let firstTap = null, driftSource = null;
    let firePressed = false;

    function clearGesture() {
        firstTap = null;
        driftSource = null;
    }
    function press(source, action, time) {
        if (pressed.has(source)) return;
        const held = new Set(pressed.values());
        pressed.set(source, action);
        // A quick key tap may begin and end between simulation ticks.
        if (action === 'fire' && typeof source === 'string') firePressed = true;
        if (action === 'brake') clearGesture();
        if (action !== 'left' && action !== 'right') return;
        if (held.has('left') || held.has('right') || held.has('brake')) {
            clearGesture();
            return;
        }
        if (firstTap?.action === action && typeof firstTap.source === typeof source &&
            time - firstTap.time <= TAP_WINDOW_MS) {
            firstTap = null;
            driftSource = source;
        } else {
            firstTap = {source, action, time};
        }
    }
    function release(source, cancelled = false) {
        if (!pressed.delete(source)) return;
        if (source === driftSource || (cancelled && source === firstTap?.source)) clearGesture();
    }
    function touchHeld(action) {
        for (const [source, control] of pressed) {
            if (typeof source === 'number' && control === action) return true;
        }
        return false;
    }
    function read() {
        const held = new Set(pressed.values());
        const fire = firePressed || held.has('fire');
        firePressed = false;
        return {
            gas: held.has('gas') || touchHeld('drift') || typeof driftSource === 'number',
            brake: held.has('brake'), boost: held.has('boost'), fire,
            steer: Number(held.has('right')) - Number(held.has('left')),
            drift: held.has('drift') || driftSource !== null,
        };
    }
    function clear() {
        pressed.clear();
        firePressed = false;
        clearGesture();
    }
    return {press, release, clear, clearGesture, touchHeld, read};
}
