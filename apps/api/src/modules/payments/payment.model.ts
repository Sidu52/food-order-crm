import { Schema, model, type Document, type Model, type Types } from "mongoose";
import {
  ALL_PAYMENT_METHODS,
  ALL_PAYMENT_STATUSES,
  ALLOWED_PROOF_MIME_TYPES,
  MAX_PAYMENT_PROOF_BYTES,
  PAYMENT_STATUS,
  type PaymentMethod,
  type PaymentStatus,
  type ProofMimeType,
} from "../../constants/payment";
import { ALL_ROLES, type UserRole } from "../../constants/roles";
import type { ProofStorageProvider } from "../../utils/paymentProofStorage";

export interface IPaymentProofImage {
  storageProvider: ProofStorageProvider;
  storageKey?: string;
  cloudinaryPublicId?: string;
  cloudinaryVersion?: number;
  mimeType: ProofMimeType;
  sizeBytes: number;
  originalName: string;
  sha256: string;
  uploadedAt: Date;
}

export interface IPayment extends Document {
  orderId: Types.ObjectId;
  method: PaymentMethod;
  amountPaise: number;
  reference?: string;
  status: PaymentStatus;
  submittedByUserId?: Types.ObjectId;
  submittedByRole?: UserRole;
  submittedAt?: Date;
  verifiedBy?: Types.ObjectId;
  verifiedAt?: Date;
  rejectionReason?: string;
  notes?: string;
  proofImage?: IPaymentProofImage;
  createdAt: Date;
  updatedAt: Date;
}

const proofImageSchema = new Schema<IPaymentProofImage>(
  {
    storageProvider: {
      type: String,
      enum: ["cloudinary", "local"],
      required: true,
      default: "local",
    },
    storageKey: {
      type: String,
      trim: true,
      maxlength: 512,
    },
    cloudinaryPublicId: {
      type: String,
      trim: true,
      maxlength: 512,
    },
    cloudinaryVersion: {
      type: Number,
      min: 1,
      validate: {
        validator: (value: number | undefined) =>
          value === undefined || Number.isInteger(value),
        message: "cloudinaryVersion must be an integer",
      },
    },
    mimeType: {
      type: String,
      enum: ALLOWED_PROOF_MIME_TYPES,
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_PAYMENT_PROOF_BYTES,
      validate: {
        validator: Number.isInteger,
        message: "sizeBytes must be an integer",
      },
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    sha256: {
      type: String,
      required: true,
      trim: true,
      length: 64,
    },
    uploadedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { _id: false }
);

const paymentSchema = new Schema<IPayment>(
  {
    orderId: {
      type: Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      index: true,
    },
    method: {
      type: String,
      enum: ALL_PAYMENT_METHODS,
      required: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "amountPaise must be an integer",
      },
    },
    reference: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    status: {
      type: String,
      enum: ALL_PAYMENT_STATUSES,
      required: true,
      default: PAYMENT_STATUS.UNPAID,
      index: true,
    },
    submittedByUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    submittedByRole: {
      type: String,
      enum: ALL_ROLES,
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    verifiedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    verifiedAt: {
      type: Date,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    proofImage: {
      type: proofImageSchema,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

paymentSchema.index({ orderId: 1, status: 1 });
paymentSchema.index(
  { orderId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: PAYMENT_STATUS.SUBMITTED },
  }
);
paymentSchema.index(
  { orderId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: PAYMENT_STATUS.VERIFIED },
  }
);

export const Payment: Model<IPayment> = model<IPayment>(
  "Payment",
  paymentSchema,
  "payments"
);
