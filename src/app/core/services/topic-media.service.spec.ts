import { TopicMediaService } from './topic-media.service';
import { supabase } from '../supabase.client';

describe('TopicMediaService consistency', () => {
    const file = { fileId: 'f', fileName: 'notes.pdf', mimeType: 'application/pdf' };
    const row = { id: 'm', drive_file_id: 'f' };
    const uploadFile = vi.fn().mockResolvedValue(file);
    const setFileTrashed = vi.fn();
    const service = new TopicMediaService({ uploadFile, setFileTrashed } as any);
    const upload = () => service.upload({} as File, 't', 'Topic', 's', 'Subject', 'u');
    let query: any;

    beforeEach(() => {
        setFileTrashed.mockReset();
        query = {
            insert: () => query, select: () => query, eq: () => query, delete: vi.fn(() => query),
            single: vi.fn().mockResolvedValue({ status: 403, error: new Error('denied') }),
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null })
        };
        vi.spyOn(supabase, 'from').mockReturnValue(query);
    });
    afterEach(() => vi.restoreAllMocks());

    it('moves an unlinked upload to Trash after a rejected insert', async () => {
        await expect(upload()).rejects.toThrow('UPLOAD_ROLLED_BACK');
        expect(setFileTrashed).toHaveBeenCalledWith('f', true);
        expect(service.uploading()).toBe(false);
    });

    it('keeps an upload when the insert committed despite a lost response', async () => {
        query.single.mockRejectedValueOnce(new Error('offline'));
        query.maybeSingle.mockResolvedValueOnce({ data: row });
        await expect(upload()).resolves.toEqual(row);
        expect(setFileTrashed).not.toHaveBeenCalled();
    });

    it('preserves unverified uploads', async () => {
        query.single.mockRejectedValueOnce(new Error('timeout'));
        await expect(upload()).rejects.toThrow('UPLOAD_UNCONFIRMED');
        expect(setFileTrashed).not.toHaveBeenCalled();
    });

    it('keeps metadata when Drive refuses the move', async () => {
        setFileTrashed.mockRejectedValueOnce(new Error('Drive refused'));
        await expect(service.delete('m', 'f')).rejects.toThrow('Drive refused');
        expect(query.delete).not.toHaveBeenCalled();
    });

    it('restores the Drive file if the link remains', async () => {
        query.maybeSingle.mockResolvedValueOnce({ data: row });
        await expect(service.delete('m', 'f')).rejects.toThrow();
        expect(setFileTrashed.mock.calls).toEqual([['f', true], ['f', false]]);
    });
});
