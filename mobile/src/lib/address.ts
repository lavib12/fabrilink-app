import type { CompanyAddress } from "@/api/types";

type Place = Pick<CompanyAddress, "street_address" | "landmark" | "upazila_thana" | "district" | "division">;

/** "House 12, Road 5, Dhanmondi, Dhaka". Mirrors CompanyAddress.one_line on the server. */
export function addressLine(a: Place): string {
  return [a.street_address, a.landmark, a.upazila_thana, a.district, a.division]
    .map((p) => (p ?? "").trim())
    .filter((p, i, all) => p && p !== all[i - 1])
    .join(", ");
}

/** For places that take one block of text, such as a sample request. */
export const addressWithContact = (a: CompanyAddress) =>
  [a.contact_name, a.contact_phone, addressLine(a)].filter(Boolean).join(", ");
