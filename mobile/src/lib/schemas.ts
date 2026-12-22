import { z } from "zod";

export const BD_PHONE_REGEX = /^(?:\+?88)?01[3-9]\d{8}$/;
export const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export const loginSchema = z.object({
  email: z.string().trim().min(1, "validation.required").email("validation.email"),
  password: z.string().min(1, "validation.required"),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  role: z.enum(["BUYER", "FACTORY"]),
  company_name: z.string().trim().min(1, "validation.required").min(2, "validation.min2"),
  first_name: z.string().trim().optional(),
  last_name: z.string().trim().optional(),
  email: z.string().trim().email("validation.email"),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(BD_PHONE_REGEX, "validation.phone")),
  password: z.string().min(8, "validation.passwordMin"),
});
export type RegisterValues = z.input<typeof registerSchema>;

export const kycSchema = z.object({
  trade_license_number: z.string().trim().min(1, "validation.required").min(3, "validation.min3"),
  tin_number: z.string().trim().min(1, "validation.required").min(3, "validation.min3"),
  bin_number: z.string().trim().optional(),
});
export type KycValues = z.infer<typeof kycSchema>;

const optionalPositive = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || (Number.isFinite(Number(v)) && Number(v) > 0), "validation.positive");

export const sourcingRequestSchema = z.object({
  fabric_name: z.string().trim().min(3, "validation.fabricName"),
  target_gsm: optionalPositive,
  required_yards: optionalPositive,
  color_preference: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});
export type SourcingRequestValues = z.infer<typeof sourcingRequestSchema>;

/** Accepts the string a TextInput holds and requires a number > 0. */
const positiveNumber = z
  .string()
  .trim()
  .min(1, "validation.required")
  .refine((v) => Number.isFinite(Number(v)) && Number(v) > 0, "validation.positive");

export const rollSchema = z
  .object({
    mode: z.enum(["PUBLIC", "CUSTOM"]),
    target_buyer_id: z.string().optional(),
    buyer_spec_notes: z.string().optional(),
    title: z.string().trim().min(1, "validation.required").min(3, "validation.min3"),
    fabric_type: z.string().min(1, "validation.required"),
    composition: z.string().trim().min(1, "validation.required").min(2, "validation.min2"),
    gsm: positiveNumber,
    width_inches: positiveNumber,
    color_name: z.string().trim().min(1, "validation.required"),
    color_hex: z.string().trim().regex(HEX_COLOR_REGEX, "validation.hex"),
    pattern: z.string().optional(),
    finish: z.string().optional(),
    quality_grade: z.enum(["GRADE_A", "GRADE_B", "SURPLUS_FRESH", "REMNANT"]),
    total_yards: positiveNumber,
    min_cut_length_yards: positiveNumber,
    price_per_yard: positiveNumber,
    lot_batch_number: z.string().optional(),
    defect_notes: z.string().optional(),
    image_url: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || /^https?:\/\/\S+$/i.test(v), "validation.url"),
  })
  .superRefine((v, ctx) => {
    if (v.mode === "CUSTOM" && !v.target_buyer_id) {
      ctx.addIssue({ code: "custom", path: ["target_buyer_id"], message: "validation.buyer" });
    }
    if (Number(v.min_cut_length_yards) > Number(v.total_yards)) {
      ctx.addIssue({ code: "custom", path: ["min_cut_length_yards"], message: "validation.minCutTotal" });
    }
  });
export type RollFormValues = z.infer<typeof rollSchema>;

export const addressSchema = z.object({
  contact_name: z.string().trim().min(2, "validation.min2"),
  contact_phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(BD_PHONE_REGEX, "validation.phone")),
  division: z.string().trim().min(2, "validation.min2"),
  district: z.string().trim().min(2, "validation.min2"),
  upazila_thana: z.string().trim().min(2, "validation.min2"),
  street_address: z.string().trim().min(3, "validation.min3"),
});
export type AddressValues = z.infer<typeof addressSchema>;
