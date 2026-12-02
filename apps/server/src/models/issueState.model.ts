import mongoose, { Schema, Document } from 'mongoose';

export interface IIssueState extends Document {
  repoId: number;
  issueNumber: number;
  labelsApplied: string[];
  labelsRemovedByHuman: string[];
  askedForInfo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const IssueStateSchema = new Schema<IIssueState>(
  {
    repoId: { type: Number, required: true, index: true },
    issueNumber: { type: Number, required: true, index: true },
    labelsApplied: { type: [String], default: [] },
    labelsRemovedByHuman: { type: [String], default: [] },
    askedForInfo: { type: Boolean, default: false }
  },
  { timestamps: true }
);

IssueStateSchema.index({ repoId: 1, issueNumber: 1 }, { unique: true });

export const IssueState =
  mongoose.models.IssueState || mongoose.model<IIssueState>('IssueState', IssueStateSchema);
