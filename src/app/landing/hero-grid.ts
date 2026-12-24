interface Cell {
    x: number;
    y: number;
    opacity: number;
    exposure: number;
    lift: number;
}

export function gridStrength(distance: number) {
    return Math.max(0, 1 - distance / 130) ** 2;
}

export function gridEase(ms: number) {
    return 1 - .84 ** (ms * 60 / 1000);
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
    const cells: Cell[] = [];
    let pointer: { x: number; y: number } | undefined;
    let frame = 0, previous = 0, release = 0;
    let visible = true;
    let blue = '', scale = 1;

    function draw(cell: Cell) {
        const { x, y, lift, opacity } = cell;
        const size = 18 * (1 + .75 * lift);
        const left = x - size / 2, top = y - 9 * lift - size / 2;
        ctx.fillStyle = blue;
        ctx.globalAlpha = opacity + (1 - opacity) * lift;
        if (lift > .03) {
            ctx.shadowColor = 'rgba(0, 35, 105, .4)';
            ctx.shadowOffsetY = 7 * lift * scale;
            ctx.shadowBlur = 10 * lift * scale;
        }
        ctx.beginPath();
        ctx.roundRect(left, top, size, size, 4);
        ctx.fill();
        if (lift > .03) {
            ctx.shadowColor = 'transparent';
            ctx.globalAlpha = lift * .65;
            ctx.fillStyle = 'white';
            ctx.fillRect(left + 4, top + 1, size - 8, 1.3);
        }
    }

    function paint(now: number) {
        frame = 0;
        const ease = gridEase(previous ? now - previous : 1000 / 60);
        const raised: Cell[] = [];
        let moving = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        for (const cell of cells) {
            const target = pointer ? cell.exposure * gridStrength(Math.hypot(pointer.x - cell.x, pointer.y - cell.y)) : 0;
            const delta = target - cell.lift;
            if (Math.abs(delta) < .002) cell.lift = target;
            else {
                cell.lift += delta * ease;
                moving = true;
            }
            if (cell.lift) raised.push(cell);
            else draw(cell);
        }
        raised.sort((a, b) => a.lift - b.lift);
        for (const cell of raised) draw(cell);
        previous = moving ? now : 0;
        if (moving) schedule();
    }

    function schedule() {
        if (visible && !frame) frame = requestAnimationFrame(paint);
    }

    function layout() {
        if (!visible || signal.aborted) return;
        const rect = canvas.getBoundingClientRect();
        const { width, height } = rect;
        if (!width || !height) return;
        const mobile = innerWidth <= 860;
        const dark = root.classList.contains('night');
        blue = getComputedStyle(root).getPropertyValue('--blue').trim();
        const boxes = Array.from(root.querySelectorAll('.kicker, h1 span, .intro p, .action > *, .note'))
            .map(el => el.getBoundingClientRect()).filter(box => box.width);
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
                cells.push({ x, y, exposure, opacity: base * (.3 + .7 * exposure) + (1 - base) * accent * exposure, lift: 0 });
            }
        }
        scale = Math.min(devicePixelRatio, 2);
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        // Paint synchronously after resizing or changing theme to avoid an empty frame.
        cancelAnimationFrame(frame);
        previous = 0;
        paint(performance.now());
    }

    function stop() {
        cancelAnimationFrame(frame);
        clearTimeout(release);
        frame = previous = 0;
        pointer = undefined;
    }
    const options = { signal, passive: true };
    function move(event: PointerEvent | Touch) {
        if (!visible || reduce.matches) return;
        clearTimeout(release);
        const rect = canvas.getBoundingClientRect();
        pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        schedule();
    }
    function leave() {
        if (!pointer) return;
        pointer = undefined;
        schedule();
    }
    root.addEventListener('pointermove', move, options);
    root.addEventListener('pointerdown', move, options);
    root.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') leave(); }, options);
    root.addEventListener('pointerup', e => {
        if (e.pointerType !== 'mouse' && pointer) release = window.setTimeout(leave, 140);
    }, options);
    root.addEventListener('pointercancel', leave, options);
    // Native panning cancels pointer events. Passive touch events keep tracking the finger.
    let dragging = false;
    root.addEventListener('touchmove', e => {
        dragging = true;
        move(e.touches[0]);
    }, options);
    function endDrag() {
        if (dragging) leave();
        dragging = false;
    }
    root.addEventListener('touchend', endDrag, options);
    root.addEventListener('touchcancel', endDrag, options);
    window.addEventListener('scroll', () => { if (!dragging) leave(); }, options);
    reduce.addEventListener('change', () => { stop(); layout(); }, options);
    const resize = new ResizeObserver(layout);
    resize.observe(canvas);
    resize.observe(root.querySelector('.intro')!);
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
