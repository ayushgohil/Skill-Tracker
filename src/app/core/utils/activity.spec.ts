import { activityStreaks, countCompletedTasks } from './activity';

describe('activity totals', () => {
    it('counts children and standalone topics without counting parents twice', () => {
        const children = [true, true, true].map(completed => ({ topic_id: 'parent', completed }));
        expect(countCompletedTasks([{ topic_id: 'parent' }], children)).toBe(3);
        expect(countCompletedTasks([{ topic_id: 'other' }], children)).toBe(4);
        expect(countCompletedTasks([{ topic_id: 'parent' }], [{ topic_id: 'parent', completed: false }])).toBe(0);
    });
});

describe('activity streaks', () => {
    const day = (date: string, tasks_completed = 1) => ({ date, tasks_completed });

    it('does not start or extend a streak on zero completions', () => {
        expect(activityStreaks([day('2026-01-02', 0)], '2026-01-02').current).toBe(0);
        const logs = [day('2026-01-01'), day('2026-01-02', 0)];
        expect(activityStreaks(logs, '2026-01-02').current).toBe(1);
        expect(activityStreaks(logs, '2026-01-03').current).toBe(0);
    });

    it('deduplicates dates across New Year and breaks on a missed day', () => {
        const logs = [day('2026-01-01'), day('2025-12-31'), day('2026-01-01T12:00:00Z'),
            day('2026-01-02', 0), day('2026-01-03')];
        expect(activityStreaks(logs, '2026-01-03')).toEqual({ current: 1, best: 2 });
        expect(activityStreaks(logs, '2026-01-01').current).toBe(2);
    });

    it('continues across leap day and beyond 400 days', () => {
        const logs = Array.from({ length: 500 }, (_, i) => day(new Date(Date.UTC(2024, 0, i + 1)).toISOString()));
        expect(activityStreaks(logs, logs[499].date).current).toBe(500);
    });
});
