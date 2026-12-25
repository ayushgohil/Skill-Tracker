import { Component, effect, inject, input, OnDestroy } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ThemeSwitchComponent } from '../shared/theme-switch.component';
import { ThemeService } from '../core/services/theme.service';
import { HeroEffectsDirective, wipeTheme } from '../landing/hero-effects';
import { sweepScreen } from './success-sweep';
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
            if (this.success()) sweepScreen();
        });
    }

    switchTheme(event: MouseEvent) {
        wipeTheme(event.currentTarget as HTMLElement, () => this.theme.toggle());
    }

    ngOnDestroy() {
        // An approved dashboard navigation already owns the transition. Never wait for motion.
        if (!this.success() && this.router.currentNavigation()?.finalUrl?.toString() === '/dashboard') {
            sweepScreen();
        }
    }
}
