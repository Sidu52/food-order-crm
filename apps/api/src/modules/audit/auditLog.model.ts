import { Schema, model, type Document, type Model, type Types } from "mongoose";

export interface IAuditLog extends Document {
  actorUserId: Types.ObjectId;
  action: string;
  entityType: string;
  entityId: string;
  safeMetadata?: Record<string, unknown>;
  timestamp: Date;
}

/**
 * Append-only audit trail for sensitive mutations (role changes, price edits,
 * order status transitions, payment verification). Never store passwords, tokens,
 * UPI PINs, OTPs, or full sensitive payloads in safeMetadata.
 */
const auditLogSchema = new Schema<IAuditLog>(
  {
    actorUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      index: true,
    },
    entityType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
      index: true,
    },
    entityId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      index: true,
    },
    safeMetadata: {
      type: Schema.Types.Mixed,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

auditLogSchema.index({ entityType: 1, entityId: 1, timestamp: -1 });

export const AuditLog: Model<IAuditLog> = model<IAuditLog>(
  "AuditLog",
  auditLogSchema,
  "auditLogs"
);
