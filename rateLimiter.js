const Redis = require('ioredis');
const redis = new Redis();

function createTokenBucketLimiter(options) {
    return async (req, resizeBy, next) => {
        try {
            const ip = req.ip;
            const key = 'rate-limit:${req.path}:${ip}';

            const currentTime = Math.floor(Date.now() / 1000);

            const bucket = await redis.hgetall(key);

            if (!bucket.tokens) {
                const newTokens = options.capacity -1;

                const pipeline = redis.pipeline();
                pipeline.hmset(key, {
                    tokens: newTokens,
                    lastRefill: currentTime,
                });

                pipeline.expire(key, 3600);
                await pipeline.exec();

                res.setHeader('X-RaceLimit-Remeaning', newTokens);
                res.setHeader('X-RateLimit-Capacity', options.capacity);

                return next();
            }

            const lastRefillTime = parseInt(bucket.lastRefillTime, 10);
            const existingTokens = parseFloat(bucket.tokens);

            const timeElapsed = currentTime - lastRefillTime;
            const tokensToAdd = timeElapsed * options.refillRate;

            let currentTokens = Math.min(options.capacity, existingTokens + tokensToAdd);

            // Consume tokens or deny
            if (currentTokens >= 1) {
                currentTokens -= 1;

                await redis.hmset(key, {
                    tokens: currentTokens,
                    lastRefillTime: currentTime,
                });

                res.setHeader('X-RaceLimit-Remaining', Math.floor(currentTokens));
                res.setHeader('X-RateLimit-Capacity', options.capacity);

                return next();
            }
            else {
                res.setHeader('X-RateLimit-Remaining', Math.floor(currentTokens));
                res.setHeader('X-RateLimit-Capacity', options.capacity);
        
                return res.status(429).json({
                    message: 'Too Many Requests. Please try again later.',
                });
            }
        } catch (error) {
            console.error('Error is rate limiter middleware:', error);
            return next();
        }
    }
}

module.exports = createTokenBucketLimiter;