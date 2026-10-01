const { pushNotification, drainNotifications, inboxKey, INBOX_MAX_SIZE } = require('../../notifications/inbox');
const { list } = require('../../controllers/notificationController');

function createFakeRedis() {
    const lists = new Map();
    return {
        lists,
        lPush: jest.fn(async (key, value) => {
            lists.set(key, [value, ...(lists.get(key) || [])]);
        }),
        lTrim: jest.fn(async (key, start, stop) => {
            lists.set(key, (lists.get(key) || []).slice(start, stop + 1));
        }),
        multi() {
            const commands = [];
            const chain = {
                lRange(key) {
                    commands.push(() => [...(lists.get(key) || [])]);
                    return chain;
                },
                del(key) {
                    commands.push(() => (lists.delete(key) ? 1 : 0));
                    return chain;
                },
                async exec() {
                    return commands.map((command) => command());
                },
            };
            return chain;
        },
    };
}

function createResponse() {
    return {
        set: jest.fn(),
        status: jest.fn(function status() {
            return this;
        }),
        json: jest.fn(),
    };
}

describe('notification inbox', () => {
    test('drains notifications oldest first and empties the inbox', async () => {
        const redis = createFakeRedis();
        await pushNotification(redis, 'user-2', { id: 'n1' });
        await pushNotification(redis, 'user-2', { id: 'n2' });

        await expect(drainNotifications(redis, 'user-2')).resolves.toEqual([{ id: 'n1' }, { id: 'n2' }]);
        await expect(drainNotifications(redis, 'user-2')).resolves.toEqual([]);
    });

    test('keeps at most INBOX_MAX_SIZE notifications per user', async () => {
        const redis = createFakeRedis();
        for (let i = 0; i < INBOX_MAX_SIZE + 5; i += 1) {
            await pushNotification(redis, 'user-2', { id: `n${i}` });
        }

        expect(redis.lists.get(inboxKey('user-2'))).toHaveLength(INBOX_MAX_SIZE);
    });
});

describe('notificationController.list', () => {
    test('returns the authenticated user notifications', async () => {
        const redis = createFakeRedis();
        await pushNotification(redis, 'user-2', { id: 'n1', taskTitle: 'Écrire la doc' });
        const res = createResponse();

        await list({ user: { id: 'user-2' } }, res, { getRedis: async () => redis });

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith([{ id: 'n1', taskTitle: 'Écrire la doc' }]);
    });

    test('returns an empty list when Redis is not configured', async () => {
        const res = createResponse();

        await list({ user: { id: 'user-2' } }, res, { getRedis: async () => null });

        expect(res.json).toHaveBeenCalledWith([]);
    });
});
