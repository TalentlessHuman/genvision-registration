import mongoose, { Schema, models, model } from "mongoose";

const ParticipantRegistrationSchema = new Schema({
  participationType: { type: String, enum: ["individual", "group"], required: true, default: "individual", index: true },
  teamName: { type: String, default: "", trim: true, maxlength: 100 },
  teamNameKey: { type: String, default: "", index: true },
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 180 },
  mobile: { type: String, required: true, trim: true },
  whatsapp: { type: String, required: true, trim: true },
  gender: { type: String, required: true },
  college: { type: String, required: true, trim: true, maxlength: 180 },
  degree: { type: String, required: true },
  otherDegree: { type: String, default: "" },
  branch: { type: String, required: true, trim: true, maxlength: 140 },
  aadhaarLast4: { type: String, default: "" },
  consent: { type: Boolean, required: true, default: false },
  createdAt: { type: Date, default: Date.now, index: true }
}, { timestamps: false });

ParticipantRegistrationSchema.index({ teamNameKey: 1, email: 1 }, { unique: true, partialFilterExpression: { teamNameKey: { $gt: "" } } });
ParticipantRegistrationSchema.index({ participationType: 1, email: 1 }, { unique: true, partialFilterExpression: { participationType: "individual" } });
export default models.ParticipantRegistration || model("ParticipantRegistration", ParticipantRegistrationSchema);
