import { plainToInstance } from 'class-transformer';
import { IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUrl, Matches, Max, Min, validateSync } from 'class-validator';

export enum NodeEnv {
    Development = 'development',
    Production = 'production',
    Test = 'test',
}

export class EnvironmentVariables {
    @IsEnum(NodeEnv)
    NODE_ENV: NodeEnv = NodeEnv.Development;

    @IsInt()
    @Min(1)
    @Max(65535)
    PORT: number = 3001;

    @IsString()
    @IsNotEmpty()
    DATABASE_URL: string;

    @IsString()
    // @IsNotEmpty()
    REDIS_URL: string;

    @IsString()
    @IsNotEmpty()
    TMDB_ACCESS_TOKEN: string;

    @IsUrl({ require_tld: false })
    FRONTEND_URL: string;

    @IsUrl({ require_tld: false })
    FAKEPAY_API_URL: string;

    @IsString()
    @Matches(/^sk_test_/, { message: 'FAKEPAY_SECRET_KEY must start with sk_test_' })
    FAKEPAY_SECRET_KEY: string;

    @IsString()
    @Matches(/^whsec_/, { message: 'FAKEPAY_WEBHOOK_SECRET must start with whsec_' })
    FAKEPAY_WEBHOOK_SECRET: string;

    @IsOptional()
    @Matches(/^xkeysib-/, { message: 'BREVO_API_KEY must start with xkeysib-' })
    BREVO_API_KEY?: string;

    @IsOptional()
    @IsString()
    MAIL_FROM?: string;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
    const validated = plainToInstance(EnvironmentVariables, config, { enableImplicitConversion: true });
    const errors = validateSync(validated, { skipMissingProperties: false });

    if (errors.length > 0) {
        const details = errors.map((error) => `  - ${error.property}: ${Object.values(error.constraints ?? {}).join(', ')}`).join('\n');
        throw new Error(`Invalid environment variables:\n${details}`);
    }

    return validated;
}
