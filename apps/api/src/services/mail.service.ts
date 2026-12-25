import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env";
import { HTTP_STATUS } from "../constants/http";
import type { AppError } from "../middleware/errorHandler";

let cachedTransporter: Transporter | null = null;

function createSmtpNotConfiguredError(): AppError {
  const error: AppError = new Error(
    "Email service is not configured on the server yet. Please configure SMTP settings in apps/api/.env."
  );
  error.statusCode = HTTP_STATUS.SERVICE_UNAVAILABLE;
  error.code = "SMTP_NOT_CONFIGURED";
  return error;
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    env.SMTP_HOST &&
      env.SMTP_PORT &&
      env.SMTP_USER &&
      env.SMTP_PASS &&
      env.SMTP_FROM
  );
}

function getTransporter(): Transporter {
  if (!isSmtpConfigured()) {
    throw createSmtpNotConfiguredError();
  }

  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }

  return cachedTransporter;
}

export async function sendCustomerRegistrationOtpEmail(
  toEmail: string,
  otp: string,
  expiresInMinutes: number
): Promise<void> {
  if (!isSmtpConfigured()) {
    throw createSmtpNotConfiguredError();
  }

  const transporter = getTransporter();
  const subject = "Your verification code for registration";
  const text = [
    "Hello,",
    "",
    `Your 6-digit verification code is: ${otp}`,
    "",
    `This code expires in ${expiresInMinutes} minute(s).`,
    "If you did not request this code, you can safely ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 8px;">
      <h2 style="margin: 0 0 12px; color: #111827;">Verify your email address</h2>
      <p style="margin: 0 0 16px; color: #374151;">Use the 6-digit verification code below to complete your customer registration:</p>
      <div style="font-size: 32px; font-weight: 700; letter-spacing: 6px; text-align: center; padding: 16px; background: #f9fafb; border-radius: 6px; color: #111827; margin-bottom: 16px;">
        ${otp}
      </div>
      <p style="margin: 0 0 8px; color: #4b5563; font-size: 14px;">This code expires in <strong>${expiresInMinutes} minute(s)</strong>.</p>
      <p style="margin: 0; color: #6b7280; font-size: 13px;">If you did not request this code, you can safely ignore this email.</p>
    </div>
  `.trim();

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: toEmail,
    subject,
    text,
    html,
  });
}
