import mongoose, { Schema, Document } from 'mongoose';

export interface IUser extends Document {
  githubId: number;
  login: string;
  avatarUrl?: string;
  roles: string[];
  lastLoginAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    githubId: { type: Number, required: true, unique: true, index: true },
    login: { type: String, required: true },
    avatarUrl: { type: String },
    roles: { type: [String], default: ['user'] },
    lastLoginAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
