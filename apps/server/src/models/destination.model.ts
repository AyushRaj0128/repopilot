import mongoose, { Schema, Document } from 'mongoose';

export interface IDestination extends Document {
  repoId: number;
  type: 'slack' | 'discord';
  encryptedUrl: string;
  label?: string;
  createdAt: Date;
  updatedAt: Date;
}

const DestinationSchema = new Schema<IDestination>(
  {
    repoId: { type: Number, required: true, index: true },
    type: { type: String, enum: ['slack', 'discord'], required: true },
    encryptedUrl: { type: String, required: true },
    label: { type: String }
  },
  { timestamps: true }
);

DestinationSchema.index({ repoId: 1, type: 1 });

export const Destination =
  mongoose.models.Destination || mongoose.model<IDestination>('Destination', DestinationSchema);
