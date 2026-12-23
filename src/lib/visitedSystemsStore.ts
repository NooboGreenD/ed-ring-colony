import { visitFromJournal } from './visitedSystems.ts';
/** Caller identity is supplied only by authenticated server code, never by an event. */
export async function recordVisitedSystems(
  svc: any,
  userId: string,
  events: readonly unknown[],
) {
  const latest = new Map<
    string,
    NonNullable<ReturnType<typeof visitFromJournal>>
  >();
  for (const event of events) {
    const point = visitFromJournal(event);
    if (
      point &&
      (!latest.has(point.key) ||
        point.lastVisitedAt > latest.get(point.key)!.lastVisitedAt)
    )
      latest.set(point.key, point);
  }
  const rows = [...latest.values()];
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await svc.rpc('pilot_visits_record', {
      p_user: userId,
      p_rows: rows.slice(i, i + 500),
    });
    if (error) throw new Error('Private visit catalogue could not be updated');
  }
  return rows.length;
}
