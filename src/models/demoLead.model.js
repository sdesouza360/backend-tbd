import mongoose from "mongoose";

const demoLeadSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      trim: true,
      default: "",
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    company: {
      type: String,
      trim: true,
      default: "",
    },
    industry: {
      type: String,
      trim: true,
      default: "",
    },
    companySize: {
      type: String,
      trim: true,
      default: "",
    },
    initiative: {
      type: String,
      trim: true,
      default: "",
    },
    source: {
      type: String,
      trim: true,
      default: "explore-demo",
    },
  },
  {
    timestamps: true,
  }
);

demoLeadSchema.index({ createdAt: -1 });

const DemoLead = mongoose.model("DemoLead", demoLeadSchema);

export default DemoLead;
