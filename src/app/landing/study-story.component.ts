import { NgTemplateOutlet } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, output, signal } from '@angular/core';
import { HeroEffectsDirective } from './hero-effects';

@Component({
    selector: 'app-study-story',
    imports: [NgTemplateOutlet, HeroEffectsDirective],
    templateUrl: './study-story.component.html',
    styleUrl: './study-story.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class StudyStoryComponent {
    readonly steps = [
        { title: 'Start with a subject.', text: 'What are you learning? Give it a name and a color of its own.', tab: 'New subject' },
        { title: 'Split it into topics.', text: 'Make each topic small enough for one study session. Add subtopics, notes and files as you go.', tab: 'Topic list' },
        { title: 'Tick off what you know.', text: 'Mark a topic complete. Your progress updates, and you can see what’s left.', tab: 'Progress' }
    ];
    readonly changed = output<number>();
    readonly colors = ['Blue', 'Violet', 'Teal', 'Amber'];
    readonly color = signal(0);
    readonly active = signal(0);
    readonly stacked = signal(true);
    readonly subject = signal('Web Development');
    readonly draft = signal('Web Development');
    readonly created = signal(false);
    readonly topics = signal(['HTML', 'CSS', 'JavaScript']);
    readonly extra = signal('Flexbox');
    readonly done = signal([false, false, false]);
    readonly count = computed(() => this.done().filter(Boolean).length);
    readonly repeated = computed(() => this.topics().some(t => t.toLowerCase() === this.extra().trim().toLowerCase()));

    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

    goToStep(index: number) {
        this.host.querySelectorAll('.chapter')[index]?.scrollIntoView({block: 'center'});
    }

    constructor() {
        const destroy = inject(DestroyRef);
        afterNextRender(() => {
            if (typeof IntersectionObserver === 'undefined') return;
            const layout = matchMedia('(max-width: 860px), (max-height: 600px), (prefers-reduced-motion: reduce)');
            const sections = this.host.querySelectorAll<HTMLElement>('.chapter');
            // Use pixels for the observation band. Percentage margins can resolve
            // against the viewport width and collapse the band on short desktops.
            let observer: IntersectionObserver | undefined;
            const update = () => {
                observer?.disconnect();
                this.stacked.set(layout.matches);
                if (layout.matches) return;
                const inset = Math.floor(window.innerHeight / 2) - 1;
                observer = new IntersectionObserver(entries => {
                    for (const entry of entries) {
                        if (entry.isIntersecting) {
                            this.active.set(Number((entry.target as HTMLElement).dataset['step']));
                        }
                    }
                }, { rootMargin: `-${inset}px 0px` });
                sections.forEach(el => observer!.observe(el));
            };
            update();
            window.addEventListener('resize', update);
            layout.addEventListener('change', update);
            destroy.onDestroy(() => {
                window.removeEventListener('resize', update);
                layout.removeEventListener('change', update);
                observer?.disconnect();
            });
        });
    }

    createSubject() {
        if (!this.draft().trim()) return;
        this.subject.set(this.draft().trim().replace(/\w\S*/g, word => word[0].toUpperCase() + word.slice(1)));
        this.created.set(true);
    }

    addTopic() {
        if (!this.extra().trim() || this.repeated() || this.topics().length >= 5) return;
        this.topics.update(items => [...items, this.extra().trim()]);
        this.done.update(items => [...items, false]);
        this.extra.set('');
    }

    toggle(index: number) {
        this.done.update(items => items.map((item,i) => i === index ? !item : item));
        this.changed.emit(this.count());
    }
}
