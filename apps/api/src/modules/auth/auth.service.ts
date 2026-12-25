import bcrypt from "bcrypt";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import crypto from "node:crypto";
import { env } from "../../config/env";
import { HTTP_STATUS } from "../../constants/http";
import { ROLES, type UserRole } from "../../constants/roles";
import type { AppError } from "../../middleware/errorHandler";
import {
  isSmtpConfigured,
  sendCustomerRegistrationOtpEmail,
} from "../../services/mail.service";
import { recordAuditLog } from "../audit/audit.service";
import { Customer } from "../customers/customer.model";
import { User, type IUser } from "../users/user.model";
import { EmailOtp, OTP_PURPOSES } from "./emailOtp.model";
import { RefreshToken } from "./refreshToken.model";

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthSessionResult {
  user: SafeUser;
  accessToken: string;
  refreshToken: string;
}

interface RefreshTokenPayload extends JwtPayload {
  sub: string;
  role: UserRole;
  type: "refresh";
  jti: string;
}

const DURATION_MULTIPLIERS: Record<string, number> = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

function createHttpError(statusCode: number, code: string, message: string): AppError {
  const error: AppError = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export function parseDurationToMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) {
    throw new Error(`Invalid duration format: "${duration}". Expected <number><s|m|h|d>.`);
  }

  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = unit ? DURATION_MULTIPLIERS[unit] : undefined;

  if (!Number.isFinite(amount) || amount <= 0 || multiplier === undefined) {
    throw new Error(`Invalid duration value: "${duration}".`);
  }

  return amount * multiplier;
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, env.BCRYPT_SALT_ROUNDS);
}

export async function verifyPassword(
  plainPassword: string,
  passwordHash: string
): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash);
}

export function toSafeUser(user: IUser): SafeUser {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    ...(user.phone !== undefined ? { phone: user.phone } : {}),
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function signAccessToken(user: IUser): string {
  const options: SignOptions = {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
  };
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      type: "access",
    },
    env.JWT_ACCESS_SECRET,
    options
  );
}

function signRefreshToken(user: IUser): string {
  const options: SignOptions = {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"],
  };
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      type: "refresh",
      jti: crypto.randomUUID(),
    },
    env.JWT_REFRESH_SECRET,
    options
  );
}

async function issueTokens(user: IUser): Promise<AuthSessionResult> {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const refreshExpiresAt = new Date(
    Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN)
  );

  await RefreshToken.create({
    userId: user._id,
    tokenHash: hashToken(refreshToken),
    expiresAt: refreshExpiresAt,
    revokedAt: null,
  });

  return {
    user: toSafeUser(user),
    accessToken,
    refreshToken,
  };
}

export async function loginUser(
  email: string,
  password: string
): Promise<AuthSessionResult> {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select("+passwordHash");

  if (!user) {
    throw createHttpError(
      HTTP_STATUS.UNAUTHORIZED,
      "INVALID_CREDENTIALS",
      "Invalid email or password"
    );
  }

  if (!user.isActive) {
    throw createHttpError(
      HTTP_STATUS.FORBIDDEN,
      "ACCOUNT_DEACTIVATED",
      "Your account has been deactivated"
    );
  }

  const passwordMatches = await verifyPassword(password, user.passwordHash);
  if (!passwordMatches) {
    throw createHttpError(
      HTTP_STATUS.UNAUTHORIZED,
      "INVALID_CREDENTIALS",
      "Invalid email or password"
    );
  }

  return issueTokens(user);
}

