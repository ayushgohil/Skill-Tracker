import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { LandingComponent } from './landing.component';

describe('LandingComponent', () => {
    beforeEach(() => {
        vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
        TestBed.configureTestingModule({
            imports: [LandingComponent],
            providers: [provideRouter([])]
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        localStorage.removeItem('skilltracker-theme');
        document.documentElement.classList.remove('dark');
    });

    function render(): HTMLElement {
        const fixture = TestBed.createComponent(LandingComponent);
        fixture.detectChanges();
        return fixture.nativeElement;
    }

    it('applies the saved theme on a direct visit', () => {
        localStorage.setItem('skilltracker-theme', 'dark');
        render();
        expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    it('routes visitors to login and registration', () => {
        const page = render();
        const links = page.querySelectorAll<HTMLAnchorElement>('nav a, .action a');
        expect(Array.from(links, link => link.pathname)).toEqual([
            '/auth/login', '/auth/register', '/auth/register'
        ]);
    });

    it('provides mobile screenshots and defers below-the-fold images', () => {
        const page = render();
        const previews = page.querySelectorAll('main section:not(:first-child) picture');
        expect(previews.length).toBe(5);
        for (const preview of previews) {
            const image = preview.querySelector('img')!;
            expect(image.alt.trim()).not.toBe('');
            expect(image.src).toMatch(/-mobile\.webp$/);
            expect(image.getAttribute('loading')).toBe('lazy');
            expect(preview.querySelector('source')?.srcset).toMatch(/-web\.webp$/);
        }
    });
});
