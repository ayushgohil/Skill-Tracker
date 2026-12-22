import type { StarredTopic, SubjectWithTopics } from '../models';

/** Preserve the database ordering inside each group. */
export function groupById<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
    const groups = new Map<string, T[]>();
    for (const row of rows) {
        const id = key(row);
        const group = groups.get(id);
        if (group) group.push(row);
        else groups.set(id, [row]);
    }
    return groups;
}

export function focusCandidates(subjects: SubjectWithTopics[], userId: string, goals?: Set<string>): StarredTopic[] {
    const result: StarredTopic[] = [];
    for (const subject of subjects) {
        for (const topic of subject.topics) {
            if (topic.user_id !== userId || topic.completed || (goals && !goals.has(topic.id))) continue;
            result.push({ ...topic, subject_name: subject.name, subject_color: subject.color });
        }
    }
    return result;
}