export async function refreshSession(
  rawRefreshToken: string | undefined
): Promise<AuthSessionResult> {
  if (!rawRefreshToken) {
    throw createHttpError(
      HTTP_STATUS.UNAUTHORIZED,
      "MISSING_REFRESH_TOKEN",
      "Refresh token is required"
    );
  }

  let payload: RefreshTokenPayload;
  try {
    const decoded = jwt.verify(rawRefreshToken, env.JWT_REFRESH_SECRET);
    if (
      typeof decoded !== "object" ||
      decoded === null ||
      decoded.type !== "refresh" ||
      typeof decoded.sub !== "string"
    ) {
      throw createHttpError(
        HTTP_STATUS.UNAUTHORIZED,
        "INVALID_REFRESH_TOKEN",
        "Invalid refresh token"
      );
    }
    payload = decoded as RefreshTokenPayload;
  } catch (err) {
    if (err instanceof Error && "statusCode" in err) {
      throw err;
    }
    throw createHttpError(
      HTTP_STATUS.UNAUTHORIZED,
      "INVALID_REFRESH_TOKEN",
      "Invalid or expired refresh token"
    );
  }

  const tokenHash = hashToken(rawRefreshToken);
  const storedToken = await RefreshToken.findOneAndUpdate(
    {
      tokenHash,
      userId: payload.sub,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { revokedAt: new Date() } },
    { new: true }
  );

  if (!storedToken) {
    throw createHttpError(
      HTTP_STATUS.UNAUTHORIZED,
      "REFRESH_TOKEN_REVOKED",
      "Refresh token is invalid, expired, or already revoked"
    );
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw createHttpError(
      HTTP_STATUS.UNAUTHORIZED,
      "UNAUTHORIZED",
      "User account not found"
    );
  }

  if (!user.isActive) {
    throw createHttpError(
      HTTP_STATUS.FORBIDDEN,
      "ACCOUNT_DEACTIVATED",
      "Your account has been deactivated"
    );
  }

  return issueTokens(user);
}

export async function logoutUser(rawRefreshToken: string | undefined): Promise<void> {
  if (!rawRefreshToken) {
    return;
  }

  const tokenHash = hashToken(rawRefreshToken);
  await RefreshToken.updateOne(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

export async function getCurrentUser(userId: string): Promise<SafeUser> {
  const user = await User.findById(userId);
  if (!user) {
    throw createHttpError(
      HTTP_STATUS.UNAUTHORIZED,
      "UNAUTHORIZED",
      "User account not found"
    );
  }

  if (!user.isActive) {
    throw createHttpError(
      HTTP_STATUS.FORBIDDEN,
      "ACCOUNT_DEACTIVATED",
      "Your account has been deactivated"
    );
  }

  return toSafeUser(user);
}

function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function hashesMatch(providedHashHex: string, storedHashHex: string): boolean {
  const providedBuf = Buffer.from(providedHashHex, "hex");
  const storedBuf = Buffer.from(storedHashHex, "hex");
  if (providedBuf.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, storedBuf);
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export async function sendCustomerRegistrationOtp(
  email: string
): Promise<{ message: string; expiresInMinutes: number }> {
  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await User.findOne({ email: normalizedEmail }).lean();
  if (existingUser) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "EMAIL_ALREADY_EXISTS",
      "An account with this email address already exists"
    );
  }

  if (!isSmtpConfigured()) {
    throw createHttpError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      "SMTP_NOT_CONFIGURED",
      "Email service is not configured on the server yet. Please configure SMTP settings in apps/api/.env."
    );
  }

  const now = new Date();
  await EmailOtp.updateMany(
    {
      email: normalizedEmail,
      purpose: OTP_PURPOSES.CUSTOMER_REGISTER,
      consumedAt: null,
    },
    { $set: { consumedAt: now } }
  );

  const rawOtp = generateSixDigitOtp();
  const otpHash = hashToken(rawOtp);
  const expiresAt = new Date(now.getTime() + env.OTP_EXPIRES_MINUTES * 60_000);

  const otpRecord = await EmailOtp.create({
    email: normalizedEmail,
    otpHash,
    purpose: OTP_PURPOSES.CUSTOMER_REGISTER,
    attempts: 0,
    expiresAt,
    consumedAt: null,
  });

  try {
    await sendCustomerRegistrationOtpEmail(
      normalizedEmail,
      rawOtp,
      env.OTP_EXPIRES_MINUTES
    );
  } catch (err) {
    await EmailOtp.deleteOne({ _id: otpRecord._id });
    throw err;
  }

  return {
    message: "OTP sent to your email",
    expiresInMinutes: env.OTP_EXPIRES_MINUTES,
  };
}

export interface VerifyCustomerOtpRegisterParams {
  name: string;
  email: string;
  phone: string;
  password: string;
  otp: string;
}

