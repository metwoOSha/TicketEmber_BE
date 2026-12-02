/** Two colours [light, dark] for movie cards without a poster. Same palette as the admin_fields migration. */
export const TINTS: [string, string][] = [
    ['#1F7A52', '#0A2A1C'],
    ['#3F63D6', '#101A3E'],
    ['#D79A33', '#35220A'],
    ['#C0406A', '#2E0E1C'],
    ['#5B8DEF', '#14264D'],
    ['#E08A2E', '#4A2208'],
    ['#2BB3A3', '#0E3B3A'],
    ['#8B7BFF', '#17143A'],
];

export function tintFor(id: number): [string, string] {
    return TINTS[Math.abs(id) % TINTS.length];
}
