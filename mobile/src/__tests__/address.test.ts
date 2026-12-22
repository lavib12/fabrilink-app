import { addressLine } from "@/lib/address";
import { DIVISIONS } from "@/lib/bdDistricts";
import { addressSchema } from "@/lib/schemas";

const good = {
  contact_name: "Rahim", contact_phone: "01712-345678", division: "Dhaka", district: "Dhaka",
  upazila_thana: "Dhanmondi", street_address: "House 12, Road 5",
};

describe("delivery address", () => {
  it("lists all 64 districts once", () => {
    const names = DIVISIONS.flatMap((d) => d.districts.map(([n]) => n));
    expect(DIVISIONS).toHaveLength(8);
    expect(names).toHaveLength(64);
    expect(new Set(names).size).toBe(64);
  });

  it("writes the address on one line without repeating Dhaka", () => {
    expect(addressLine({ ...good, landmark: "" })).toBe("House 12, Road 5, Dhanmondi, Dhaka");
  });

  it("needs a real mobile number and a district", () => {
    expect(addressSchema.parse(good).contact_phone).toBe("01712345678");
    expect(addressSchema.safeParse({ ...good, contact_phone: "123" }).success).toBe(false);
    expect(addressSchema.safeParse({ ...good, district: "" }).success).toBe(false);
  });
});
