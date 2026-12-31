import "server-only";
import { makeCalendar } from "@schoolos/core";
import { listHolidayRanges } from "./holidays";
import { getInstitutionPolicy } from "./policy";

/** The school calendar used to price fees: weekly closed days plus dated holidays. Load it once per request and pass it to every `invoiceSummary` call so all screens agree. */
export async function loadFeeCalendar(institutionId: unknown) {
  const [policy, holidays] = await Promise.all([getInstitutionPolicy(institutionId), listHolidayRanges(institutionId)]);
  const weekendDays = (policy?.policy as { calendar?: { weekendDays?: number[] } } | undefined)?.calendar?.weekendDays ?? [];
  return makeCalendar(weekendDays, holidays);
}
