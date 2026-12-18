import mongoose from "mongoose";

const MeterSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false, default: null, index: true },
  label: { type: String, required: true, trim: true },
  meterNumber: { type: String, required: true, trim: true },
  city: { type: String, default: "Lahore", trim: true },
  monthlyTargetUnits: { type: Number, default: 200 },
  createdAt: { type: Date, default: Date.now }
});

export default mongoose.models.Meter || mongoose.model("Meter", MeterSchema);

