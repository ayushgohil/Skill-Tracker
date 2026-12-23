import { isPlatformBrowser } from '@angular/common';
import {
    afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef,
    inject, PLATFORM_ID, signal
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../core/services/theme.service';
import { StudyClipComponent } from './study-clip.component';

@Component({
    selector: 'app-landing',
    standalone: true,
    imports: [RouterLink, StudyClipComponent],
    templateUrl: './landing.component.html',
    styleUrls: ['./landing.component.css', './hero.css'],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class LandingComponent {
    readonly theme = inject(ThemeService);
    readonly device = signal('web');
    readonly phoneOnly = signal(false);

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
        const compactHero = matchMedia('(width < 600px)');
        const phone = matchMedia('(max-width: 700px)');
        const tablet = matchMedia('(max-width: 1024px)');
        const resize = () => {
            this.phoneOnly.set(compactHero.matches);
            this.device.set(phone.matches ? 'phone' : tablet.matches ? 'tablet' : 'web');
        };
        resize();
        for (const query of [compactHero, phone, tablet]) {
            query.addEventListener('change', resize);
            destroy.onDestroy(() => query.removeEventListener('change', resize));
        }

        afterNextRender(() => {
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
