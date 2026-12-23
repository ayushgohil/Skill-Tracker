import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { LandingComponent } from './landing.component';

describe('LandingComponent', () => {
    function media(...queries: string[]) {
        vi.stubGlobal('matchMedia', (query: string) => ({
            matches: queries.includes(query),
            addEventListener() {},
            removeEventListener() {}
        }));
    }

    beforeEach(() => {
        media();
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
        const links = page.querySelectorAll<HTMLAnchorElement>('nav a, .action a, .closing a');
        expect(Array.from(links, link => link.pathname)).toEqual([
            '/auth/login', '/auth/register', '/auth/register', '/auth/register'
        ]);
    });

    it('uses the system theme until a visitor chooses one', () => {
        media('(prefers-color-scheme: dark)');
        const page = render();
        expect(page.querySelector('.laptop img')?.getAttribute('src')).toContain('web-dark');
        expect(localStorage.getItem('skilltracker-theme')).toBeNull();
        page.querySelector<HTMLButtonElement>('.theme-switch')!.click();
        expect(localStorage.getItem('skilltracker-theme')).toBe('light');
        expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    it('renders only the large phone dashboard below 600px', () => {
        media('(width < 600px)', '(max-width: 700px)', '(max-width: 1024px)');
        const page = render();
        expect(page.querySelectorAll('.devices img').length).toBe(1);
        expect(page.querySelector('.handset img')?.getAttribute('src')).toContain('phone-light-600.webp');
        expect(page.querySelector('.handset img')?.getAttribute('alt')).toBeTruthy();
    });

    it('defers phone screenshots and includes still previews without playback', () => {
        media('(max-width: 700px)', '(prefers-reduced-motion: reduce)');
        const page = render();
        const images = page.querySelectorAll<HTMLImageElement>('main section:not(:first-child) img');
        expect(images.length).toBe(6);
        for (const image of images) {
            expect(image.alt.trim()).not.toBe('');
            expect(image.src).toMatch(/-phone(-light)?\.webp$/);
            expect(image.getAttribute('loading')).toBe('lazy');
        }
        expect(page.querySelector('video')).toBeNull();
    });
});
