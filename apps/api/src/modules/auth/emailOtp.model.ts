import { Schema, model, type Document, type Model } from "mongoose";

export const OTP_PURPOSES = {
  CUSTOMER_REGISTER: "CUSTOMER_REGISTER",
} as const;

export type OtpPurpose = (typeof OTP_PURPOSES)[keyof typeof OTP_PURPOSES];

export interface IEmailOtp extends Document {
  email: string;
  otpHash: string;
  purpose: OtpPurpose;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const emailOtpSchema = new Schema<IEmailOtp>(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 160,
      index: true,
    },
    otpHash: {
      type: String,
      required: true,
      select: false,
    },
    purpose: {
      type: String,
      enum: Object.values(OTP_PURPOSES),
      required: true,
    },
    attempts: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
      expires: 0,
    },
    consumedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.otpHash;
        return ret;
      },
    },
  }
);

emailOtpSchema.index({ email: 1, purpose: 1, consumedAt: 1, createdAt: -1 });

export const EmailOtp: Model<IEmailOtp> = model<IEmailOtp>(
  "EmailOtp",
  emailOtpSchema,
  "email_otps"
);
