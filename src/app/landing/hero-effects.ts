import { afterNextRender, DestroyRef, Directive, ElementRef, inject, NgZone } from '@angular/core';

// Static SVG paths keep the decorative grid out of the tab order and the DOM small.
export function makeMosaic(): string[] {
    const paths = ['', '', '', '', ''];
    for (let x = 0; x < 60; x++) {
        for (let y = 0; y < 30; y++) {
            // Two clusters taper away from the edges, leaving room for the headline.
            const edge = Math.min(Math.hypot(x * .6, 31 - y), Math.hypot((60 - x) * .85, (y - 16) * .46));
            const noise = Math.abs(Math.sin(x * 132.8 + y * 54.2) * 193.9) % 1;
            const level = Math.floor((1 - edge / 12) * 5.6 + noise * 4 - 3.5);
            if (level >= 0 && noise > .18) {
                paths[Math.min(4, level)] += `M${x*24+6} ${y*24+3}h12q3 0 3 3v12q0 3-3 3h-12q-3 0-3-3v-12q0-3 3-3z`;
            }
        }
    }
    return paths;
}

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
        const light = root.querySelector<HTMLElement>('.light');
        const reduce = matchMedia('(prefers-reduced-motion: reduce)');
        const events = new AbortController();
        const options = { signal: events.signal, passive: true };
        let magnet: HTMLElement | null = null;

        function clear() {
            magnet?.style.removeProperty('translate');
            magnet = null;
            if (light) light.style.opacity = '0';
            for (const key of ['transform', '--x', '--y', '--lit']) surface?.style.removeProperty(key);
        }

        function point(target: HTMLElement, x: number, y: number) {
            if (reduce.matches) return;
            if (light) {
                // The pattern is anchored at the lower right. Snap to its 24px cells.
                const rect = root.getBoundingClientRect();
                const dx = Math.floor((x - rect.right) / 24) * 24 + 120;
                const dy = Math.floor((y - rect.bottom) / 24) * 24 + 120;
                light.style.transform = `translate(${dx}px, ${dy}px)`;
                light.style.opacity = '1';
            }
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
    const host = button.closest('app-landing');
    if (!host || !button.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        toggle();
        return;
    }
    const { left, top, width, height } = button.getBoundingClientRect();
    const x = left + width / 2, y = top + height / 2;
    const snapshot = document.createElement('div');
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
    for (const section of host.querySelectorAll<HTMLElement>(':scope > header, :scope > main > *, :scope > footer')) {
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
        snapshot.append(copy);
    }
    host.append(snapshot);
    snapshot.getAnimations({ subtree: true }).forEach(animation => {
        if (animation.effect?.getTiming().iterations === Infinity) animation.pause();
        else if (!animation.timeline || animation.timeline === document.timeline) animation.finish();
    });
    toggle();
    const mask = (r: number) => `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z M${x-r} ${y}a${r} ${r} 0 1 0 ${r*2} 0a${r} ${r} 0 1 0 ${-r*2} 0Z")`;
    const wipe = snapshot.animate([{clipPath: mask(1)}, {clipPath: mask(Math.hypot(innerWidth, innerHeight))}],
        { duration: 650, easing: 'cubic-bezier(.5,0,.2,1)' });
    wipe.onfinish = wipe.oncancel = () => snapshot.remove();
}
