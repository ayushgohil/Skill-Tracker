interface Point { x: number; y: number }

interface Cell extends Point {
    opacity: number;
    exposure: number;
    glow: number;
    held: number;
}

const radius = 55;

export function trailDecay(elapsedMs: number) {
    return .955 ** (elapsedMs * 60 / 1000);
}

// Distance to the whole stroke fills the spaces between sparse pointer events.
export function trailStrength(cell: Point, start: Point, end: Point) {
    const dx = end.x - start.x, dy = end.y - start.y;
    const px = cell.x - start.x, py = cell.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSquared)) : 0;
    const falloff = Math.max(0, 1 - Math.hypot(px - t * dx, py - t * dy) / radius);
    return falloff * falloff * (3 - 2 * falloff);
}

// Preserve the original two clusters, anchored to the lower right of the hero.
function mosaic(x: number, y: number) {
    if (x < 0 || y < 0) return 0;
    const edge = Math.min(Math.hypot(x * .6, 31 - y), Math.hypot((60 - x) * .85, (y - 16) * .46));
    const noise = Math.abs(Math.sin(x * 132.8 + y * 54.2) * 193.9) % 1;
    const level = Math.floor((1 - edge / 12) * 5.6 + noise * 4 - 3.5);
    return level >= 0 && noise > .18 ? [.09, .18, .34, .55, .9][Math.min(4, level)] : 0;
}

