// The overlay outlives the outgoing shell. It never owns focus or gates routing.
export function sweepScreen() {
    if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) return;
    const width = innerWidth, height = innerHeight;
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    canvas.inert = true;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'success-sweep';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999';
    context.scale(ratio, ratio);
    context.fillStyle = document.documentElement.classList.contains('dark') ? '#367af9' : '#1356e7';
    document.body.querySelector(':scope > .success-sweep')?.remove();
    document.body.append(canvas);

    const pitch = Math.max(36, Math.ceil(Math.max(width, height) / 25));
    const columns = Math.ceil(width / pitch), rows = Math.ceil(height / pitch);
    const start = performance.now();
    const draw = (now: number) => {
        const elapsed = now - start;
        if (elapsed >= 540 || reduced.matches || !canvas.isConnected) {
            canvas.remove();
            return;
        }
        context.clearRect(0, 0, width, height);
        context.beginPath();
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < columns; col++) {
                // Stagger both fronts equally, with a brief fully filled frame.
                const local = elapsed - 165 * (col + row) / Math.max(1, columns + rows - 2);
                const t = Math.min(1, local / 95, (375 - local) / 95);
                if (t <= 0) continue;
                const side = (pitch - 2) * t * t * (3 - 2 * t);
                const inset = (pitch - side) / 2;
                context.roundRect(col * pitch + inset, row * pitch + inset, side, side, side * .16);
            }
        }
        context.fill();
        requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
}
