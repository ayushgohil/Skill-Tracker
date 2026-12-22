type Day = { date: string; tasks_completed: number };

export function countCompletedTasks(
    completedTopics: { topic_id: string }[],
    subtopics: { topic_id: string; completed: boolean }[]
): number {
    const parents = new Set(subtopics.map(s => s.topic_id));
    return completedTopics.filter(t => !parents.has(t.topic_id)).length +
        subtopics.filter(s => s.completed).length;
}

// Convert calendar labels to day numbers without applying the browser's UTC offset or DST.
export function activityStreaks(logs: Day[], today: string) {
    const ordinal = (date: string) => Date.parse(date.slice(0, 10)) / 86400000;
    const end = ordinal(today);
    const active = new Set(logs.filter(log => log.tasks_completed > 0).map(log => ordinal(log.date)));
    let last = -Infinity;
    let run = 0;
    let best = 0;
    for (const day of [...active].sort((a, b) => a - b)) {
        if (!Number.isFinite(day) || day > end) continue;
        run = day === last + 1 ? run + 1 : 1;
        best = Math.max(best, run);
        last = day;
    }
    return { current: last >= end - 1 ? run : 0, best };
}
