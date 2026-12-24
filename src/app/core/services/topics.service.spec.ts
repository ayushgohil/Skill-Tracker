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
        // Simulate a rollback: the original upsert still handles checkboxes.
        vi.spyOn(supabase, 'rpc').mockResolvedValue({ error: { code: 'PGRST202' } } as any);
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

describe('TopicsService list insert', () => {
    afterEach(() => vi.restoreAllMocks());

    function setup() {
        const cache = { incrementDbCall: vi.fn(), clearSubjects: vi.fn() };
        const service = new TopicsService({} as any, cache as any, {} as any);
        return { service, cache, rpc: vi.spyOn(supabase, 'rpc') };
    }

    it('sends one ordered request with a single depth and invalidates cached subjects', async () => {
        const { service, cache, rpc } = setup();
        const titles = ['Stacks', 'Arrays', 'Heaps'];
        const data = titles.map((title, order) => ({ title, order }));
        rpc.mockResolvedValue({ data, error: null } as any);
        expect(await service.pasteTopics('s', titles, 'deep')).toEqual(data);
        expect(rpc).toHaveBeenCalledExactlyOnceWith('paste_topics', {
            p_subject_id: 's', p_titles: titles, p_depth: 'deep'
        });
        expect(cache.clearSubjects).toHaveBeenCalledOnce();
    });

    it('skips empty lists and does not invalidate the cache on failure', async () => {
        const { service, cache, rpc } = setup();
        expect(await service.pasteTopics('s', [], 'medium')).toEqual([]);
        expect(rpc).not.toHaveBeenCalled();
        rpc.mockResolvedValue({ data: null, error: new Error('offline') } as any);
        await expect(service.pasteTopics('s', ['One'], 'medium')).rejects.toThrow('offline');
        expect(cache.clearSubjects).not.toHaveBeenCalled();
    });
});

describe('Revision enrollment', () => {
    afterEach(() => vi.restoreAllMocks());

    it('sends a timezone on tick and untick and does not repeat a rejected write', async () => {
        const rpc = vi.spyOn(supabase, 'rpc')
            .mockResolvedValueOnce({ data: null, error: null } as any)
            .mockResolvedValueOnce({ error: new Error('Rejected') } as any);
        const from = vi.spyOn(supabase, 'from');
        const service = new TopicsService(
            { syncActivity: vi.fn() } as any,
            { incrementDbCall: vi.fn(), clearSubjects: vi.fn() } as any,
            { currentUser: () => ({ id: 'user' }) } as any
        );
        await service.upsertProgress('one', { completed: true });
        await expect(service.upsertProgress('one', { completed: false })).rejects.toThrow('Rejected');
        expect(rpc).toHaveBeenCalledWith('revision_progress', {
            p_topic_id: 'one', p_completed: true, p_zone: expect.any(String)
        });
        expect(rpc).toHaveBeenCalledTimes(2);
        expect(from).not.toHaveBeenCalled();
    });
});
