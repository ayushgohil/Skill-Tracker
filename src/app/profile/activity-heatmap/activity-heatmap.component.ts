import { activityStreaks } from '../../core/utils/activity';
// src/app/profile/activity-heatmap/activity-heatmap.component.ts
import { Component, OnInit, signal, input, effect, computed } from '@angular/core';
import { ActivityService, ActivityLog } from '../../core/services/activity.service';

interface HeatmapDay {
    date: Date | null;
    count: number;
    level: number; // 0-4 for colors
}

/** Plain-words description of one day, e.g. "Tue, 12 Oct 2026: 3 tasks completed". */
export function describeDay(date: Date, count: number): string {
    const when = date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const what = count === 0 ? 'no tasks completed' : count === 1 ? '1 task completed' : `${count} tasks completed`;
    return `${when}: ${what}`;
}

/** What each colour step means, for the legend under the heatmap. */
export const HEAT_LEGEND: { level: number; label: string }[] = [
    { level: 0, label: 'No tasks' },
    { level: 1, label: '1 to 2 tasks' },
    { level: 2, label: '3 to 5 tasks' },
    { level: 3, label: '6 to 8 tasks' },
    { level: 4, label: '9 or more tasks' }
];

@Component({
    selector: 'app-activity-heatmap',
    standalone: true,
    templateUrl: './activity-heatmap.component.html'
})
export class ActivityHeatmapComponent implements OnInit {
    
    // Input from profile (the year the user created their account)
    joinYear = input<number>(new Date().getFullYear());

    days = signal<HeatmapDay[]>([]);
    loading = signal(true);
    currentStreak = signal(0);
    maxStreak = signal(0);
    totalCompletions = signal(0);

    /** The day the user is pointing at or has tapped (shown in the line above the grid). */
    selectedDay = signal<HeatmapDay | null>(null);
    readonly legend = HEAT_LEGEND;

    selectedDayText = computed(() => {
        const day = this.selectedDay();
        return day?.date ? describeDay(day.date, day.count) : '';
    });

    activeDays = computed(() => this.days().filter(d => d.count > 0).length);

    /** One sentence for screen readers (the grid itself is just coloured squares). */
    summary = computed(() =>
        `Activity for ${this.selectedYear()}: ${this.totalCompletions()} tasks completed on ${this.activeDays()} days. ` +
        `Current streak ${this.currentStreak()} days, best streak ${this.maxStreak()} days.`
    );

    selectDay(day: HeatmapDay) {
        this.selectedDay.set(day.date ? day : null);
    }

    selectedYear = signal<number>(new Date().getFullYear());
    availableYears = signal<number[]>([]);

    constructor(private activityService: ActivityService) {
        effect(() => {
            // This effect runs whenever joinYear changes
            this.updateAvailableYears(this.joinYear());
        });
    }

    /**
     * Returns a date as a YYYY-MM-DD string using LOCAL time (not UTC).
     * Avoids the UTC-offset bug where toISOString() returns the previous day
     * for users in timezones ahead of UTC (e.g. IST = UTC+5:30).
     */
    private getLocalDateStr(date: Date = new Date()): string {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    ngOnInit() {
        // Load the initial selected year (current year) on mount
        this.loadYear(this.selectedYear());
    }

    private updateAvailableYears(startYear: number) {
        const currentYear = new Date().getFullYear();
        const start = startYear || currentYear;
        const years = [];
        for (let y = currentYear; y >= start; y--) {
            years.push(y);
        }
        this.availableYears.set(years);
    }

    async selectYear(year: number) {
        this.selectedYear.set(year);
        this.selectedDay.set(null);
        await this.loadYear(year);
    }

    private async loadYear(year: number) {
        this.loading.set(true);
        try {
            const history = await this.activityService.getRecentActivityLogs();
            if (this.selectedYear() !== year) return;
            const logs = history.filter(log => log.date.startsWith(`${year}-`));
            const today = this.getLocalDateStr();
            this.buildHeatmap(year, logs);
            this.currentStreak.set(activityStreaks(history, today).current);
            this.maxStreak.set(activityStreaks(logs, today).best);
            this.totalCompletions.set(logs.reduce((sum, log) => sum + log.tasks_completed, 0));
        } catch (e) {
            console.error(e);
        } finally {
            if (this.selectedYear() === year) this.loading.set(false);
        }
    }

    private buildHeatmap(year: number, logs: ActivityLog[]) {
        const logMap = new Map<string, number>();
        for (const log of logs) {
            const dateKey = log.date.split('T')[0];
            const existing = logMap.get(dateKey) || 0;
            logMap.set(dateKey, existing + log.tasks_completed);
        }

        const generatedDays: HeatmapDay[] = [];
        
        // Find Jan 1st of the selected year
        const startDate = new Date(year, 0, 1); // Jan 1
        
        // Find what day of the week Jan 1st is (0 = Sunday, 1 = Monday, etc.)
        const startDayOfWeek = startDate.getDay();
        
        // Prepend null days so Jan 1 starts on the correct row in CSS grid
        for (let i = 0; i < startDayOfWeek; i++) {
            generatedDays.push({ date: null, count: 0, level: -1 });
        }

        // Generate all days in the year
        const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
        const daysInYear = isLeapYear ? 366 : 365;

        for (let i = 0; i < daysInYear; i++) {
            const d = new Date(year, 0, 1 + i);
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            const dateStr = `${yyyy}-${mm}-${dd}`;
            
            const count = logMap.get(dateStr) ?? 0;
            
            generatedDays.push({
                date: d,
                count,
                level: this.getLevel(count)
            });
        }

        this.days.set(generatedDays);
    }

    private getLevel(count: number): number {
        if (count === 0) return 0;
        if (count <= 2) return 1;
        if (count <= 5) return 2;
        if (count <= 8) return 3;
        return 4;
    }
}
