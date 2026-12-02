import { customAlphabet } from 'nanoid';

export const ORDER_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export const ORDER_CODE_LENGTH = 8;

const nextCode = customAlphabet(ORDER_CODE_ALPHABET, ORDER_CODE_LENGTH);

export function generateOrderCode(): string {
    return nextCode();
}
