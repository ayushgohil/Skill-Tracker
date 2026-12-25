import { afterNextRender, DestroyRef, Directive, ElementRef, inject, NgZone } from '@angular/core';

import { attachGrid } from './hero-grid';

@Directive({ selector: '[appHeroEffects]' })
export class HeroEffectsDirective {
    private readonly root = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private readonly destroy = inject(DestroyRef);
    private readonly zone = inject(NgZone);

    constructor() {
        afterNextRender(() => this.zone.runOutsideAngular(() => this.listen()));
    }

    private listen() {
        const root = this.root;
        const demo = root.querySelector<HTMLElement>('app-learning-demo');
        const panel = root.matches('.window,.panel') ? root : null;
        const surface = demo ?? panel;
        const reduce = matchMedia('(prefers-reduced-motion: reduce)');
        const events = new AbortController();
        const options = { signal: events.signal, passive: true };
        const canvas = root.querySelector<HTMLCanvasElement>('canvas.mosaic');
        if (canvas && typeof ResizeObserver !== 'undefined' && typeof IntersectionObserver !== 'undefined') {
            attachGrid(root, canvas, reduce, events.signal);
        }
        let magnet: HTMLElement | null = null;

        function clear() {
            magnet?.style.removeProperty('translate');
            magnet = null;
            for (const key of ['transform', '--x', '--y', '--lit']) surface?.style.removeProperty(key);
        }

        function point(target: HTMLElement, x: number, y: number) {
            if (reduce.matches) return;
            if (surface) {
                const r = (demo?.parentElement ?? root).getBoundingClientRect();
                const u = Math.max(0, Math.min((x - r.left) / r.width, 1));
                const v = Math.max(0, Math.min((y - r.top) / r.height, 1));
                surface.style.setProperty('--x', u * 100 + '%');
                surface.style.setProperty('--y', v * 100 + '%');
                surface.style.setProperty('--lit', '1');
                if (!root.matches('.explorer')) {
                    surface.style.transform = `perspective(1150px) rotateX(${(0.5-v)*(demo ? 7 : 3)}deg) rotateY(${(u-.5)*(demo ? 9 : 4)}deg)`;
                }
            }
            const button = target.closest<HTMLElement>('button:not(.topic,.cell,.item), a:not(.brand)');
            if (magnet !== button) magnet?.style.removeProperty('translate');
            magnet = button;
            if (button) {
                const r = button.getBoundingClientRect();
                button.style.translate = `${(x-r.left-r.width/2)*.08}px ${(y-r.top-r.height/2)*.2}px`;
            }
        }

        const move = (e: PointerEvent) => point(e.target as HTMLElement, e.clientX, e.clientY);
        root.addEventListener('pointermove', move, options);
        root.addEventListener('pointerdown', move, options);
        root.addEventListener('pointerleave', clear, options);
        root.addEventListener('pointercancel', clear, options);
        root.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') clear(); }, options);
        root.addEventListener('focusout', clear, options);
        root.addEventListener('focusin', e => {
            const el = e.target as HTMLElement;
            if (!el.matches(':focus-visible')) return;
            const r = el.getBoundingClientRect();
            point(el, r.left + .7 * r.width, r.top + r.height * .3);
        }, options);
        root.addEventListener('click', e => {
            const el = (e.target as Element).closest<HTMLElement>('button:not(.cell), .btn-primary');
            if (!el || reduce.matches || !el.animate) return;
            const r = el.getBoundingClientRect();
            const ripple = document.createElement('span');
            const size = Math.hypot(r.width, r.height) * 2;
            ripple.style.cssText = `position:absolute;pointer-events:none;border-radius:50%;background:currentColor;
                height:${size}px;width:${size}px;left:${(e.detail ? e.clientX-r.left : r.width/2) - size/2}px;
                top:${(e.detail ? e.clientY-r.top : r.height/2) - size/2}px;`;
            el.append(ripple);
            ripple.animate([{ transform: 'scale(0)', opacity: .24 }, { transform: 'scale(1)', opacity: 0 }],
                { duration: 560, easing: 'ease-out' }).onfinish = () => ripple.remove();
        }, options);
        reduce.addEventListener('change', clear, options);
        this.destroy.onDestroy(() => events.abort());
    }
}

