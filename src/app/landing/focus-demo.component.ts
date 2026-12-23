import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, signal, ElementRef } from '@angular/core';
import { HeroEffectsDirective } from './hero-effects';

const focusTime = 25 * 60;
const breakTime = 5 * 60;

@Component({
    selector: 'app-focus-demo',
    imports: [HeroEffectsDirective],
    templateUrl: './focus-demo.component.html',
    styleUrl: './focus-demo.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class FocusDemoComponent implements OnDestroy {
    readonly remaining = signal(focusTime);
    readonly running = signal(false);
    readonly onBreak = signal(false);
    readonly digits = computed(() => {
        const time = this.remaining();
        return (String(Math.floor(time / 60)).padStart(2, '0') + String(time % 60).padStart(2, '0')).split('');
    });
    readonly label = computed(() => this.digits().slice(0,2).join('') + ':' + this.digits().slice(2).join(''));
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private deadline = 0;
    private timer?: ReturnType<typeof setInterval>;

    toggle() {
        if (this.running()) {
            this.tick();
            this.stop();
        } else {
            this.deadline = Date.now() + this.remaining() * 1000;
            this.running.set(true);
            this.timer = setInterval(() => this.tick(), 250);
        }
    }

    skip() {
        if (this.remaining() <= 3) {
            this.finish();
            return;
        }
        this.deadline = Date.now() + 3000;
        this.display(3);
        if (!this.running()) this.toggle();
    }

    reset() {
        this.stop();
        this.onBreak.set(false);
        this.display(focusTime);
    }

    private tick() {
        // Derive the time from a deadline so throttled background tabs don't lose seconds.
        const seconds = Math.ceil((this.deadline - Date.now()) / 1000);
        if (seconds <= 0) this.finish();
        else if (seconds !== this.remaining()) this.display(seconds);
    }

    private finish() {
        this.stop();
        this.onBreak.update(value => !value);
        this.display(this.onBreak() ? breakTime : focusTime);
    }

    private display(seconds: number) {
        const old = this.digits();
        this.remaining.set(seconds);
        if (!this.host.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        this.host.querySelectorAll<HTMLElement>('.digit').forEach((cell, i) => {
            if (old[i] === this.digits()[i]) return;
            const flap = cell.querySelector<HTMLElement>('.old')!;
            const bottom = cell.querySelector<HTMLElement>('.old-bottom')!;
            bottom.textContent = flap.textContent = old[i];
            bottom.animate([{opacity: 1}, {opacity: 1}], {duration: 455});
            flap.animate([{transform: 'rotateX(0deg)'}, {transform: 'rotateX(-90deg)'}],
                {duration: 205, easing: 'ease-in'});
            cell.querySelector('.new')!.animate([{transform: 'rotateX(90deg)'}, {transform: 'rotateX(0deg)'}],
                {duration: 250, delay: 205, easing: 'ease-out', fill: 'backwards'});
        });
    }

    private stop() {
        clearInterval(this.timer);
        this.running.set(false);
    }

    ngOnDestroy() { this.stop(); }
}
