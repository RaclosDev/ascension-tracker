/** The week each athlete's planning was left on, while the app is open: leaving the section keeps it. */
const open = new Map<string, string>();

export const rememberWeek = (linkId: string, week: string) => void open.set(linkId, week);
export const openWeekOf = (linkId: string) => open.get(linkId);
