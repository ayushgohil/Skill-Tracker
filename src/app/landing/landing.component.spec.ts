import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { advanceSpring, gridStrength } from './key-motion';
import { heatLevel } from './sample-grid';
import { LandingComponent } from './landing.component';
import { TopicCollectionComponent } from './topic-collection.component';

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

    it('uses smooth falloff within 110 pixels', () => {
        expect([0, 27.5, 55, 110, 150].map(gridStrength)).toEqual([1, .84375, .5, 0, 0]);
    });

    it('overshoots slightly and settles at rest across display refresh rates', () => {
        for (const rate of [30, 60, 120]) {
            const key = { height: 0, speed: 0 };
            let peak = 0;
            for (let frame = 0; frame < rate * 2; frame++) {
                advanceSpring(key, 20, 1 / rate);
                peak = Math.max(peak, key.height);
            }
            expect(peak).toBeGreaterThan(20);
            expect(peak).toBeLessThan(23);
            expect(key).toEqual({ height: 20, speed: 0 });
            for (let frame = 0; frame < rate * 2; frame++) advanceSpring(key, 0, 1 / rate);
            expect(key).toEqual({ height: 0, speed: 0 });
            expect(advanceSpring(key, 0, 1 / rate)).toBe(false);
        }
    });

    it('keeps one mask per headline line and an accessible static heading', () => {
        const heading = render().querySelector('h1')!;
        const lines = Array.from(heading.querySelectorAll('span > b'), line => line.textContent);
        expect(lines).toHaveLength(3);
        expect(lines.join(' ')).toBe(heading.getAttribute('aria-label'));
    });

    it('waits for arrival and ignores stale rewards after unticking or resetting', () => {
        const fixture = TestBed.createComponent(LandingComponent);
        fixture.detectChanges();
        const page: HTMLElement = fixture.nativeElement;
        const topic = page.querySelectorAll<HTMLButtonElement>('.topic')[1];
        const cell = page.querySelector<HTMLElement>('.today')!;
        const animations: Animation[] = [];
        const previous = HTMLElement.prototype.animate;
        HTMLElement.prototype.animate = () => {
            const animation = { cancel: vi.fn() } as unknown as Animation;
            animations.push(animation);
            return animation;
        };
        try {
            topic.click();
            fixture.detectChanges();
            expect(cell.dataset['level']).toBe('1');
            const flight = animations[0];
            flight.onfinish!.call(flight, { type: 'finish' } as AnimationPlaybackEvent);
            fixture.detectChanges();
            expect(cell.dataset['level']).toBe('2');
            topic.click();
            const next = animations.length;
            topic.click();
            const stale = animations[next];
            const finish = stale.onfinish!;
            topic.click();
            expect(stale.cancel).toHaveBeenCalled();
            topic.click();
            finish.call(stale, { type: 'finish' } as AnimationPlaybackEvent);
            fixture.detectChanges();
            expect(cell.dataset['level']).toBe('1');
            page.querySelector<HTMLButtonElement>('.reset')!.click();
            fixture.detectChanges();
            expect(page.querySelector('.prize')).toBeNull();
            expect(cell.dataset['level']).toBe('1');
            expect(fixture.componentInstance.today()).toBe(1);
        } finally {
            HTMLElement.prototype.animate = previous;
        }
    });

    it('updates completion, activity and XP together, and resets the sample', () => {
        const fixture = TestBed.createComponent(LandingComponent);
        fixture.detectChanges();
        const root: HTMLElement = fixture.nativeElement;
        const topics = root.querySelectorAll<HTMLButtonElement>('.topic');
        const check = (done: number) => {
            fixture.detectChanges();
            expect(root.querySelector('.progress-dial')?.textContent?.trim()).toBe(done * 25 + '%');
            expect(root.querySelector('.today')?.getAttribute('data-level')).toBe(String(done));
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

    it('organizes the sample into topic notes and attachments without completing a task', () => {
        media('(prefers-reduced-motion: reduce)');
        const fixture = TestBed.createComponent(LandingComponent);
        fixture.detectChanges();
        const root: HTMLElement = fixture.nativeElement;
        const loose = root.querySelectorAll<HTMLButtonElement>('.loose');
        expect(loose.length).toBe(7);
        loose[1].click();
        fixture.detectChanges();
        expect(root.querySelector('.detail pre')?.textContent).toContain('a[mid]');
        root.querySelector<HTMLButtonElement>('.assemble')!.click();
        fixture.detectChanges();
        expect(root.querySelector('.tally')?.textContent).toContain('7 items, 1 place');
        const shelves = root.querySelectorAll('.shelf');
        expect(shelves[0].querySelectorAll('.filled').length).toBe(3);
        expect(shelves[0].textContent).toMatch(/Note.*Code.*Link/);
        expect(shelves[1].querySelectorAll('.filled').length).toBe(4);
        expect(root.querySelector('.day-info .stat b')?.textContent).toBe('1');
        root.querySelector<HTMLButtonElement>('.slot[data-id="6"]')!.click();
        fixture.detectChanges();
        expect(root.querySelector('.detail')?.textContent).toContain('Google Drive');
        expect(root.querySelector('.detail audio')).toBeNull();
        root.querySelector<HTMLButtonElement>('.assemble')!.click();
        fixture.detectChanges();
        expect(root.querySelectorAll('.filled').length).toBe(0);
    });

    it('gathers the mobile pieces once on entry and leaves a reset under manual control', () => {
        media('(max-width: 980px)');
        let enter!: (ratio: number) => void;
        const disconnect = vi.fn();
        vi.stubGlobal('IntersectionObserver', class {
            disconnect = disconnect;
            constructor(private callback: IntersectionObserverCallback) {}
            observe(target: Element) {
                expect(target.tagName).toBe('ARTICLE');
                enter = ratio => this.callback(
                    [{ target, intersectionRatio: ratio } as IntersectionObserverEntry],
                    this as unknown as IntersectionObserver
                );
            }
        });
        const fixture = TestBed.createComponent(TopicCollectionComponent);
        fixture.detectChanges();
        const demo = fixture.componentInstance;
        enter(.2);
        expect(demo.count()).toBe(0);
        enter(.6);
        expect(demo.count()).toBe(7);
        expect(disconnect).toHaveBeenCalledOnce();
        demo.assemble();
        enter(.9);
        expect(demo.count()).toBe(0);
        demo.assemble();
        expect(demo.count()).toBe(7);
    });

    it('starts gathered on phones with reduced motion and still allows a reset', () => {
        media('(max-width: 980px)', '(prefers-reduced-motion: reduce)');
        const fixture = TestBed.createComponent(TopicCollectionComponent);
        fixture.detectChanges();
        const demo = fixture.componentInstance;
        expect(demo.count()).toBe(7);
        demo.assemble();
        expect(demo.count()).toBe(0);
    });

    it('revises and undoes the sample topic without changing checklist progress', () => {
        media('(prefers-reduced-motion: reduce)');
        const fixture = TestBed.createComponent(LandingComponent);
        fixture.detectChanges();
        const root: HTMLElement = fixture.nativeElement;
        const task = root.querySelector<HTMLElement>('.revision-task')!;
        const button = task.querySelector('button')!;
        const before = fixture.componentInstance.today();
        expect(task.textContent).toContain('Revision 1 of 3');
        button.click();
        fixture.detectChanges();
        expect(task.textContent).toContain('Next in 6 days');
        expect(button.textContent.trim()).toBe('Undo');
        button.click();
        fixture.detectChanges();
        expect(task.textContent).toContain('Due today');
        expect(button.textContent.trim()).toBe('Revised');
        expect(fixture.componentInstance.today()).toBe(before);
    });

    it('keeps the recap in sync and limits weekly focus to three unfinished topics', () => {
        const fixture = TestBed.createComponent(LandingComponent);
        fixture.detectChanges();
        const root: HTMLElement = fixture.nativeElement;
        const stars = root.querySelectorAll<HTMLButtonElement>('.focus-pick');
        expect(root.querySelector('.done-list')?.textContent).toContain('Arrays');
        expect(root.querySelector('.options')?.textContent).not.toContain('Arrays');
        for (let i = 0; i < 4; i++) stars[i].click();
        fixture.detectChanges();
        const picked = () => root.querySelectorAll('.focus-pick[aria-pressed=true]').length;
        expect(picked()).toBe(3);
        expect(stars[3].getAttribute('aria-disabled')).toBe('true');
        stars[1].click();
        stars[3].click();
        fixture.detectChanges();
        expect(stars[3].getAttribute('aria-pressed')).toBe('true');
        root.querySelector<HTMLButtonElement>('.topic:nth-child(2)')!.click();
        fixture.detectChanges();
        expect(picked()).toBe(2);
        expect(root.querySelector('.done-list')?.textContent).toContain('Linked lists');
        expect(root.querySelector('.options')?.textContent).not.toContain('Linked lists');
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
