import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, signal } from '@angular/core';

const pieces = [
    { name: 'Note', path: 'M5 3h14v12l-6 6H5z M13 21v-6h6 M8 8h8 M8 12h5' },
    { name: 'Code', path: 'M7 7l-5 5 5 5 M17 7l5 5-5 5 M14 4l-4 16' },
    { name: 'Link', path: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2' },
    { name: 'Video', path: 'M3 5h12v14H3z M15 10l6-4v12l-6-4' },
    { name: 'PDF', path: 'M5 2h9l5 5v15H5z M14 2v6h5 M8 12h8 M8 16h6' },
    { name: 'Screenshot', path: 'M3 4h18v16H3z M3 17l6-6 5 5 3-3 4 4 M16 9a1 1 0 1 1-2 0 1 1 0 1 1 2 0' },
    { name: 'Audio', path: 'M3 10v4 M7 6v12 M12 2v20 M17 7v10 M21 10v4' }
];

@Component({
    selector: 'app-topic-collection',
    templateUrl: './topic-collection.component.html',
    styleUrl: './topic-collection.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class TopicCollectionComponent {
    readonly pieces = pieces;
    readonly groups = [
        { label: 'Notes', items: [0, 1, 2] },
        { label: 'Attachments', items: [3, 4, 5, 6] }
    ];
    readonly selected = signal(-1);
    readonly placed = signal(pieces.map(() => false));
    readonly arrived = signal(pieces.map(() => false));
    readonly count = computed(() => this.arrived().filter(Boolean).length);
    readonly together = computed(() => this.count() === pieces.length);
    readonly gathering = computed(() => this.placed().every(Boolean));
    private readonly flights = new Map<number, Animation>();
    private readonly order = [0, 3, 1, 4, 2, 6, 5];
    readonly values = [2, 5, 8, 12, 16, 23, 38];
    readonly frame = signal(0);
    readonly reduced = signal(false);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private mobileGathered = false;
    private timer?: ReturnType<typeof setTimeout>;

    constructor() {
        const destroy = inject(DestroyRef);
        destroy.onDestroy(() => clearTimeout(this.timer));
        afterNextRender(() => {
            const still = matchMedia('(prefers-reduced-motion: reduce)');
            const mobile = matchMedia('(max-width: 980px)');
            const desktop = matchMedia('(min-width: 981px) and (min-height: 640px)');
            const track = this.host.querySelector('.scroll-line')!;
            let observer: IntersectionObserver | undefined;
            const configure = () => {
                observer?.disconnect();
                this.reduced.set(still.matches);
                if (still.matches) {
                    clearTimeout(this.timer);
                    this.cancelMotion();
                }
                if (mobile.matches) {
                    if (this.mobileGathered) return;
                    const gather = () => {
                        if (this.mobileGathered || !mobile.matches) return;
                        this.mobileGathered = true;
                        this.move(this.order, true, 235);
                    };
                    if (still.matches) {
                        gather();
                    } else if (typeof IntersectionObserver !== 'undefined') {
                        observer = new IntersectionObserver((entries, self) => {
                            if (!entries.some(entry => entry.intersectionRatio >= .5)) return;
                            self.disconnect();
                            gather();
                        }, { threshold: .5 });
                        observer.observe(this.host.querySelector('article')!);
                    }
                    return;
                }
                if (!desktop.matches || still.matches || typeof IntersectionObserver === 'undefined') return;
                // A viewport-high track crosses the bottom edge once per piece.
                // Ignore its exit through the top so only scrolling back undoes the sequence.
                const thresholds = this.order.map((_, i) => .04 + .15 * i);
                let step = 0;
                observer = new IntersectionObserver(entries => {
                    for (const entry of entries) {
                        const ratio = entry.boundingClientRect.top < 0 ? 1 : entry.intersectionRatio;
                        const next = thresholds.filter(value => ratio >= value).length;
                        if (next > step) {
                            this.move(this.order.slice(step, next), true);
                        } else if (next < step) {
                            this.move(this.order.slice(next, step).reverse(), false);
                        }
                        step = next;
                    }
                }, { threshold: thresholds });
                observer.observe(track);
            };
            configure();
            still.addEventListener('change', configure);
            mobile.addEventListener('change', configure);
            desktop.addEventListener('change', configure);
            destroy.onDestroy(() => {
                observer?.disconnect();
                still.removeEventListener('change', configure);
                mobile.removeEventListener('change', configure);
                desktop.removeEventListener('change', configure);
            });
        });
    }

    private cancelMotion() {
        this.flights.clear();
        this.host.querySelectorAll('.loose, .slot, article').forEach(el => el.getAnimations?.().forEach(a => a.cancel()));
        this.arrived.set(this.placed());
    }

    private land(i: number, target: HTMLElement) {
        this.arrived.update(old => old.map((value, j) => i === j || value));
        target.animate([
            { transform: 'scale(.85)' },
            { transform: 'scale(1.14)', backgroundColor: 'var(--sky)', borderColor: 'var(--blue)',
                boxShadow: '0 0 0 5px var(--halo), 0 0 24px #398aff99', offset: .4 },
            { transform: 'scale(1)' }
        ], { duration: 530, easing: 'ease-out' });
        if (this.together()) {
            this.host.querySelector('article')!.animate([
                { scale: 1 }, { scale: 1.035, boxShadow: '0 0 0 12px var(--halo), 0 0 45px #3388ff66' }, { scale: 1 }
            ], { duration: 620, easing: 'ease-in-out' });
        }
    }

    private move(indices: number[], intoCard: boolean, stagger = 145) {
        const changes = indices.filter(i => this.placed()[i] !== intoCard);
        if (!changes.length) return;
        this.placed.update(old => old.map((value, i) => changes.includes(i) ? intoCard : value));
        if (!intoCard) {
            this.arrived.update(old => old.map((value, i) => value && !changes.includes(i)));
            if (changes.includes(this.selected())) {
                clearTimeout(this.timer);
                this.selected.set(-1);
            }
        }
        if (this.reduced() || typeof this.host.animate !== 'function') {
            this.arrived.set(this.placed());
            return;
        }
        const sources = this.host.querySelectorAll<HTMLElement>('.loose');
        const targets = this.host.querySelectorAll<HTMLElement>('.slot');
        const flights = changes.map(i => ({
            from: sources[i].getBoundingClientRect(), to: targets[i].getBoundingClientRect(), i
        }));
        flights.forEach(({from, to, i}, n) => {
            const current = this.flights.get(i);
            if (current) {
                current.reverse();
                return;
            }
            const x = to.left - from.left + (to.width - from.width) / 2;
            const y = to.top - from.top + (to.height - from.height) / 2;
            const motion = sources[i].animate([
                { transform: 'none', opacity: 1 },
                { transform: `translate(${x * .46}px,${y * .4 - 42}px) scale(.9)`, opacity: 1, offset: .5 },
                { transform: `translate(${x}px,${y}px) scale(.34)`, opacity: .9, offset: .92 },
                { transform: `translate(${x}px,${y}px) scale(.27)`, opacity: 0 }
            ], { duration: 590, delay: n * stagger, direction: intoCard ? 'normal' : 'reverse',
                easing: 'cubic-bezier(.4,0,.25,1)', fill: 'backwards' });
            this.flights.set(i, motion);
            motion.onfinish = () => {
                if (this.flights.get(i) !== motion) return;
                this.flights.delete(i);
                if (this.placed()[i]) this.land(i, targets[i]);
            };
        });
    }

    preview(i: number) {
        const source = this.host.querySelectorAll<HTMLElement>('.loose')[i];
        if (source.matches(':focus-visible')) {
            this.host.querySelectorAll<HTMLElement>('.slot')[i].focus({preventScroll: true});
        }
        this.move([i], true);
        this.selected.set(i);
        clearTimeout(this.timer);
        this.frame.set(0);
        if (i === 3 && !this.reduced()) this.play();
    }

    play() {
        clearTimeout(this.timer);
        if (this.reduced()) {
            this.frame.update(n => (n + 1) % 3);
            return;
        }
        this.frame.set(0);
        this.timer = setTimeout(() => {
            this.frame.set(1);
            this.timer = setTimeout(() => this.frame.set(2), 1200);
        }, 1200);
    }

    assemble() {
        // Manual controls take priority, even before the first visibility callback.
        this.mobileGathered = true;
        if (!this.gathering()) {
            this.move(this.order, true);
            return;
        }
        this.placed.set(this.pieces.map(() => false));
        this.cancelMotion();
        clearTimeout(this.timer);
        this.selected.set(-1);
    }
}
