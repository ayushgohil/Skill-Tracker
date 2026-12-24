import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, output, signal, viewChild } from '@angular/core';

import { initialTopics, history, sampleTopics } from './sample-grid';

@Component({
    selector: 'app-learning-demo',
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './learning-demo.component.html',
    styleUrl: './learning-demo.component.css'
})
export class LearningDemoComponent {
    readonly topics = sampleTopics;
    readonly changed = output<boolean[]>();
    readonly checked = signal(initialTopics);
    readonly count = computed(() => this.checked().filter(Boolean).length);
    readonly progress = computed(() => Math.round(this.count() / this.topics.length * 100));
    readonly xp = computed(() => this.count() * 100);
    readonly days = history.map(row => Array.from(row, Number));
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly today = viewChild.required<ElementRef<HTMLElement>>('today');

    private readonly inFlight = signal(false);
    readonly cellCount = computed(() => this.count() - Number(this.inFlight()));
    private readonly rewards = new Map<Animation, HTMLElement>();
    private pop?: Animation;

    constructor() {
        inject(DestroyRef).onDestroy(() => this.clearRewards());
    }

    toggle(index: number) {
        this.clearRewards();
        this.checked.update(items => items.map((done, i) => i === index ? !done : done));
        this.changed.emit(this.checked());
        if (this.checked()[index]) this.reward(index);
    }

    reset() {
        this.checked.set(initialTopics);
        this.changed.emit(this.checked());
        this.clearRewards();
    }

    private clearRewards() {
        this.pop?.cancel();
        for (const [motion, element] of this.rewards) {
            motion.onfinish = motion.oncancel = null;
            motion.cancel();
            element.remove();
        }
        this.rewards.clear();
        this.inFlight.set(false);
    }

    private reward(index: number) {
        const root = this.host.nativeElement;
        if (!root.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const card = root.querySelector('article')!;
        const origin = root.querySelectorAll<HTMLElement>('.box')[index];
        const tile = this.today().nativeElement;

        // Measure in card coordinates so the flight follows the card as it tilts.
        const center = (element: HTMLElement) => {
            let x = element.offsetWidth / 2, y = element.offsetHeight / 2;
            for (let el = element; el && el !== card; el = el.offsetParent as HTMLElement) {
                x += el.offsetLeft;
                y += el.offsetTop;
            }
            return { x, y };
        };
        const start = center(origin);
        const end = center(tile);
        const prize = (text: string, frames: Keyframe[], duration: number) => {
            const el = document.createElement('span');
            el.className = 'prize';
            el.setAttribute('aria-hidden', 'true');
            el.textContent = text;
            el.style.cssText = `position:absolute;pointer-events:none;z-index:3;left:${start.x}px;top:${start.y}px;
                color:white;background:var(--check);box-shadow:0 4px 16px var(--halo);
                ${text ? 'padding:5px 10px;border-radius:9px;font-size:15px;font-weight:800' :
                    'width:19px;height:19px;border-radius:5px;margin:-9.5px;outline:2px solid white'}`;
            card.append(el);
            const motion = el.animate(frames, { duration, easing: 'cubic-bezier(.36,.05,.45,1)' });
            this.rewards.set(motion, el);
            motion.onfinish = motion.oncancel = event => {
                if (!this.rewards.delete(motion)) return;
                el.remove();
                if (text) return;
                this.inFlight.set(false);
                if (event.type === 'finish') {
                    this.pop = tile.animate([
                        { transform: 'scale(1)' },
                        { transform: 'scale(1.5)', boxShadow: '0 0 0 4px var(--halo)', offset: .38 },
                        { transform: 'scale(1)' }
                    ], { duration: 340, easing: 'ease-out' });
                }
            };
        };
        const dx = end.x - start.x, dy = end.y - start.y;
        this.inFlight.set(true);
        prize('', [
            { transform: 'translate(0,0)' },
            { transform: `translate(${dx*.43}px, ${dy*.15-36}px) scale(1.15) rotate(90deg)`, offset: .47 },
            { transform: `translate(${dx}px,${dy}px) scale(${tile.offsetWidth / 19}) rotate(180deg)` }
        ], 700);
        prize('+100 XP', [
            { transform: 'translate(30px,-12px) scale(.7)', opacity: 0 },
            { transform: 'translate(30px,-42px)', opacity: 1, offset: .25 },
            { transform: 'translate(30px,-70px)', opacity: 1, offset: .78 },
            { transform: 'translate(30px,-92px)', opacity: 0 }
        ], 1150);
    }
}
