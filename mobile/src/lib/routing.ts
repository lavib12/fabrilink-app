import type { User } from "@/api/types";

/** FACTORY/BUYER accounts must pass KYC before trading. */
export function needsKyc(user: User | null): boolean {
  if (!user) return false;
  if (user.role !== "FACTORY" && user.role !== "BUYER") return false;
  return user.company?.verification_status !== "APPROVED";
}

/** Where a user lands after sign-in / app start. */
export function homeRouteFor(user: User | null): string {
  if (!user) return "/buyer";
  switch (user.role) {
    case "FACTORY":
      return needsKyc(user) ? "/pending-approval" : "/factory";
    case "HUB_STAFF":
      return "/hub";
    case "ADMIN":
      return "/admin";
    case "BUYER":
    default:
      // Unverified buyers can still browse; checkout routes them to KYC.
      return "/buyer";
  }
}
