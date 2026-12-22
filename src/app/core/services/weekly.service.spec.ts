import { WeeklyService } from './weekly.service';
import { supabase } from '../supabase.client';

describe('WeeklyService', () => {
    const clearSubjects = vi.fn();
    const service = new WeeklyService({ ensureUserId: async () => 'u' } as any, { clearSubjects } as any);

    afterEach(() => {
        vi.restoreAllMocks();
        clearSubjects.mockClear();
    });

    it('uses the local Monday at any hour, including Sunday and New Year', () => {
        for (const hour of [0, 1, 9, 23]) {
            expect(service.getWeekStart(new Date(2026, 11, 22, hour))).toBe('2026-12-21');
        }
        expect(service.getWeekStart(new Date(2027, 0, 3, 23, 59))).toBe('2026-12-28');
        expect(service.getWeekStart(new Date(2027, 0, 4))).toBe('2027-01-04');
    });

    it('uses two local midnights across daylight saving changes', () => {
        const bounds = service.weekBounds(new Date(2026, 2, 8, 14));
        expect(bounds.start).toBe(new Date(2026, 2, 2).toISOString());
        expect(bounds.end).toBe(new Date(2026, 2, 9).toISOString());
    });

    it('filters by completion time with an exclusive upper bound', async () => {
        const query: any = {
            select: () => query, eq: () => query, order: () => query,
            gte: vi.fn(() => query), lt: vi.fn(() => query),
            range: async () => ({ data: [], count: 0, error: null })
        };
        vi.spyOn(supabase, 'from').mockReturnValue(query);
        vi.spyOn(service, 'weekBounds').mockReturnValue({ start: 'start', end: 'end' });
        expect(await service.getCompletedThisWeek()).toEqual([]);
        expect(query.gte).toHaveBeenCalledWith('completed_at', 'start');
        expect(query.lt).toHaveBeenCalledWith('completed_at', 'end');
    });

    it('rejects invalid choices before writing and only clears the cache after success', async () => {
        const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValueOnce({ error: new Error('failed') } as any)
            .mockResolvedValueOnce({ error: null } as any);
        for (const ids of [[], ['a', 'a'], ['a', 'b', 'c', 'd']]) {
            await expect(service.saveWeeklyReview(ids)).rejects.toThrow();
        }
        expect(rpc).not.toHaveBeenCalled();
        await expect(service.saveWeeklyReview(['a'])).rejects.toThrow('failed');
        expect(clearSubjects).not.toHaveBeenCalled();
        await service.saveWeeklyReview(['a']);
        expect(rpc).toHaveBeenLastCalledWith('save_weekly_review', {
            p_week_start: service.getWeekStart(), p_topic_ids: ['a']
        });
        expect(clearSubjects).toHaveBeenCalledTimes(1);
    });
});
