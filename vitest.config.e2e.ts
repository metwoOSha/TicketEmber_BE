import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
    plugins: [tsconfigPaths()],
    test: {
        globals: true,
        root: './',
        include: ['**/*.e2e-spec.ts'],
        env: {
            DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/ticketember_test',
            // The Redis from docker-compose; tests only touch keys of the users they create
            REDIS_URL: 'redis://localhost:6379',
            JWT_ACCESS_SECRET: 'e2e-test-secret',
            // Tests never reach the real FakePay
            FRONTEND_URL: 'http://localhost:3001',
            FAKEPAY_API_URL: 'http://fakepay.test',
            FAKEPAY_SECRET_KEY: 'sk_test_e2e',
            FAKEPAY_WEBHOOK_SECRET: 'whsec_e2e',
        },
    },
});
