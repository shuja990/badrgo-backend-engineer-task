import { BadRequestException } from '@nestjs/common';

/**
 * Money handling for the whole API.
 *
 * Every balance and amount is stored and calculated as an integer number of
 * minor units (paisa, cents, fils) held in a BigInt. Nothing in the money path
 * ever becomes a JavaScript `number`, because IEEE-754 cannot represent most
 * decimal fractions exactly — `0.1 + 0.2 === 0.30000000000000004` — and those
 * errors accumulate across a ledger into real, unexplainable discrepancies.
 *
 * Amounts cross the API boundary as decimal *strings* ("1500.50"), not numbers,
 * so JSON parsing on either side cannot reintroduce a float.
 *
 * This module is the only place that converts between the two representations.
 */

/** Minor-unit digits per ISO-4217 currency. Most currencies use 2. */
const MINOR_UNIT_DIGITS: Readonly<Record<string, number>> = {
  PKR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  AED: 2,
  SAR: 2,
  // Three-digit currencies are included to prove the exponent is not hardcoded.
  KWD: 3,
  BHD: 3,
  OMR: 3,
  // Zero-decimal currency.
  JPY: 0,
};

const DEFAULT_MINOR_UNIT_DIGITS = 2;

/** Currencies this deployment is willing to open wallets in. */
export const SUPPORTED_CURRENCIES = Object.keys(MINOR_UNIT_DIGITS);

export function getMinorUnitDigits(currency: string): number {
  return MINOR_UNIT_DIGITS[currency.toUpperCase()] ?? DEFAULT_MINOR_UNIT_DIGITS;
}

export function isSupportedCurrency(currency: string): boolean {
  return currency.toUpperCase() in MINOR_UNIT_DIGITS;
}

/**
 * Converts a caller-supplied decimal string into minor units.
 *
 * Rejects anything that is not a plain non-negative decimal, and rejects more
 * fractional digits than the currency actually has — "10.005" in PKR is not a
 * roundable inconvenience, it is a caller bug, and silently rounding it would
 * make the API lose or invent money.
 *
 * @throws BadRequestException with a message naming the exact problem.
 */
export function parseDecimalToMinorUnits(value: string, currency: string): bigint {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException('amount must be a decimal string, for example "1500.50"');
  }

  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new BadRequestException(
      `amount "${value}" is not a valid positive decimal; use digits only, for example "1500.50"`,
    );
  }

  const digits = getMinorUnitDigits(currency);
  const [wholePart, fractionPart = ''] = trimmed.split('.');

  if (fractionPart.length > digits) {
    throw new BadRequestException(
      `amount "${value}" has ${fractionPart.length} decimal places but ${currency.toUpperCase()} ` +
        `supports ${digits}`,
    );
  }

  // Pad rather than round: padding is exact, rounding would change the amount.
  const paddedFraction = fractionPart.padEnd(digits, '0');
  const minorUnits = BigInt(`${wholePart}${paddedFraction}`);

  if (minorUnits <= 0n) {
    throw new BadRequestException('amount must be greater than zero');
  }

  return minorUnits;
}

/**
 * Converts minor units back into the decimal string sent to clients.
 * Accepts the string form the pg driver returns for BIGINT columns.
 */
export function formatMinorUnitsToDecimal(minorUnits: bigint | string, currency: string): string {
  const value = typeof minorUnits === 'bigint' ? minorUnits : BigInt(minorUnits);
  const digits = getMinorUnitDigits(currency);

  if (digits === 0) {
    return value.toString();
  }

  const isNegative = value < 0n;
  const absolute = (isNegative ? -value : value).toString().padStart(digits + 1, '0');
  const wholePart = absolute.slice(0, absolute.length - digits);
  const fractionPart = absolute.slice(absolute.length - digits);

  return `${isNegative ? '-' : ''}${wholePart}.${fractionPart}`;
}
