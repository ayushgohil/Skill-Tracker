export const sampleTopics = ['Arrays', 'Linked lists', 'Stacks', 'Queues'];
export const initialTopics = [true, false, false, false];

// Sample activity. The final square is driven by the checklist.
export const history = [
    '001020000200120001103200',
    '102002001000300011020021',
    '010320110010102100000100',
    '203001002200010230210000',
    '020001020103000102001301',
    '000203001102302000110010',
    '001010010000010001002001'
];

// Same count ranges as ActivityHeatmapComponent.getLevel.
export function heatLevel(count: number): number {
    if (count === 0) return 0;
    if (count <= 2) return 1;
    if (count <= 5) return 2;
    if (count <= 8) return 3;
    return 4;
}