export function attachGrid(root: HTMLElement, canvas: HTMLCanvasElement, reduce: MediaQueryList, signal: AbortSignal) {
    const context = canvas.getContext('2d');
    if (!context) return;
    const ctx = context;
    const intro = root.querySelector<HTMLElement>('.intro')!;
    const surge = root.querySelector<HTMLElement>('.surge');
    const options = { signal, passive: true };
    let visible = false;
    const cells: Cell[] = [];
    const active = new Set<Cell>();
    let previous: Point | undefined;
    let frame = 0, last = 0;

    function draw(cell: Cell) {
        const size = 18 + 2 * cell.glow;
        ctx.globalAlpha = cell.opacity + (1 - cell.opacity) * cell.glow;
        ctx.beginPath();
        ctx.roundRect(cell.x - size / 2, cell.y - size / 2, size, size, 4);
        ctx.fill();
    }

    function fade(now: number) {
        frame = 0;
        const decay = trailDecay(Math.max(0, now - last));
        last = now;
        let fading = false;
        for (const cell of active) {
            cell.glow = Math.max(cell.held, cell.glow * decay);
            if (cell.glow - cell.held < .016) cell.glow = cell.held;
            else fading = true;
            ctx.clearRect(cell.x - 11, cell.y - 11, 22, 22);
            draw(cell);
            if (!cell.glow) active.delete(cell);
        }
        if (fading) frame = requestAnimationFrame(fade);
    }

    function schedule() {
        if (!frame && active.size) {
            last = performance.now();
            frame = requestAnimationFrame(fade);
        }
    }

    function trace(event: PointerEvent | Touch) {
        if (!visible || reduce.matches) return;
        const rect = canvas.getBoundingClientRect();
        const end = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        const start = previous ?? end;
        const left = Math.min(start.x, end.x) - radius, right = Math.max(start.x, end.x) + radius;
        const top = Math.min(start.y, end.y) - radius, bottom = Math.max(start.y, end.y) + radius;
        for (const cell of active) cell.held = 0;
        for (const cell of cells) {
            if (!cell.exposure || cell.x < left || cell.x > right || cell.y < top || cell.y > bottom) continue;
            const strength = cell.exposure * trailStrength(cell, start, end);
            if (!strength) continue;
            cell.glow = Math.max(cell.glow, strength);
            cell.held = cell.exposure * trailStrength(cell, end, end);
            active.add(cell);
        }
        previous = end;
        schedule();
    }

    function leave() {
        previous = undefined;
        for (const cell of active) cell.held = 0;
        schedule();
    }

    function stop() {
        cancelAnimationFrame(frame);
        frame = 0;
        previous = undefined;
        active.clear();
    }

    function layout() {
        if (!visible || signal.aborted) return;
        const rect = canvas.getBoundingClientRect();
        const { width, height } = rect;
        if (!width || !height) return;
        const mobile = innerWidth <= 860;
        const dark = root.classList.contains('night');
        const blue = getComputedStyle(root).getPropertyValue('--blue').trim();
        const boxes = Array.from(root.querySelectorAll('.kicker, h1 span, .intro p, .action > *, .note, [data-grid-quiet]'))
            .map(el => el.getBoundingClientRect()).filter(box => box.width);
        stop();
        cells.length = 0;
        for (let i = 0; i * 24 < width; i++) {
            for (let j = 0; j * 24 < height; j++) {
                const x = width - i * 24 - 12, y = height - j * 24 - 12;
                const px = rect.left + x, py = rect.top + y;
                let exposure = 1;
                for (const b of boxes) {
                    const distance = Math.hypot(Math.max(b.left - px, 0, px - b.right), Math.max(b.top - py, 0, py - b.bottom));
                    exposure = Math.min(exposure, Math.max(0, (distance - 16) / 60));
                }
                const fade = mobile ? Math.hypot((x / width - .5) / .75, (y / height - .22) / .35)
                    : (Math.hypot((x / width - .28) / .63, (y / height - .45) / .64) - .14) / .86;
                const base = (dark ? .075 : .052) * Math.max(0, Math.min(1, fade));
                const accent = mosaic(59 - i, 29 - j) * (mobile ? .52 : 1);
                cells.push({ x, y, exposure, glow: 0, held: 0, opacity: base * (.3 + .7 * exposure) + (1 - base) * accent * exposure });
            }
        }
        const ratio = Math.min(devicePixelRatio, 2);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.fillStyle = blue;
        for (const cell of cells) draw(cell);
        if (!surge) return;
        // Cut the entire intro out of the completion sweep, including gaps between lines.
        const b = intro.getBoundingClientRect();
        const x = b.left - rect.left - 12, y = b.top - rect.top - 12;
        surge.style.clipPath = `path(evenodd, "M0 0H${width}V${height}H0Z M${x} ${y}h${b.width + 24}v${b.height + 24}h-${b.width + 24}Z")`;
    }

    // Passive touch events continue during native scrolling after pointercancel.
    function pointer(e: PointerEvent) {
        if (e.pointerType !== 'touch') trace(e);
    }
    let touching = false;
    function touch(e: TouchEvent) {
        touching = e.touches.length > 0;
        if (e.touches.length === 1) trace(e.touches[0]);
        else leave();
    }
    root.addEventListener('pointermove', pointer, options);
    root.addEventListener('pointerdown', pointer, options);
    root.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') leave(); }, options);
    root.addEventListener('pointercancel', e => { if (e.pointerType !== 'touch') leave(); }, options);
    root.addEventListener('touchstart', touch, options);
    root.addEventListener('touchmove', touch, options);
    root.addEventListener('touchend', touch, options);
    root.addEventListener('touchcancel', touch, options);
    window.addEventListener('scroll', () => { if (!touching) leave(); }, options);
    reduce.addEventListener('change', layout, options);
    const resize = new ResizeObserver(layout);
    resize.observe(canvas);
    resize.observe(intro);
    const theme = new MutationObserver(layout);
    theme.observe(root, { attributes: true, attributeFilter: ['class'] });
    const observer = new IntersectionObserver(([entry]) => {
        if (visible === entry.isIntersecting) return;
        visible = entry.isIntersecting;
        if (visible) layout();
        else stop();
    });
    observer.observe(root);
    document.fonts?.ready.then(layout);
    signal.addEventListener('abort', () => {
        stop();
        resize.disconnect();
        observer.disconnect();
        theme.disconnect();
    });
}
