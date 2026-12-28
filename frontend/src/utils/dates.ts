import { locale } from "@/src/i18n";

/** Date locale au format AAAA-MM-JJ, sans décalage de fuseau horaire. */
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
export const dayLabel = (d: Date) => d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "short" });

/** Jours restants avant la fin d'un délai de `days` jours commencé à `since` (au moins 1). */
export function daysLeft(since: string | null | undefined, days: number) {
  const elapsed = since ? (Date.now() - new Date(since).getTime()) / 86_400_000 : 0;
  return Math.max(1, Math.min(days, Math.ceil(days - elapsed)));
}
