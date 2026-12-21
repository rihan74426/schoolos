import "server-only";
import { Assessment, Student } from "@schoolos/db";

export type Candidate = { _id: unknown; studentNumber: string; firstName: string; lastName?: string; sectionId: unknown; gender?: string };

/** Sections that have a paper in this exam. */
export async function examSectionIds(institutionId: unknown, examId: unknown): Promise<string[]> {
  return ((await Assessment.distinct("sectionId", { institutionId, examId })) as unknown[]).map(String);
}

/**
 * The one list of candidates for an exam: ACTIVE students whose current section has a paper in the exam.
 * Seating, admit cards and accommodations all use this, so they cannot disagree. `onlySections` narrows it
 * (for example one section's cards); it can never widen it past the exam's own sections.
 */
export async function examCandidates(institutionId: unknown, examId: unknown, opts: { onlySections?: string[]; limit?: number } = {}): Promise<{ sectionIds: string[]; students: Candidate[] }> {
  const all = await examSectionIds(institutionId, examId);
  const sectionIds = opts.onlySections ? all.filter((s) => opts.onlySections?.includes(s)) : all;
  if (!sectionIds.length) return { sectionIds, students: [] };
  const query = Student.find({ institutionId, status: "ACTIVE", sectionId: { $in: sectionIds } }, "studentNumber firstName lastName sectionId gender");
  const students = (await (opts.limit ? query.limit(opts.limit) : query).lean()) as unknown as Candidate[];
  return { sectionIds, students };
}
