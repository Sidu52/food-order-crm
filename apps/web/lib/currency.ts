/**
 * Currency helpers for Indian Rupees (INR) stored as integer paise.
 * Avoids floating-point arithmetic when parsing user input.
 */

const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const DECIMAL_INR_PATTERN = /^\d+(\.\d{1,2})?$/;

export function formatPaiseToInr(pricePaise: number): string {
  if (!Number.isFinite(pricePaise)) {
    return INR_FORMATTER.format(0);
  }
  return INR_FORMATTER.format(pricePaise / 100);
}

export function formatPaiseToInput(pricePaise: number): string {
  if (!Number.isFinite(pricePaise) || pricePaise < 0) {
    return "";
  }
  const rounded = Math.round(pricePaise);
  const rupees = Math.floor(rounded / 100);
  const paise = rounded % 100;
  return `${rupees}.${String(paise).padStart(2, "0")}`;
}

export function parseInrToPaise(input: string): number | null {
  const sanitized = input.trim().replace(/[₹,\s]/g, "");
  if (!sanitized || !DECIMAL_INR_PATTERN.test(sanitized)) {
    return null;
  }

  const [rupeePart, fractionPart = ""] = sanitized.split(".");
  const rupees = Number(rupeePart);
  const paise = Number(fractionPart.padEnd(2, "0"));

  if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(paise)) {
    return null;
  }

  const totalPaise = rupees * 100 + paise;
  if (!Number.isSafeInteger(totalPaise) || totalPaise < 0) {
    return null;
  }

  return totalPaise;
}
