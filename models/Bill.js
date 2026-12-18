import mongoose from "mongoose";

const BillSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false, default: null, index: true },
  meterId: { type: mongoose.Schema.Types.ObjectId, ref: "Meter", required: true, index: true },
  imageUrl: { type: String, default: "" },
  unitsConsumed: { type: Number, required: true },
  billingPeriod: { type: String, required: true, trim: true },
  totalAmount: { type: Number, required: true },
  slabAlert: { type: String, default: "" },
  adviceList: [{ type: String }],
  modelVersion: { type: String, default: "manual" },
  aiVerified: { type: Boolean, default: false },
  source: { type: String, enum: ["gemini", "manual"], default: "manual" },
  userFeedback: { type: Boolean, default: null },
  createdAt: { type: Date, default: Date.now }
});

BillSchema.index({ createdAt: -1 });
BillSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.models.Bill || mongoose.model("Bill", BillSchema);

