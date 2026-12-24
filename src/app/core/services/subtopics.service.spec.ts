import { SubtopicsService } from './subtopics.service';
import { supabase } from '../supabase.client';

describe('SubtopicsService atomic changes', () => {
    afterEach(() => vi.restoreAllMocks());

    it('queues siblings, recovers after failure and refreshes activity only on success', async () => {
        let release!: () => void;
        const blocked = new Promise<void>(resolve => { release = resolve; });
        const rpc = vi.spyOn(supabase, 'rpc')
            .mockImplementationOnce((async () => {
                await blocked;
                return { error: new Error('failed') };
            }) as any)
            .mockResolvedValue({ data: { id: 'b' }, error: null } as any);
        const syncActivity = vi.fn();
        const clear = vi.fn();
        const service = new SubtopicsService(
            { syncActivity } as any,
            { clear, clearSubjects: vi.fn(), incrementDbCall: vi.fn() } as any,
            { currentUser: () => ({ id: 'user' }) } as any
        );
        const tick = service.toggleSubtopic('topic', 'a', true);
        const remove = service.deleteSubtopic('topic', 'b');
        await Promise.resolve();
        expect(rpc).toHaveBeenCalledTimes(1);
        expect(syncActivity).not.toHaveBeenCalled();
        release();
        await expect(tick).rejects.toThrow('failed');
        await remove;
        expect(rpc).toHaveBeenLastCalledWith('revision_progress', {
            p_zone: expect.any(String),
            p_topic_id: 'topic', p_action: 'delete', p_child_id: 'b'
        });
        expect(clear).toHaveBeenCalledWith('subtopics_for_topic_topic');
        expect(syncActivity).toHaveBeenCalledTimes(1);
    });
});
