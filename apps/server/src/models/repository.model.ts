import mongoose, { Schema, Document } from 'mongoose';
import { RepoPilotConfig, DEFAULT_CONFIG } from '@repopilot/shared';

export interface IRepository extends Document {
  repoId: number;
  installationId: number;
  fullName: string;
  settings: RepoPilotConfig;
  configSource: 'default' | 'repo_yaml' | 'dashboard';
  paused: boolean;
  configError?: string;
  createdAt: Date;
  updatedAt: Date;
}

const RepositorySchema = new Schema<IRepository>(
  {
    repoId: { type: Number, required: true, unique: true, index: true },
    installationId: { type: Number, required: true, index: true },
    fullName: { type: String, required: true, index: true },
    settings: { type: Schema.Types.Mixed, default: () => JSON.parse(JSON.stringify(DEFAULT_CONFIG)) },
    configSource: { type: String, enum: ['default', 'repo_yaml', 'dashboard'], default: 'default' },
    paused: { type: Boolean, default: false, index: true },
    configError: { type: String, default: null }
  },
  { timestamps: true }
);

RepositorySchema.index({ installationId: 1, fullName: 1 });

export const Repository = mongoose.models.Repository || mongoose.model<IRepository>('Repository', RepositorySchema);
