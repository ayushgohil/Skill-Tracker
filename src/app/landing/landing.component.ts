import { isPlatformBrowser } from '@angular/common';
import {
    afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef,
    inject, PLATFORM_ID, signal, viewChild
} from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../core/services/theme.service';
import { HeroEffectsDirective, wipeTheme } from './hero-effects';
import { LearningDemoComponent } from './learning-demo.component';
import { TopicCollectionComponent } from './topic-collection.component';
import { FocusDemoComponent } from './focus-demo.component';
import { heatLevel, history, initialTopics, sampleTopics } from './sample-grid';

@Component({
    selector: 'app-landing',
    standalone: true,
    imports: [RouterLink, TopicCollectionComponent, FocusDemoComponent, LearningDemoComponent, HeroEffectsDirective],
    templateUrl: './landing.component.html',
    styleUrls: ['./landing.component.css', './hero.css'],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class LandingComponent {
    readonly theme = inject(ThemeService);
    readonly completed = signal(initialTopics);
    readonly finished = computed(() => sampleTopics.filter((_, i) => this.completed()[i]));
    readonly today = computed(() => this.finished().length);
    readonly candidates = computed(() => [
        ...sampleTopics.filter((_, i) => !this.completed()[i]), 'Binary search', 'Sorting', 'Trees', 'Graphs'
    ]);
    readonly revised = signal(false);
    readonly stars = signal<string[]>([]);

    toggleStar(topic: string) {
        this.stars.update(current => {
            if (current.includes(topic)) return current.filter(item => item !== topic);
            if (current.length >= 3 || !this.candidates().includes(topic)) return current;
            return [...current, topic];
        });
    }

    private readonly wave = viewChild.required<ElementRef<HTMLElement>>('wave');

    private surge?: Animation;

    updateHero(checked: boolean[]) {
        this.surge?.cancel();
        this.completed.set(checked);
        this.stars.update(current => current.filter(topic => this.candidates().includes(topic)));
        if (this.today() === sampleTopics.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            this.surge = this.wave().nativeElement.animate?.([{ transform: 'translateX(100%)' }, { transform: 'translateX(-100%)' }],
                { duration: 1460, delay: 700, easing: 'ease-in-out' });
        }
    }

    readonly heatLevel = heatLevel;
    readonly todayIndex = 69;
    readonly activeDay = signal(this.todayIndex);
    readonly days = Array.from({length: this.todayIndex + 1}, (_, index) => {
        const date = new Date();
        date.setDate(date.getDate() + index - this.todayIndex);
        const label = date.toLocaleDateString('en-GB',
            { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
        // The decorative history encodes levels. Use a sample count in each range.
        const offset = index + (history[0].length - 1) * 7 - this.todayIndex;
        const level = Number(history[offset % 7][Math.floor(offset / 7)]);
        return { label, count: [0, 1, 3, 6, 9][level] };
    });

    countFor(index: number) {
        return index === this.todayIndex ? this.today() : this.days[index].count;
    }

    moveDay(event: KeyboardEvent, index: number) {
        const moves: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
        if (!Object.hasOwn(moves, event.key)) return;
        event.preventDefault();
        const next = Math.max(0, Math.min(this.todayIndex, index + moves[event.key]));
        this.activeDay.set(next);
        (event.currentTarget as HTMLElement).parentElement?.querySelectorAll('button')[next].focus();
    }

    readonly sampleTopics = sampleTopics;
    readonly initialShared = [true, true, false, false];
    readonly personal = signal(this.initialShared);
    readonly partner = [true, false, false, false];
    readonly progress = computed(() => [this.percent(this.personal()), this.percent(this.partner)]);
    readonly zoomed = signal<string | null>(null);

    toggleShared(topic: number) {
        this.personal.update(row => row.map((checked, j) => j === topic ? !checked : checked));
    }

    toggleZoom(device: string) {
        this.zoomed.update(current => current === device ? null : device);
    }

    percent(row: boolean[]) {
        return Math.round(row.filter(Boolean).length / row.length * 100);
    }

    switchTheme(event: MouseEvent) {
        wipeTheme(event.currentTarget as HTMLElement, () => this.theme.toggle());
    }

    constructor() {
        if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

        // ThemeService follows later OS changes. Match the initial preference without saving it.
        if (!localStorage.getItem('skilltracker-theme')) {
            const dark = matchMedia('(prefers-color-scheme: dark)').matches;
            this.theme.theme.set(dark ? 'dark' : 'light');
            document.documentElement.classList.toggle('dark', dark);
        }

        const host = inject<ElementRef<HTMLElement>>(ElementRef);
        const destroy = inject(DestroyRef);
        const title = inject(Title);
        const meta = inject(Meta);
        const previous = meta.getTag('name="description"')?.content;
        // Apply the landing metadata after the router has assigned the route title.
        afterNextRender(() => {
            title.setTitle('Everything you study, in one place. | Nextlyr Skill Tracker');
            meta.updateTag({ name: 'description', content: 'Everything you study, in one place. Organize topics, notes, links and files, track your progress and plan your week with Nextlyr Skill Tracker. Free and open source.' });
            destroy.onDestroy(() => {
                if (previous !== undefined) meta.updateTag({ name: 'description', content: previous });
                else meta.removeTag('name="description"');
            });
            if (typeof IntersectionObserver === 'undefined') return;
            const observer = new IntersectionObserver(entries => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue;
                    entry.target.classList.add('entered');
                    observer.unobserve(entry.target);
                }
            }, { threshold: 0.12 });
            host.nativeElement.querySelectorAll('[data-reveal]').forEach(el => observer.observe(el));
            destroy.onDestroy(() => observer.disconnect());
        });
    }
}
