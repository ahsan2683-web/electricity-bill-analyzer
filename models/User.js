import mongoose from "mongoose";

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: false, default: "" },
  googleId: { type: String, default: "", index: true },
  avatar: { type: String, default: "" },
  role: { type: String, enum: ["user", "admin"], default: "user" },
  provider: { type: String, enum: ["google", "credentials", "demo"], default: "credentials" },
  preferredLanguage: { type: String, enum: ["ur", "en"], default: "ur" },
  createdAt: { type: Date, default: Date.now }
});

export default mongoose.models.User || mongoose.model("User", UserSchema);