// Reveal the new theme through a growing circle in a non-interactive copy of the visible sections.
export function wipeTheme(button: HTMLElement, toggle: () => void) {
    const host = button.closest('app-landing, app-auth-shell');
    const auth = host?.matches('app-auth-shell');
    if (auth) button.focus({ preventScroll: true });
    host?.querySelector(':scope > .theme-copy')?.remove();
    if (!host || !button.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        toggle();
        return;
    }
    const { left, top, width, height } = button.getBoundingClientRect();
    const x = left + width / 2, y = top + height / 2;
    const snapshot = document.createElement('div');
    snapshot.className = 'theme-copy';
    snapshot.inert = true;
    snapshot.setAttribute('aria-hidden', 'true');
    snapshot.style.cssText = 'position:fixed; inset:0; z-index:1000; pointer-events:none; overflow:hidden;';
    const style = getComputedStyle(host);
    for (const key of ['canvas', 'ink', 'copy', 'blue', 'button', 'line', 'glow', 'shadow',
        'page', 'sheet', 'tile', 'wash', 'tint', 'green', 'border-hover']) {
        snapshot.style.setProperty('--' + key, style.getPropertyValue('--' + key));
    }
    snapshot.style.background = 'var(--canvas)';
    snapshot.style.color = 'var(--ink)';
    // The auth main is one grid. Splitting it would lose the form's column and mobile spacing.
    const sections = auth ? ':scope > main' : ':scope > header, :scope > main > *, :scope > footer';
    for (const section of host.querySelectorAll<HTMLElement>(sections)) {
        const rect = section.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= innerHeight) continue;
        const copy = section.cloneNode(true) as HTMLElement;
        copy.removeAttribute('appHeroEffects');
        copy.classList.add('snapshot');
        copy.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
        copy.style.cssText = `position:absolute; margin:0; top:${rect.top}px; left:${rect.left}px; width:${rect.width}px;`;
        const pinned = section.querySelector('.pinned')?.getBoundingClientRect();
        const windowCopy = copy.querySelector<HTMLElement>('.pinned');
        if (pinned && windowCopy) {
            windowCopy.style.cssText = `position:fixed; top:${pinned.top}px; left:${pinned.left}px; width:${pinned.width}px;`;
        }
        const grid = section.querySelector<HTMLCanvasElement>('canvas.mosaic');
        if (grid) {
            copy.querySelector<HTMLCanvasElement>('canvas.mosaic')?.getContext('2d')?.drawImage(grid, 0, 0);
            copy.querySelectorAll('.prize').forEach(el => el.remove());
        }
        snapshot.append(copy);
        if (auth) {
            const fields = section.querySelectorAll('input');
            copy.querySelectorAll('input').forEach((field, i) => {
                // Keep live values and password masking without adding credentials to markup.
                field.removeAttribute('name');
                field.autocomplete = 'off';
                field.value = fields[i].value;
            });
        }
    }
    host.append(snapshot);
    if (auth) {
        const fields = host.querySelectorAll(':scope > main input');
        snapshot.querySelectorAll('input').forEach((field, i) => field.scrollLeft = fields[i].scrollLeft);
    }
    snapshot.getAnimations({ subtree: true }).forEach(animation => {
        if (animation.effect?.getTiming().iterations === Infinity) animation.pause();
        else if (!animation.timeline || animation.timeline === document.timeline) animation.finish();
    });
    toggle();
    // Use the animation clock for easing, but paint the cutout directly. Some Chromium
    // compositors drop the entire snapshot when animating an even-odd clip path.
    const radius = Math.hypot(innerWidth, innerHeight);
    const wipe = snapshot.animate([{}, {}], { duration: 650, easing: 'cubic-bezier(.5,0,.2,1)' });
    const reveal = () => {
        const progress = wipe.effect?.getComputedTiming().progress;
        if (!snapshot.isConnected || progress == null) return;
        const r = radius * progress;
        snapshot.style.maskImage = `radial-gradient(circle at ${x}px ${y}px, transparent ${r}px, black ${r + 1}px)`;
        requestAnimationFrame(reveal);
    };
    reveal();
    wipe.onfinish = wipe.oncancel = () => snapshot.remove();
}
