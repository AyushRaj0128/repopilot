import mongoose, { Schema, Document } from 'mongoose';

export interface IActivityLog extends Document {
  repoId: number;
  type: 'label_applied' | 'label_removed' | 'pr_summary' | 'pr_check' | 'digest_sent' | 'notification_sent' | 'slash_command' | 'config_updated';
  targetType: 'issue' | 'pull_request' | 'repository' | 'digest';
  targetNumber?: number;
  detail: Record<string, unknown>;
  createdAt: Date;
}

const ActivityLogSchema = new Schema<IActivityLog>(
  {
    repoId: { type: Number, required: true, index: true },
    type: {
      type: String,
      enum: [
        'label_applied',
        'label_removed',
        'pr_summary',
        'pr_check',
        'digest_sent',
        'notification_sent',
        'slash_command',
        'config_updated'
      ],
      required: true,
      index: true
    },
    targetType: {
      type: String,
      enum: ['issue', 'pull_request', 'repository', 'digest'],
      required: true
    },
    targetNumber: { type: Number },
    detail: { type: Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now, index: true }
  },
  { timestamps: false }
);

ActivityLogSchema.index({ repoId: 1, createdAt: -1 });

export const ActivityLog =
  mongoose.models.ActivityLog || mongoose.model<IActivityLog>('ActivityLog', ActivityLogSchema);
