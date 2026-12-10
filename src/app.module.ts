import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { appConfig, databaseConfig, fakepayConfig, redisConfig, validateEnv } from './config/index.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { HallsModule } from './modules/halls/halls.module.js';
import { MoviesModule } from './modules/movies/movies.module.js';
import { ScreeningsModule } from './modules/screenings/screenings.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { RedisModule } from './redis/redis.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { BullModule } from '@nestjs/bullmq';
import { PingModule } from './modules/ping/ping.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';

@Module({
    imports: [
        ConfigModule.forRoot({
            isGlobal: true,
            validate: validateEnv,
            load: [appConfig, databaseConfig, redisConfig, fakepayConfig],
        }),
        BullModule.forRootAsync({
            inject: [ConfigService],
            useFactory: (configService: ConfigService) => ({
                connection: { url: configService.getOrThrow<string>('REDIS_URL') },
            }),
        }),
        PrismaModule,
        HallsModule,
        MoviesModule,
        ScreeningsModule,
        UsersModule,
        AuthModule,
        RedisModule,
        OrdersModule,
        AdminModule,
        PingModule,
        CatalogModule,
    ],
})
export class AppModule {}
