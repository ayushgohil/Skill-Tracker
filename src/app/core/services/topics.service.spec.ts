import { TopicsService } from './topics.service';
import { supabase } from '../supabase.client';

describe('TopicsService progress writes', () => {
    afterEach(() => vi.restoreAllMocks());

    it('orders writes per topic, continues after failure and keeps checkboxes separate', async () => {
        let finish!: () => void;
        const first = new Promise<void>(resolve => { finish = resolve; });
        const upsert = vi.fn(async (row: { notes?: string }) => {
            if (row.notes === 'old') {
                await first;
                return { error: new Error('offline') };
            }
            return { error: null };
        });
        vi.spyOn(supabase, 'from').mockReturnValue({ upsert } as any);
        const service = new TopicsService(
            { syncActivity: vi.fn() } as any,
            { incrementDbCall: vi.fn(), clearSubjects: vi.fn() } as any,
            { currentUser: () => ({ id: 'u' }) } as any
        );
        const old = service.upsertProgress('a', { notes: 'old' });
        const latest = service.upsertProgress('a', { notes: 'latest' });
        const tick = service.upsertProgress('a', { completed: true });
        await service.upsertProgress('b', { notes: 'independent' });
        expect(upsert).toHaveBeenCalledTimes(2);
        finish();
        await expect(old).rejects.toThrow('offline');
        await Promise.all([latest, tick]);
        const rows = upsert.mock.calls.map(([row]) => row);
        expect(rows.map(row => row.notes)).toEqual(['old', 'independent', 'latest', undefined]);
        expect(rows[2]).not.toHaveProperty('completed');
        expect(rows[3]).not.toHaveProperty('notes');
        expect(rows[3]).toHaveProperty('completed', true);
    });
});
