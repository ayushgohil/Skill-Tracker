interface Cell {
    x: number;
    y: number;
    opacity: number;
    exposure: number;
}

export interface GridLayout {
    cells: Cell[];
    width: number;
    height: number;
    blue: string;
    ratio: number;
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
    const desktop = matchMedia('(min-width: 861px) and (any-hover: hover) and (any-pointer: fine)');
    const intro = root.querySelector<HTMLElement>('.intro')!;
    const surge = root.querySelector<HTMLElement>('.surge')!;
    const options = { signal, passive: true };
    let visible = false;
    let failed = false;
    let layer: HTMLCanvasElement | undefined;
    let context3d: WebGL2RenderingContext | null = null;
    let keys: ReturnType<typeof import('./hero-keys').createKeys> | undefined;
    let grid: GridLayout;

    function dispose() {
        canvas.style.visibility = '';
        layer?.removeEventListener('webglcontextlost', fallback);
        layer?.remove();
        layer = undefined;
        if (keys) keys.dispose();
        else context3d?.getExtension('WEBGL_lose_context')?.loseContext();
        context3d = null;
        keys = undefined;
    }

    function fallback() {
        failed = true;
        dispose();
    }

    async function enable() {
        if (layer || failed || !visible || !desktop.matches || reduce.matches) return;
        // Probe WebGL before requesting Three. Keep the flat canvas visible until first paint.
        const surface = canvas.cloneNode(false) as HTMLCanvasElement;
        layer = surface;
        try {
            const gl = surface.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true });
            if (!gl) return fallback();
            context3d = gl;
            surface.addEventListener('webglcontextlost', fallback, { once: true });
            const { createKeys } = await import('./hero-keys');
            if (layer !== surface || signal.aborted) return;
            keys = createKeys(surface, gl);
            if (visible) showKeys();
        } catch {
            if (layer === surface) fallback();
        }
    }

    function showKeys() {
        if (!keys || !layer) return;
        keys.layout(grid);
        layer.style.cssText = 'position:absolute; inset:0';
        canvas.after(layer);
        canvas.style.visibility = 'hidden';
    }

    function layout() {
        if (!visible || signal.aborted) return;
        const rect = canvas.getBoundingClientRect();
        const { width, height } = rect;
        if (!width || !height) return;
        const mobile = innerWidth <= 860;
        const dark = root.classList.contains('night');
        const blue = getComputedStyle(root).getPropertyValue('--blue').trim();
        const boxes = Array.from(root.querySelectorAll('.kicker, h1 span, .intro p, .action > *, .note'))
            .map(el => el.getBoundingClientRect()).filter(box => box.width);
        const cells: Cell[] = [];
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
                cells.push({ x, y, exposure, opacity: base * (.3 + .7 * exposure) + (1 - base) * accent * exposure });
            }
        }
        const ratio = Math.min(devicePixelRatio, 2);
        grid = { cells, width, height, blue, ratio };
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.fillStyle = blue;
        for (const cell of cells) {
            ctx.globalAlpha = cell.opacity;
            ctx.beginPath();
            ctx.roundRect(cell.x - 9, cell.y - 9, 18, 18, 4);
            ctx.fill();
        }
        // Cut the entire intro out of the completion sweep, including gaps between lines.
        const b = intro.getBoundingClientRect();
        const x = b.left - rect.left - 12, y = b.top - rect.top - 12;
        surge.style.clipPath = `path(evenodd, "M0 0H${width}V${height}H0Z M${x} ${y}h${b.width + 24}v${b.height + 24}h-${b.width + 24}Z")`;
        if (keys) showKeys();
        else void enable();
    }

    function preference() {
        if (!desktop.matches || reduce.matches) dispose();
        else void enable();
    }
    function leave() { keys?.point(); }
    root.addEventListener('pointermove', e => {
        if (!visible || !keys || e.pointerType !== 'mouse') return;
        const rect = canvas.getBoundingClientRect();
        keys.point({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }, options);
    root.addEventListener('pointerleave', leave, options);
    root.addEventListener('pointercancel', leave, options);
    window.addEventListener('scroll', leave, options);
    desktop.addEventListener('change', preference, options);
    reduce.addEventListener('change', preference, options);
    const resize = new ResizeObserver(layout);
    resize.observe(canvas);
    resize.observe(intro);
    const theme = new MutationObserver(layout);
    theme.observe(root, { attributes: true, attributeFilter: ['class'] });
    const observer = new IntersectionObserver(([entry]) => {
        if (visible === entry.isIntersecting) return;
        visible = entry.isIntersecting;
        if (visible) layout();
        else keys?.stop();
    });
    observer.observe(root);
    document.fonts?.ready.then(layout);
    signal.addEventListener('abort', () => {
        dispose();
        resize.disconnect();
        observer.disconnect();
        theme.disconnect();
    });
}
