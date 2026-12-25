import rawSupporters from "@/data/supporters.json";

interface SupportersFile {
  totalCount: number;
  supporters: string[];
}

export interface SupporterCredits {
  names: readonly string[];
  unlistedCount: number;
  totalCount: number;
  hasPublicNames: boolean;
}

export function getSupporterCredits(): SupporterCredits {
  const data = rawSupporters as SupportersFile;
  const names = data.supporters.map((name) => name.trim()).filter(Boolean);
  const totalCount = Math.max(names.length, Math.floor(data.totalCount));
  return {
    names,
    unlistedCount: totalCount - names.length,
    totalCount,
    hasPublicNames: names.length > 0,
  };
}
