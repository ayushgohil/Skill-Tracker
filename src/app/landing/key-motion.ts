export function gridStrength(distance: number) {
    const t = Math.max(0, 1 - distance / 110);
    return t * t * (3 - 2 * t);
}

// Short substeps keep the spring stable on slower displays.
export function advanceSpring(key: { height: number; speed: number }, target: number, dt: number) {
    const steps = Math.max(1, Math.ceil(dt * 120));
    const step = dt / steps;
    for (let i = 0; i < steps; i++) {
        key.speed += (190 * (target - key.height) - 17 * key.speed) * step;
        key.height += key.speed * step;
    }
    if (Math.abs(target - key.height) < .01 && Math.abs(key.speed) < .1) {
        key.height = target;
        key.speed = 0;
        return false;
    }
    return true;
}
