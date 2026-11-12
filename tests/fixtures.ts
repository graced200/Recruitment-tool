import { DEFAULT_CRITERIA } from "@/lib/criteria";
export { seedDemoPipeline } from "@/lib/seedData";

export const DEFAULT_ROUND1_ITEMS = (value: number) => DEFAULT_CRITERIA.round1.map((c) => ({ criterionId: c.id, value }));
