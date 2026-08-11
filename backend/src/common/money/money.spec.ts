import { BadRequestException } from '@nestjs/common';
import {
  formatMinorUnitsToDecimal,
  getMinorUnitDigits,
  parseDecimalToMinorUnits,
} from './money';

describe('money', () => {
  describe('parseDecimalToMinorUnits', () => {
    it('converts a two-decimal amount into minor units', () => {
      expect(parseDecimalToMinorUnits('1500.50', 'PKR')).toBe(150050n);
    });

    it('pads a shorter fraction instead of misreading it', () => {
      // "10.5" is ten rupees fifty paisa, not ten rupees five paisa.
      expect(parseDecimalToMinorUnits('10.5', 'PKR')).toBe(1050n);
    });

    it('treats a whole number as having zero minor units', () => {
      expect(parseDecimalToMinorUnits('250', 'PKR')).toBe(25000n);
    });

    it('honours the currency exponent rather than assuming two decimals', () => {
      expect(parseDecimalToMinorUnits('1.234', 'KWD')).toBe(1234n);
      expect(parseDecimalToMinorUnits('500', 'JPY')).toBe(500n);
    });

    it('rejects more decimal places than the currency supports', () => {
      // Rounding here would quietly lose or invent money, so it is an error.
      expect(() => parseDecimalToMinorUnits('10.005', 'PKR')).toThrow(BadRequestException);
    });

    it('rejects zero and non-numeric input', () => {
      expect(() => parseDecimalToMinorUnits('0', 'PKR')).toThrow(BadRequestException);
      expect(() => parseDecimalToMinorUnits('0.00', 'PKR')).toThrow(BadRequestException);
      expect(() => parseDecimalToMinorUnits('-5.00', 'PKR')).toThrow(BadRequestException);
      expect(() => parseDecimalToMinorUnits('abc', 'PKR')).toThrow(BadRequestException);
      expect(() => parseDecimalToMinorUnits('1e3', 'PKR')).toThrow(BadRequestException);
      expect(() => parseDecimalToMinorUnits('', 'PKR')).toThrow(BadRequestException);
    });

    it('handles amounts far beyond Number.MAX_SAFE_INTEGER without precision loss', () => {
      const huge = '99999999999999999.99';
      expect(parseDecimalToMinorUnits(huge, 'PKR')).toBe(9999999999999999999n);
    });
  });

  describe('formatMinorUnitsToDecimal', () => {
    it('formats minor units back into a decimal string', () => {
      expect(formatMinorUnitsToDecimal(150050n, 'PKR')).toBe('1500.50');
    });

    it('accepts the string form the pg driver returns for BIGINT columns', () => {
      expect(formatMinorUnitsToDecimal('150050', 'PKR')).toBe('1500.50');
    });

    it('pads amounts smaller than one major unit', () => {
      expect(formatMinorUnitsToDecimal(5n, 'PKR')).toBe('0.05');
      expect(formatMinorUnitsToDecimal(0n, 'PKR')).toBe('0.00');
    });

    it('respects zero-decimal and three-decimal currencies', () => {
      expect(formatMinorUnitsToDecimal(500n, 'JPY')).toBe('500');
      expect(formatMinorUnitsToDecimal(1234n, 'KWD')).toBe('1.234');
    });
  });

  describe('float safety', () => {
    it('adds amounts exactly where floating point would drift', () => {
      // The canonical IEEE-754 failure: 0.1 + 0.2 !== 0.3 as a float.
      expect(0.1 + 0.2).not.toBe(0.3);

      const tenPaisa = parseDecimalToMinorUnits('0.10', 'PKR');
      const twentyPaisa = parseDecimalToMinorUnits('0.20', 'PKR');
      expect(formatMinorUnitsToDecimal(tenPaisa + twentyPaisa, 'PKR')).toBe('0.30');
    });

    it('survives a thousand small additions without accumulating error', () => {
      let total = 0n;
      for (let index = 0; index < 1000; index += 1) {
        total += parseDecimalToMinorUnits('0.01', 'PKR');
      }
      expect(formatMinorUnitsToDecimal(total, 'PKR')).toBe('10.00');
    });
  });

  describe('getMinorUnitDigits', () => {
    it('defaults unknown currencies to two decimals', () => {
      expect(getMinorUnitDigits('XYZ')).toBe(2);
    });
  });
});
