import mongoose, { Schema, Document } from 'mongoose';

export interface IWebhookDelivery extends Document {
  deliveryId: string;
  event: string;
  action?: string;
  repoId?: number;
  receivedAt: Date;
  status: 'received' | 'processing' | 'processed' | 'failed' | 'ignored';
  error?: string;
}

const WebhookDeliverySchema = new Schema<IWebhookDelivery>(
  {
    deliveryId: { type: String, required: true, unique: true, index: true },
    event: { type: String, required: true },
    action: { type: String },
    repoId: { type: Number, index: true },
    receivedAt: { type: Date, default: Date.now },
    status: { type: String, enum: ['received', 'processing', 'processed', 'failed', 'ignored'], default: 'received' },
    error: { type: String }
  },
  { timestamps: false }
);

// TTL index 30 days = 30 * 24 * 60 * 60 seconds
WebhookDeliverySchema.index({ receivedAt: 1 }, { expireAfterSeconds: 2592000 });

export const WebhookDelivery =
  mongoose.models.WebhookDelivery || mongoose.model<IWebhookDelivery>('WebhookDelivery', WebhookDeliverySchema);
