import mongoose, { Schema, models, model } from "mongoose";

const MemberSchema = new Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 180 },
  mobile: { type: String, required: true, trim: true },
  whatsapp: { type: String, required: true, trim: true },
  gender: { type: String, required: true },
  college: { type: String, required: true, trim: true, maxlength: 180 },
  degree: { type: String, required: true },
  otherDegree: { type: String, default: "" },
  branch: { type: String, required: true, trim: true, maxlength: 140 }
}, { _id: false });

const TeamRegistrationSchema = new Schema({
  teamName: { type: String, required: true, trim: true, maxlength: 100 },
  leaderEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
  members: { type: [MemberSchema], required: true, validate: [(v: unknown[]) => v.length > 0, "At least one member is required"] },
  consent: { type: Boolean, required: true, default: false },
  createdAt: { type: Date, default: Date.now, index: true },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: false });

TeamRegistrationSchema.index({ teamName: 1, leaderEmail: 1 });
export default models.TeamRegistration || model("TeamRegistration", TeamRegistrationSchema);
