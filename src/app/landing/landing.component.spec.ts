import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { heatLevel } from './sample-grid';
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
        expect(page.querySelector('.hero')?.classList.contains('night')).toBe(true);
        expect(localStorage.getItem('skilltracker-theme')).toBeNull();
        page.querySelector<HTMLButtonElement>('.theme-switch')!.click();
        expect(localStorage.getItem('skilltracker-theme')).toBe('light');
        expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    it('renders the interactive topic grid without device screenshots', () => {
        media('(max-width: 700px)', '(max-width: 1024px)');
        const page = render();
        expect(page.querySelector('.hero img, .hero video')).toBeNull();
        expect(page.querySelectorAll('.hero [role="checkbox"]').length).toBe(4);
    });

    it('updates completion, activity and XP together, and resets the sample', () => {
        const fixture = TestBed.createComponent(LandingComponent);
        fixture.detectChanges();
        const root: HTMLElement = fixture.nativeElement;
        const topics = root.querySelectorAll<HTMLButtonElement>('.topic');
        const check = (done: number) => {
            fixture.detectChanges();
            expect(root.querySelector('.progress-dial')?.textContent?.trim()).toBe(done * 25 + '%');
            expect(root.querySelector('.today')?.getAttribute('data-level')).toBe(String(heatLevel(done)));
            expect(root.querySelector('[role="status"]')?.textContent).toContain(done * 100 + ' XP');
        };
        check(1);
        topics[0].click();
        check(0);
        for (const topic of topics) topic.click();
        check(4);
        root.querySelector<HTMLButtonElement>('.reset')!.click();
        check(1);
        expect(topics[1].getAttribute('aria-checked')).toBe('false');
    });

    it('lets visitors explore a day and return to today’s count without listing topic names', () => {
        const fixture = TestBed.createComponent(LandingComponent);
        const page: HTMLElement = fixture.nativeElement;
        fixture.detectChanges();
        const days = page.querySelectorAll<HTMLButtonElement>('.cell');
        expect(days.length).toBe(70);
        days[2].click();
        fixture.detectChanges();
        expect(days[2].getAttribute('aria-pressed')).toBe('true');
        page.querySelector<HTMLButtonElement>('.topic:nth-child(2)')!.click();
        page.querySelector<HTMLButtonElement>('.day-info .return')!.click();
        fixture.detectChanges();
        expect(days[69].getAttribute('data-level')).toBe('1');
        expect(days[69].getAttribute('aria-label')).toContain('2 tasks completed');
        expect(page.querySelector('.day-info')?.textContent).not.toMatch(/Linked lists|Arrays|topics/);
        expect(page.querySelector('.day-info .stat b')?.textContent).toBe('2');
        expect(localStorage.getItem('skilltracker-theme')).toBeNull();
    });

    it('only lets the visitor tick their own shared topics', () => {
        const fixture = TestBed.createComponent(LandingComponent);
        fixture.detectChanges();
        const root: HTMLElement = fixture.nativeElement;
        const progress = () => Array.from(root.querySelectorAll('[role="progressbar"]'),
            bar => bar.getAttribute('aria-valuenow'));
        expect(progress()).toEqual(['50', '25']);
        expect(root.querySelector('.share button[aria-label^="Partner"]')).toBeNull();
        root.querySelector<HTMLButtonElement>('[aria-label="You · Stacks"]')!.click();
        fixture.detectChanges();
        expect(progress()).toEqual(['75', '25']);
        root.querySelector<HTMLButtonElement>('.share .return')!.click();
        fixture.detectChanges();
        expect(progress()).toEqual(['50', '25']);
    });

    it('carries a new topic through all three stacked steps without animation', () => {
        media('(prefers-reduced-motion: reduce)');
        const fixture = TestBed.createComponent(LandingComponent);
        fixture.detectChanges();
        const root: HTMLElement = fixture.nativeElement;
        expect(root.querySelectorAll('.window').length).toBe(3);
        root.querySelector<HTMLButtonElement>('.composer button')!.click();
        fixture.detectChanges();
        const items = root.querySelectorAll<HTMLButtonElement>('.window button.item');
        expect(items[3].textContent).toContain('Flexbox');
        items[3].click();
        fixture.detectChanges();
        expect(root.querySelector('.pane [role=status]')?.textContent).toContain('1 of 4');
        expect(root.querySelector('.day-info .stat b')?.textContent).toBe('2');
        expect(root.querySelector('.day-info')?.textContent).not.toContain('Flexbox');
    });

    it('matches the count ranges in the profile activity legend', () => {
        expect([0, 1, 2, 3, 5, 6, 8, 9, 12].map(heatLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
    });

    it('loads only the current theme’s two dashboard crops and supports zoom', () => {
        const fixture = TestBed.createComponent(LandingComponent);
        fixture.detectChanges();
        const root: HTMLElement = fixture.nativeElement;
        const images = root.querySelectorAll<HTMLImageElement>('.shot img');
        expect(images.length).toBe(2);
        images.forEach(image => {
            expect(image.src).toMatch(/-light.webp$/);
            expect(image.getAttribute('loading')).toBe('lazy');
        });
        const shot = root.querySelector<HTMLButtonElement>('.shot')!;
        shot.click();
        fixture.detectChanges();
        expect(shot.getAttribute('aria-pressed')).toBe('true');
        shot.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
        root.querySelector<HTMLButtonElement>('.theme-switch')!.click();
        fixture.detectChanges();
        expect(shot.getAttribute('aria-pressed')).toBe('false');
        images.forEach(image => expect(image.src).toMatch(/-dark.webp$/));
    });

    it('pauses, skips and switches to a break without adding activity', () => {
        vi.useFakeTimers();
        try {
            const fixture = TestBed.createComponent(LandingComponent);
            fixture.detectChanges();
            const root: HTMLElement = fixture.nativeElement;
            const click = (selector: string) => root.querySelector<HTMLButtonElement>(selector)!.click();
            const time = () => {
                fixture.detectChanges();
                return root.querySelector('[role="timer"]')!.getAttribute('aria-label');
            };
            click('.start');
            vi.advanceTimersByTime(2000);
            click('.start');
            vi.advanceTimersByTime(1000);
            expect(time()).toBe('24:58 remaining');
            click('.skip');
            expect(time()).toBe('00:03 remaining');
            vi.advanceTimersByTime(3000);
            expect(time()).toBe('05:00 remaining');
            expect(root.querySelector('.state')?.textContent).toContain('Short break');
            expect(root.querySelector('.day-info .stat b')?.textContent).toBe('1');
            click('.reset-time');
            expect(time()).toBe('25:00 remaining');
        } finally {
            vi.useRealTimers();
        }
    });
});
