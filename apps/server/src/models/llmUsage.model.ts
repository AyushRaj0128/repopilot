import mongoose, { Schema, Document } from 'mongoose';

export interface ILlmUsage extends Document {
  repoId: number;
  date: string; // YYYY-MM-DD
  tokensIn: number;
  tokensOut: number;
  calls: number;
  createdAt: Date;
  updatedAt: Date;
}

const LlmUsageSchema = new Schema<ILlmUsage>(
  {
    repoId: { type: Number, required: true, index: true },
    date: { type: String, required: true, index: true },
    tokensIn: { type: Number, default: 0 },
    tokensOut: { type: Number, default: 0 },
    calls: { type: Number, default: 0 }
  },
  { timestamps: true }
);

LlmUsageSchema.index({ repoId: 1, date: 1 }, { unique: true });

export const LlmUsage =
  mongoose.models.LlmUsage || mongoose.model<ILlmUsage>('LlmUsage', LlmUsageSchema);
