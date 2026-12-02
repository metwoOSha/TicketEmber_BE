/** Ticket code printed on the ticket and in its QR: order code + seat number in the order, "5D3E0A9B-01" */
export function ticketCode(orderCode: string, index: number): string {
    return `${orderCode}-${String(index + 1).padStart(2, '0')}`;
}

/** What the scanner or the door staff typed, in the stored form */
export function normalizeTicketCode(input: string): string {
    return input.trim().toUpperCase();
}
