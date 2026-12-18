import mongoose from "mongoose";

const AuditEventSchema = new mongoose.Schema({
  type: { type: String, enum: ["ai_rejection"], default: "ai_rejection", index: true },
  userId: { type: String, default: null },
  meterId: { type: String, default: null },
  reason: { type: String, default: "" },
  modelVersion: { type: String, default: "" },
  httpStatus: { type: Number, default: null },
  createdAt: { type: Date, default: Date.now }
});

AuditEventSchema.index({ type: 1, createdAt: -1 });

export default mongoose.models.AuditEvent || mongoose.model("AuditEvent", AuditEventSchema);
