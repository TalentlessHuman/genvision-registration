import { describe, expect, it } from "vitest";
import { registrationSchema } from "../lib/validation";

const registration = {
  participationType: "individual",
  teamName: "",
  fullName: "Test Person",
  email: "test+event@gmail.com",
  aadhaarLast4: "0123",
  mobile: "1234567890",
  whatsapp: "1234567890",
  gender: "Other",
  college: "Example College",
  degree: "PhD",
  branch: "Biology",
  consent: true
};

describe("participant registration validation", () => {
  it("accepts any valid email address and rejects malformed ones", () => {
    expect(registrationSchema.safeParse(registration).success).toBe(true);
    for (const email of ["name@iitb.ac.in", "first.last@outlook.com", "someone@yahoo.co.in"]) {
      expect(registrationSchema.safeParse({ ...registration, email }).success).toBe(true);
    }
    for (const email of ["bikgmailcom", "name@", "@gmail.com", "name @gmail.com"]) {
      expect(registrationSchema.safeParse({ ...registration, email }).success).toBe(false);
    }
  });

  it("preserves leading zeroes and accepts exactly four Aadhaar digits", () => {
    expect(registrationSchema.parse(registration).aadhaarLast4).toBe("0123");
    for (const aadhaarLast4 of ["123", "12ab", "123456789012"]) {
      expect(registrationSchema.safeParse({ ...registration, aadhaarLast4 }).success).toBe(false);
    }
  });

  it("requires a meaningful team name for group registration", () => {
    const group = { ...registration, participationType: "group" };
    expect(registrationSchema.safeParse({ ...group, teamName: "   " }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...group, teamName: "Example team" }).success).toBe(true);
  });
});
