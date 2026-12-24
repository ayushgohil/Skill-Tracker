import { vi } from 'vitest';
import { ContentHit, ContentSearch, highlight } from './content-search';

const hit: ContentHit = {
    topic_id: 'one', source: 'note', excerpt: '📖 <b>tree</b>', match_start: 5, match_length: 4
};

describe('dashboard content search', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('splits plain text at character offsets without interpreting markup', () => {
        expect(highlight(hit)).toEqual({ label: 'Note', before: '📖 <b>', match: 'tree', after: '</b>' });
    });

    it('does not fetch when empty, offline or still typing', async () => {
        const request = vi.fn().mockResolvedValue([]);
        const search = new ContentSearch(request);
        search.schedule('', true);
        search.schedule('tr', true)?.();
        search.schedule('tree', false);
        await vi.advanceTimersByTimeAsync(500);
        expect(request).not.toHaveBeenCalled();
        expect(search.message()).toContain('need a connection');
        search.schedule('tree', true);
        await vi.advanceTimersByTimeAsync(299);
        expect(request).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(request).toHaveBeenCalledOnce();
    });

    it('ignores late responses even when cancellation is ignored by the server', async () => {
        let finish!: (hits: ContentHit[]) => void;
        const search = new ContentSearch(query => query === 'old'
            ? new Promise(resolve => finish = resolve)
            : Promise.resolve([hit, { ...hit, source: 'file' }]));
        const cancel = search.schedule('old', true);
        await vi.advanceTimersByTimeAsync(300);
        cancel?.();
        search.schedule('tree', true);
        await vi.advanceTimersByTimeAsync(300);
        finish([]);
        await Promise.resolve();
        expect(search.results().get('one')?.length).toBe(2);
        search.schedule('', true);
        expect(search.results().size).toBe(0);
    });

    it('keeps title search available on request failure', async () => {
        const search = new ContentSearch(async () => { throw new Error(); });
        search.schedule('tree', true);
        await vi.advanceTimersByTimeAsync(300);
        expect(search.pending()).toBe(false);
        expect(search.message()).toContain('title matches only');
    });
});
