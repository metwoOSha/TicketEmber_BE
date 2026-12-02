import { ScreeningFormat } from '../../generated/prisma/enums.js';

/** How formats are written in the API and the UI */
export const FORMAT_LABELS = {
    [ScreeningFormat.TWO_D]: '2D',
    [ScreeningFormat.THREE_D]: '3D',
    [ScreeningFormat.IMAX]: 'IMAX',
} as const satisfies Record<ScreeningFormat, string>;

export type FormatLabel = (typeof FORMAT_LABELS)[ScreeningFormat];

export const FORMAT_LABEL_LIST = Object.values(FORMAT_LABELS);

export function formatLabel(format: ScreeningFormat): FormatLabel {
    return FORMAT_LABELS[format];
}

export function formatFromLabel(label: FormatLabel): ScreeningFormat {
    const entry = Object.entries(FORMAT_LABELS).find(([, value]) => value === label);
    if (!entry) throw new Error(`Unknown format ${label}`);
    return entry[0] as ScreeningFormat;
}
