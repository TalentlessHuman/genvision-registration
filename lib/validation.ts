import { z } from "zod";

const phone = z.string().trim().regex(/^\+?[0-9\s()-]{7,20}$/, "That phone number doesn't look right. Please double-check it.");
export const registrationSchema = z.object({
  participationType: z.enum(["individual", "group"]),
  teamName: z.string().trim().max(100, "Team names can be up to 100 characters.").optional().default(""),
  fullName: z.string().trim().min(2, "Please enter your full name.").max(120, "That name is a bit too long."),
  email: z.string().trim().email("That email address doesn't look right. Please double-check it.").max(180, "That email address is too long.").regex(/^[^@]+@gmail[.]com$/i, "Enter an email address ending in @gmail.com."),
  aadhaarLast4: z.string().regex(/^[0-9]{4}$/, "Enter the last four digits of your Aadhaar card."),
  mobile: phone,
  whatsapp: phone,
  gender: z.enum(["Male", "Female", "Non-binary", "Other", "Prefer not to say"]),
  college: z.string().trim().min(2, "Please tell us your college or school.").max(180, "That college name is too long."),
  degree: z.string().min(1),
  otherDegree: z.string().optional().default(""),
  branch: z.string().trim().min(1, "Please tell us your branch or specialization.").max(140, "That is too long. A shorter version will do."),
  consent: z.literal(true)
}).superRefine((data, ctx) => {
  if (data.participationType === "group" && !data.teamName) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["teamName"], message: "Enter a team name or register individually." });
  }
  if (data.participationType === "individual" && data.teamName) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["teamName"], message: "Team names are only for team registrations." });
  }
});
