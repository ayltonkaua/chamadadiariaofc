const IORedis = require('ioredis');

let connection = null;

function isQueueEnabled() {
    return Boolean(process.env.REDIS_URL) && process.env.AUTOMATION_QUEUE_ENABLED !== 'false';
}

function getRedisConnection() {
    if (!isQueueEnabled()) return null;
    if (!connection) {
        connection = new IORedis(process.env.REDIS_URL, {
            maxRetriesPerRequest: null,
            enableReadyCheck: true,
            lazyConnect: false,
        });
        connection.on('error', (error) => {
            console.error('[QUEUE] Redis connection error:', error.message);
        });
    }
    return connection;
}

async function closeRedisConnection() {
    if (connection) {
        await connection.quit();
        connection = null;
    }
}

module.exports = {
    isQueueEnabled,
    getRedisConnection,
    closeRedisConnection,
};