export async function verifyCustomerOtpAndRegister(
  params: VerifyCustomerOtpRegisterParams
): Promise<AuthSessionResult> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const normalizedName = params.name.trim();
  const normalizedPhone = params.phone.trim();
  const now = new Date();

  const otpRecord = await EmailOtp.findOne({
    email: normalizedEmail,
    purpose: OTP_PURPOSES.CUSTOMER_REGISTER,
    consumedAt: null,
    expiresAt: { $gt: now },
  })
    .sort({ createdAt: -1 })
    .select("+otpHash");

  if (!otpRecord) {
    throw createHttpError(
      HTTP_STATUS.BAD_REQUEST,
      "INVALID_OR_EXPIRED_OTP",
      "Verification code is invalid or has expired"
    );
  }

  const lockedOtp = await EmailOtp.findOneAndUpdate(
    {
      _id: otpRecord._id,
      consumedAt: null,
      attempts: { $lt: env.OTP_MAX_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { new: true }
  ).select("+otpHash");

  if (!lockedOtp) {
    const currentOtp = await EmailOtp.findById(otpRecord._id).lean();
    if (!currentOtp || currentOtp.consumedAt !== null) {
      throw createHttpError(
        HTTP_STATUS.BAD_REQUEST,
        "INVALID_OR_EXPIRED_OTP",
        "Verification code is invalid or has expired"
      );
    }
    await EmailOtp.updateOne(
      { _id: otpRecord._id, consumedAt: null },
      { $set: { consumedAt: new Date() } }
    );
    throw createHttpError(
      HTTP_STATUS.TOO_MANY_REQUESTS,
      "OTP_MAX_ATTEMPTS_EXCEEDED",
      "Maximum verification attempts exceeded. Please request a new OTP."
    );
  }

  const providedHash = hashToken(params.otp.trim());
  if (!hashesMatch(providedHash, lockedOtp.otpHash)) {
    if (lockedOtp.attempts >= env.OTP_MAX_ATTEMPTS) {
      await EmailOtp.updateOne(
        { _id: lockedOtp._id, consumedAt: null },
        { $set: { consumedAt: new Date() } }
      );
    }
    throw createHttpError(
      HTTP_STATUS.BAD_REQUEST,
      "INVALID_OTP",
      "Invalid verification code"
    );
  }

  const existingEmail = await User.findOne({ email: normalizedEmail }).lean();
  if (existingEmail) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "EMAIL_ALREADY_EXISTS",
      "An account with this email address already exists"
    );
  }

  const [existingUserPhone, existingCustomerPhone] = await Promise.all([
    User.findOne({ phone: normalizedPhone }).lean(),
    Customer.findOne({ phone: normalizedPhone }).lean(),
  ]);
  if (existingUserPhone || existingCustomerPhone) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "PHONE_ALREADY_EXISTS",
      "An account with this phone number already exists"
    );
  }

  const passwordHash = await hashPassword(params.password);

  let createdUser: IUser;
  try {
    createdUser = await User.create({
      name: normalizedName,
      email: normalizedEmail,
      phone: normalizedPhone,
      passwordHash,
      role: ROLES.CUSTOMER,
      isActive: true,
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "DUPLICATE_ACCOUNT",
        "An account with this email or phone number already exists"
      );
    }
    throw err;
  }

  try {
    await Customer.create({
      userId: createdUser._id,
      name: normalizedName,
      phone: normalizedPhone,
    });
  } catch (err) {
    await User.deleteOne({ _id: createdUser._id });
    if (isDuplicateKeyError(err)) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "PHONE_ALREADY_EXISTS",
        "An account with this phone number already exists"
      );
    }
    throw err;
  }

  await EmailOtp.updateOne(
    { _id: otpRecord._id },
    { $set: { consumedAt: new Date() } }
  );

  const session = await issueTokens(createdUser);

  await recordAuditLog({
    actorUserId: createdUser._id,
    action: "CUSTOMER_REGISTERED",
    entityType: "User",
    entityId: createdUser._id.toString(),
    safeMetadata: {
      email: createdUser.email,
      role: ROLES.CUSTOMER,
      method: "EMAIL_OTP",
    },
  });

  return session;
}
