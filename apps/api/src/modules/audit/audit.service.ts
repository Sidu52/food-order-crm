import { Types } from "mongoose";
import { AuditLog } from "./auditLog.model";

const SENSITIVE_KEY_PATTERN =
  /password|passwordhash|token|accesstoken|refreshtoken|otp|pin|secret|authorization|cookie/i;

function sanitizeMetadata(
  value: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!value) {
    return undefined;
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }

    if (entry !== null && typeof entry === "object" && !Array.isArray(entry) && !(entry instanceof Date)) {
      sanitized[key] = sanitizeMetadata(entry as Record<string, unknown>);
    } else if (Array.isArray(entry)) {
      sanitized[key] = entry.map((item) =>
        item !== null && typeof item === "object" && !Array.isArray(item) && !(item instanceof Date)
          ? sanitizeMetadata(item as Record<string, unknown>)
          : item
      );
    } else {
      sanitized[key] = entry;
    }
  }

  return sanitized;
}

export interface RecordAuditLogInput {
  actorUserId: string | Types.ObjectId;
  action: string;
  entityType: string;
  entityId: string;
  safeMetadata?: Record<string, unknown>;
}

/**
 * Append an entry to the immutable audit trail. Sensitive keys (passwords,
 * tokens, OTPs, PINs, secrets) are stripped defensively before persisting.
 */
export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  const actorObjectId =
    input.actorUserId instanceof Types.ObjectId
      ? input.actorUserId
      : new Types.ObjectId(input.actorUserId);

  const safeMetadata = sanitizeMetadata(input.safeMetadata);

  await AuditLog.create({
    actorUserId: actorObjectId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    ...(safeMetadata !== undefined ? { safeMetadata } : {}),
    timestamp: new Date(),
  });
}

interface PopulatedActorRef {
  _id: Types.ObjectId;
  name: string;
  email: string;
  role: string;
}

export interface SerializedAuditLog {
  id: string;
  actorUserId: string;
  actorName?: string;
  actorEmail?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId: string;
  safeMetadata?: Record<string, unknown>;
  timestamp: string;
}

export interface ListAuditLogsFilter {
  action?: string;
  entityType?: string;
  page?: number;
  limit?: number;
}

export interface AuditLogsPageResult {
  logs: SerializedAuditLog[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

function isPopulatedActor(value: unknown): value is PopulatedActorRef {
  return (
    typeof value === "object" &&
    value !== null &&
    "_id" in value &&
    "name" in value &&
    "email" in value
  );
}

const DEFAULT_AUDIT_PAGE = 1;
const DEFAULT_AUDIT_LIMIT = 25;
const MAX_AUDIT_LIMIT = 100;

export async function listAuditLogs(
  filter: ListAuditLogsFilter
): Promise<AuditLogsPageResult> {
  const page = Math.max(DEFAULT_AUDIT_PAGE, filter.page ?? DEFAULT_AUDIT_PAGE);
  const limit = Math.min(
    MAX_AUDIT_LIMIT,
    Math.max(1, filter.limit ?? DEFAULT_AUDIT_LIMIT)
  );
  const skip = (page - 1) * limit;

  const query: Record<string, unknown> = {};
  if (filter.action && filter.action.trim().length > 0) {
    query.action = filter.action.trim();
  }
  if (filter.entityType && filter.entityType.trim().length > 0) {
    query.entityType = filter.entityType.trim();
  }

  const [docs, total] = await Promise.all([
    AuditLog.find(query)
      .sort({ timestamp: -1 })
      .skip(skip)
      .limit(limit)
      .populate("actorUserId", "name email role"),
    AuditLog.countDocuments(query),
  ]);

  const logs: SerializedAuditLog[] = docs.map((doc) => {
    const rawActor = doc.actorUserId as unknown;
    const entry: SerializedAuditLog = {
      id: doc._id.toString(),
      actorUserId: isPopulatedActor(rawActor)
        ? rawActor._id.toString()
        : doc.actorUserId.toString(),
      action: doc.action,
      entityType: doc.entityType,
      entityId: doc.entityId,
      timestamp: doc.timestamp.toISOString(),
    };

    if (isPopulatedActor(rawActor)) {
      entry.actorName = rawActor.name;
      entry.actorEmail = rawActor.email;
      entry.actorRole = rawActor.role;
    }

    if (doc.safeMetadata !== undefined) {
      entry.safeMetadata = doc.safeMetadata;
    }

    return entry;
  });

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    logs,
    pagination: {
      page,
      limit,
      total,
      totalPages,
    },
  };
}
