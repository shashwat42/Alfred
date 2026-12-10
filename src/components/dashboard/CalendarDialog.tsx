import { StructuredDialog } from "../dialogs/StructuredDialog.tsx";
import { CalendarWithPresets } from "../ui/CalendarWithPresets.tsx";

export function CalendarDialog({
    scheduleSelectedDate,
    setScheduleSelectedDate,
    setIsCalendarOpen,
}: {
    scheduleSelectedDate: Date;
    setScheduleSelectedDate: (date: Date) => void;
    setIsCalendarOpen: (open: boolean) => void;
}) {
    return <StructuredDialog title="Select date" onClose={() => setIsCalendarOpen(false)} className="calendar-dialog">
                <CalendarWithPresets
                    selectedDate={scheduleSelectedDate}
                    onDateChange={(date) => {
                        setScheduleSelectedDate(date);
                        setIsCalendarOpen(false);
                    }}
                />
    </StructuredDialog>;
}
