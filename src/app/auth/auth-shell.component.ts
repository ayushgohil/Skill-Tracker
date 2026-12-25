import { Component, effect, inject, input, OnDestroy } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ThemeSwitchComponent } from '../shared/theme-switch.component';
import { ThemeService } from '../core/services/theme.service';
import { HeroEffectsDirective } from '../landing/hero-effects';
import { history } from '../landing/sample-grid';

@Component({
    selector: 'app-auth-shell',
    imports: [ThemeSwitchComponent, RouterLink, HeroEffectsDirective],
    templateUrl: './auth-shell.component.html',
    styleUrls: ['../shared/public-page.css', './auth-shell.component.css']
})
export class AuthShellComponent implements OnDestroy {
    readonly activity = input(false);
    readonly success = input(false);
    readonly theme = inject(ThemeService);
    readonly sample = history.flatMap(row => Array.from(row, Number));
    private readonly router = inject(Router);

    constructor() {
        this.theme.followDeviceIfUnset();
        effect(() => {
            if (this.success()) this.sweep();
        });
    }

    ngOnDestroy() {
        // An approved dashboard navigation already owns the transition. Never wait for motion.
        if (!this.success() && this.router.currentNavigation()?.finalUrl?.toString() === '/dashboard') {
            this.sweep();
        }
    }

    private sweep() {
        if (typeof document === 'undefined' || !document.body.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const strip = document.createElement('div');
        strip.setAttribute('aria-hidden', 'true');
        strip.style.cssText = 'position:fixed;top:0;left:0;display:flex;gap:4px;pointer-events:none;z-index:9999';
        for (let i = 0; i < 12; i++) {
            const square = document.createElement('span');
            square.style.cssText = 'width:12px;height:12px;border-radius:3px;background:#2164ee';
            square.style.opacity = String((i + 1) / 12);
            strip.append(square);
        }
        document.body.append(strip);
        const animation = strip.animate([{ transform: 'translateX(-100%)' }, { transform: 'translateX(100vw)' }],
            { duration: 490, easing: 'ease-in-out' });
        animation.onfinish = animation.oncancel = () => strip.remove();
    }
}
