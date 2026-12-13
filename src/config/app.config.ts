import { ConfigType, registerAs } from '@nestjs/config';
import { NodeEnv } from './env.validation.js';

export const appConfig = registerAs('app', () => ({
    nodeEnv: (process.env.NODE_ENV ?? NodeEnv.Development) as NodeEnv,
    port: Number(process.env.PORT ?? 3001),
    frontendUrl: process.env.FRONTEND_URL as string,
    publicUrl: process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT ?? 3001}`,
}));

export type AppConfig = ConfigType<typeof appConfig>;
