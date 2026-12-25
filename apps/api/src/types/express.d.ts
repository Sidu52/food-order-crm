import type { ProofMimeType } from "../constants/payment";
import type { UserRole } from "../constants/roles";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export interface ValidatedPaymentProof {
  buffer: Buffer;
  mimeType: ProofMimeType;
  extension: "png" | "jpg" | "webp";
  sizeBytes: number;
  originalName: string;
  sha256: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      validatedProof?: ValidatedPaymentProof;
    }
  }
}

export {};
