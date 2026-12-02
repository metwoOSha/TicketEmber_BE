import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, ScreeningFormat } from '../src/generated/prisma/client.js';
import { buildHallSeats } from '../src/common/utils/hall-layout.js';

const adapter = new PrismaPg({ connectionString: process.env['DATABASE_URL'] });
const prisma = new PrismaClient({ adapter });

const halls = [
    { name: '3D Hall', rows: 12, cols: 18, premiumRows: [], sofaCount: 6, formats: [ScreeningFormat.TWO_D, ScreeningFormat.THREE_D] },
    { name: 'Large Hall', rows: 10, cols: 15, premiumRows: [], sofaCount: 5, formats: [ScreeningFormat.TWO_D] },
    { name: 'Small Hall', rows: 6, cols: 12, premiumRows: [], sofaCount: 4, formats: [ScreeningFormat.TWO_D] },
];

async function main() {
    for (const hall of halls) {
        const created = await prisma.hall.upsert({
            where: { name: hall.name },
            update: {},
            create: hall,
        });

        const existingSeats = await prisma.seat.count({ where: { hallId: created.id } });
        if (existingSeats > 0) {
            console.log(`${hall.name}: seats already exist (${existingSeats}), skipped`);
            continue;
        }

        const { count } = await prisma.seat.createMany({
            data: buildHallSeats(hall).map((seat) => ({ ...seat, hallId: created.id })),
        });
        console.log(`${hall.name}: created ${count} seats`);
    }
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
