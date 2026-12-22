import { ActivityService } from './activity.service';
import { supabase } from '../supabase.client';

describe('ActivityService snapshots', () => {
    afterEach(() => vi.restoreAllMocks());

    it('preserves the previous log on read failures and recovers on the next sync', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const upsert = vi.fn().mockResolvedValue({ error: null });
        let failure = '';
        vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
            const data = table === 'subtopics'
                ? [{ topic_id: 'a', completed: true }, { topic_id: 'a', completed: true }]
                : [{ topic_id: 'a' }];
            const query: any = {
                select: () => query, eq: () => query, order: () => query, limit: () => query,
                lt: () => query, not: () => query, upsert,
                maybeSingle: async () => ({ data: { lifetime_total: 1 }, error: failure === table }),
                range: async () => ({ data, count: data.length, error: failure === table })
            };
            return query;
        }) as any);
        const service = new ActivityService(
            { currentUser: () => ({ id: 'u' }) } as any,
            { clear: vi.fn() } as any
        );
        for (failure of ['user_progress', 'subtopics', 'activity_logs']) await service.syncActivity();
        expect(upsert).not.toHaveBeenCalled();
        failure = '';
        await service.syncActivity();
        expect(upsert.mock.calls[0][0]).toMatchObject({ lifetime_total: 2, tasks_completed: 1 });
    });
});
