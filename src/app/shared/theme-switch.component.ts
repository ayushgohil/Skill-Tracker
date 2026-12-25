import { Component, inject } from '@angular/core';
import { ThemeService } from '../core/services/theme.service';

@Component({
    selector: 'button[appThemeSwitch]',
    host: {
        '[attr.aria-label]': 'theme.isDark() ? "Switch to light mode" : "Switch to dark mode"'
    },
    template: `
        <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none"
             stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            @if (theme.isDark()) {
                <circle cx="12" cy="12" r="4"/>
                <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>
            } @else {
                <path d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z"/>
            }
        </svg>
    `
})
export class ThemeSwitchComponent {
    readonly theme = inject(ThemeService);
}
