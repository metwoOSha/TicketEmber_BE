import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
    private readonly client: Redis;

    constructor(config: ConfigService) {
        this.client = new Redis(config.getOrThrow<string>('REDIS_URL'));
    }

    async set(key: string, value: string, ttlSeconds: number): Promise<void> {
        await this.client.set(key, value, 'EX', ttlSeconds);
    }

    get(key: string): Promise<string | null> {
        return this.client.get(key);
    }

    take(key: string): Promise<string | null> {
        return this.client.getdel(key);
    }

    async del(...keys: string[]): Promise<void> {
        if (keys.length === 0) return;
        await this.client.del(...keys);
    }

    /** Add a member to a set and (re)start the set's TTL */
    async addToSet(key: string, member: string, ttlSeconds: number): Promise<void> {
        await this.client.multi().sadd(key, member).expire(key, ttlSeconds).exec();
    }

    async removeFromSet(key: string, member: string): Promise<void> {
        await this.client.srem(key, member);
    }

    getSet(key: string): Promise<string[]> {
        return this.client.smembers(key);
    }

    async onModuleDestroy(): Promise<void> {
        await this.client.quit();
    }
}
