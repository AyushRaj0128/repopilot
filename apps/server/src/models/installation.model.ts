import mongoose, { Schema, Document } from 'mongoose';

export interface IInstallation extends Document {
  installationId: number;
  accountLogin: string;
  accountType: 'User' | 'Organization';
  status: 'active' | 'suspended' | 'deleted';
  createdAt: Date;
  updatedAt: Date;
}

const InstallationSchema = new Schema<IInstallation>(
  {
    installationId: { type: Number, required: true, unique: true, index: true },
    accountLogin: { type: String, required: true },
    accountType: { type: String, enum: ['User', 'Organization'], required: true },
    status: { type: String, enum: ['active', 'suspended', 'deleted'], default: 'active', index: true }
  },
  { timestamps: true }
);

export const Installation = mongoose.models.Installation || mongoose.model<IInstallation>('Installation', InstallationSchema);
