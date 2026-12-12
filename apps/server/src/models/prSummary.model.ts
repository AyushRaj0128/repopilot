import mongoose, { Schema, Document } from 'mongoose';

export interface IPrSummary extends Document {
  repoId: number;
  prNumber: number;
  headSha: string;
  commentId?: number;
  content: string;
  tokensUsed: number;
  createdAt: Date;
  updatedAt: Date;
}

const PrSummarySchema = new Schema<IPrSummary>(
  {
    repoId: { type: Number, required: true, index: true },
    prNumber: { type: Number, required: true, index: true },
    headSha: { type: String, required: true, index: true },
    commentId: { type: Number },
    content: { type: String, required: true },
    tokensUsed: { type: Number, default: 0 }
  },
  { timestamps: true }
);

PrSummarySchema.index({ repoId: 1, prNumber: 1 });
PrSummarySchema.index({ repoId: 1, prNumber: 1, headSha: 1 }, { unique: true });

export const PrSummary =
  mongoose.models.PrSummary || mongoose.model<IPrSummary>('PrSummary', PrSummarySchema);
