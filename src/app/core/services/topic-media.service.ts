import { fetchAllRows } from '../supabase-paging';
import { Injectable, signal } from '@angular/core';
import { supabase } from '../supabase.client';
import { GoogleDriveService } from './google-drive.service';

export interface TopicMedia {
    id: string;
    drive_file_id: string;
    file_name: string;
    mime_type: string;
    created_at: string;
}

@Injectable({ providedIn: 'root' })
export class TopicMediaService {
    private activeUploads = 0;
    uploading = signal(false);

    constructor(private drive: GoogleDriveService) { }

    async getMedia(topicId: string): Promise<TopicMedia[]> {
        const data = await fetchAllRows<TopicMedia>((from, to) => supabase
            .from('topic_media')
            .select('id, drive_file_id, file_name, mime_type, created_at', { count: 'exact' })
            .eq('topic_id', topicId)
            .order('created_at', { ascending: false })
            .order('id').range(from, to));
        return data ?? [];
    }

    async upload(
        file: File,
        topicId: string,
        topicTitle: string,
        subjectId: string,
        subjectName: string,
        userId: string,
        onProgress?: (percent: number) => void
    ): Promise<TopicMedia> {
        this.activeUploads++;
        this.uploading.set(true);
        try {
            const driveResult = await this.drive.uploadFile(
                file, subjectName, topicTitle, onProgress
            );

            const row = {
                user_id: userId, topic_id: topicId, subject_id: subjectId,
                drive_file_id: driveResult.fileId, file_name: driveResult.fileName,
                mime_type: driveResult.mimeType
            };
            const fields = 'id, drive_file_id, file_name, mime_type, created_at';
            let rejected = false;
            try {
                const { data, error, status } = await supabase.from('topic_media')
                    .insert(row).select(fields).single();
                if (!error && data) return data;
                rejected = status >= 400 && status < 500 && status !== 408;
            } catch {
                // A lost response can follow a successful commit. Check before cleaning up.
            }
            const uncertain = new Error('UPLOAD_UNCONFIRMED');
            let check;
            try {
                check = await supabase.from('topic_media').select(fields)
                    .eq('drive_file_id', driveResult.fileId).eq('topic_id', topicId)
                    .eq('user_id', userId).maybeSingle();
            } catch {
                throw uncertain;
            }
            if (check.error) throw uncertain;
            if (check.data) return check.data;
            if (!rejected) throw uncertain;
            try {
                await this.drive.setFileTrashed(driveResult.fileId, true);
            } catch {
                throw new Error('UPLOAD_CLEANUP_FAILED');
            }
            throw new Error('UPLOAD_ROLLED_BACK');
        } finally {
            this.uploading.set(--this.activeUploads > 0);
        }
    }

    async delete(mediaId: string, driveFileId: string): Promise<void> {
        // Keep the attachment linked if Drive refuses the move, including inaccessible files.
        await this.drive.setFileTrashed(driveFileId, true);
        try {
            const result = await supabase.from('topic_media').delete()
                .eq('id', mediaId).eq('drive_file_id', driveFileId).select('id').single();
            if (!result.error && result.data) return;
        } catch {
            // Check whether the delete reached the database before restoring the file.
        }
        const check = await supabase.from('topic_media').select('id')
            .eq('id', mediaId).eq('drive_file_id', driveFileId).maybeSingle();
        if (check.error) throw check.error;
        if (!check.data) return;
        await this.drive.setFileTrashed(driveFileId, false);
        throw new Error('Attachment deletion failed');
    }
}
