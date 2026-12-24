import { Revision, SubjectWithTopics } from '../core/models';

export function localDay(zone: string, now: Date): string {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(now);
}

export function dueRevisions(rows: Revision[], subjects: SubjectWithTopics[], now: Date) {
    const days = new Map<string, string>();
    const topics = new Map(subjects.flatMap(subject =>
        subject.topics.map(topic => [topic.id, { subject, topic }] as const)
    ));
    return rows.flatMap(row => {
        const entry = topics.get(row.topic_id);
        if (!entry || !row.due_on || row.reviewed.length >= 3) return [];
        let today = days.get(row.zone);
        if (!today) {
            // A timezone from a newer device may be unknown to this browser.
            try {
                today = localDay(row.zone, now);
            } catch {
                today = localDay('UTC', now);
            }
            days.set(row.zone, today);
        }
        if (row.due_on > today) return [];
        return [{ ...entry, row, due: row.due_on, overdue: row.due_on < today }];
    }).sort((a, b) => a.due.localeCompare(b.due) || a.topic.title.localeCompare(b.topic.title));
}
