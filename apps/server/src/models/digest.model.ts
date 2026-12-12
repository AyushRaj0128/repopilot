import mongoose, { Schema, Document } from 'mongoose';
import { DigestStats } from '@repopilot/shared';

export interface IDigest extends Document {
  repoId: number;
  periodStart: Date;
  periodEnd: Date;
  frequency: 'daily' | 'weekly';
  content: DigestStats;
  sentTo: string[];
  status: 'pending' | 'sent' | 'skipped' | 'failed';
  idempotencyKey: string;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

const DigestSchema = new Schema<IDigest>(
  {
    repoId: { type: Number, required: true, index: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    frequency: { type: String, enum: ['daily', 'weekly'], required: true },
    content: { type: Schema.Types.Mixed, required: true },
    sentTo: { type: [String], default: [] },
    status: { type: String, enum: ['pending', 'sent', 'skipped', 'failed'], default: 'pending', index: true },
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    error: { type: String }
  },
  { timestamps: true }
);

DigestSchema.index({ repoId: 1, createdAt: -1 });

export const Digest =
  mongoose.models.Digest || mongoose.model<IDigest>('Digest', DigestSchema);
