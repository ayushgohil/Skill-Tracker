import {
    afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, effect, ElementRef,
    inject, input, signal, viewChild
} from '@angular/core';

@Component({
    selector: 'app-study-clip',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="media">
            <img loading="lazy" [src]="file() + '.webp'" [alt]="description()">
            @if (loaded() && !reduced()) {
                @for (path of [file()]; track path) {
                    <video #video muted playsinline loop preload="none" aria-hidden="true"
                           [poster]="path + '.webp'" (playing)="playing.set(true)" (pause)="playing.set(false)">
                        <source [src]="path + '.webm'" type="video/webm">
                        <source [src]="path + '.mp4'" type="video/mp4">
                    </video>
                }
            }
        </div>
        @if (loaded() && !reduced()) {
            <button type="button" (click)="toggle()" [attr.aria-label]="(playing() ? 'Pause ' : 'Play ') + label()">
                <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
                    @if (playing()) {
                        <path d="M3 2h3v12H3zm7 0h3v12h-3z"/>
                    } @else {
                        <path d="M3 1l11 7-11 7z"/>
                    }
                </svg>
                {{ playing() ? 'Pause' : 'Play' }} preview
            </button>
        }
    `,
    styles: `
        :host { display: block; position: relative; padding-bottom: 44px; }
        .media { position: relative; overflow: hidden; border-radius: var(--clip-radius, 16px); box-shadow: var(--clip-shadow); }
        img, video { display: block; width: 100%; aspect-ratio: var(--clip-ratio); }
        video { position: absolute; inset: 0; }
        button {
            position: absolute; bottom: 0; right: 0; height: 42px; display: flex;
            align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: inherit;
        }
        button:hover { text-decoration: underline; }
        @media (prefers-reduced-motion: reduce) { :host { padding-bottom: 0; } video, button { display: none; } }
    `
})
export class StudyClipComponent {
    readonly file = input.required<string>();
    readonly description = input.required<string>();
    readonly label = input.required<string>();
    readonly loaded = signal(false);
    readonly playing = signal(false);
    readonly reduced = signal(true);
    private readonly visible = signal(false);
    private readonly paused = signal(false);
    private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

    constructor() {
        const host = inject(ElementRef);
        const destroy = inject(DestroyRef);
        afterNextRender(() => {
            if (typeof IntersectionObserver === 'undefined') return;
            const media = matchMedia('(prefers-reduced-motion: reduce)');
            const update = () => this.reduced.set(media.matches);
            update();
            media.addEventListener('change', update);
            const observer = new IntersectionObserver(([entry]) => {
                this.visible.set(entry.isIntersecting);
                if (entry.isIntersecting) this.loaded.set(true);
            });
            observer.observe(host.nativeElement);
            destroy.onDestroy(() => {
                observer.disconnect();
                media.removeEventListener('change', update);
            });
        });

        effect(() => {
            const video = this.video()?.nativeElement;
            if (!video) return;
            if (!this.visible() || this.paused() || this.reduced()) {
                video.pause();
                return;
            }
            video.muted = true;
            video.play().catch(() => {
                if (this.video()?.nativeElement === video) this.playing.set(false);
            });
        });
    }

    toggle() {
        if (this.playing()) {
            this.paused.set(true);
        } else {
            this.paused.set(false);
            this.video()?.nativeElement.play().catch(() => this.playing.set(false));
        }
    }
}
