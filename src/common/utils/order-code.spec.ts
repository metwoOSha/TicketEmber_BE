import { describe, it, expect } from 'vitest';
import { generateOrderCode, ORDER_CODE_ALPHABET, ORDER_CODE_LENGTH } from './order-code.js';

describe('generateOrderCode', () => {
    it('returns a code of the fixed length', () => {
        expect(generateOrderCode()).toHaveLength(ORDER_CODE_LENGTH);
    });

    it('uses only the readable alphabet', () => {
        const allowed = new RegExp(`^[${ORDER_CODE_ALPHABET}]+$`);

        for (let i = 0; i < 100; i++) {
            expect(generateOrderCode()).toMatch(allowed);
        }
    });

    it('does not repeat in 1000 calls', () => {
        const codes = new Set(Array.from({ length: 1000 }, () => generateOrderCode()));

        expect(codes.size).toBe(1000);
    });
});
