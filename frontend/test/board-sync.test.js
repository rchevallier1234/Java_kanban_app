const test = require('node:test');
const assert = require('node:assert/strict');
const { applyBoardEvent, createBoardSync } = require('../static/js/board-sync.js');

function makeProject() {
    return {
        id: 1,
        name: 'Board',
        columns: [
            {
                id: 10,
                name: 'Todo',
                tasks: [
                    { id: 100, title: 'First', column_id: 10, created_at: '2026-01-01T00:00:00.000Z' },
                    { id: 102, title: 'Third', column_id: 10, created_at: '2026-01-03T00:00:00.000Z' },
                ],
            },
            { id: 20, name: 'Done', tasks: [] },
        ],
    };
}

function frame(type, payload, projectId = '1') {
    return { type, projectId, payload, actorId: 'u1', correlationId: 'c1', occurredAt: '2026-01-01T00:00:00.000Z' };
}

function taskIds(project, columnIndex) {
    return project.columns[columnIndex].tasks.map((task) => task.id);
}

test('applyBoardEvent inserts a created task by creation date', () => {
    const project = makeProject();
    const created = { id: 101, title: 'Second', column_id: 10, created_at: '2026-01-02T00:00:00.000Z' };

    const next = applyBoardEvent(project, frame('TaskCreated', { task: created }));

    assert.deepEqual(taskIds(next, 0), [100, 101, 102]);
    assert.deepEqual(taskIds(project, 0), [100, 102], 'input project is not mutated');
});

test('applyBoardEvent appends a created task without a creation date', () => {
    const next = applyBoardEvent(makeProject(), frame('TaskCreated', { task: { id: 103, column_id: 20 } }));

    assert.deepEqual(taskIds(next, 1), [103]);
});

test('applyBoardEvent is idempotent for TaskCreated', () => {
    const created = { id: 101, title: 'Second', column_id: 10, created_at: '2026-01-02T00:00:00.000Z' };
    const once = applyBoardEvent(makeProject(), frame('TaskCreated', { task: created }));
    const twice = applyBoardEvent(once, frame('TaskCreated', { task: created }));

    assert.deepEqual(twice, once);
});

test('applyBoardEvent merges an updated task in place', () => {
    const next = applyBoardEvent(makeProject(), frame('TaskUpdated', {
        task: { id: '100', title: 'Renamed', column_id: '10' },
    }));

    assert.deepEqual(taskIds(next, 0).map(String), ['100', '102']);
    assert.equal(next.columns[0].tasks[0].title, 'Renamed');
    assert.equal(next.columns[0].tasks[0].created_at, '2026-01-01T00:00:00.000Z');
});

test('applyBoardEvent moves a task between columns and is idempotent', () => {
    const moved = frame('TaskMoved', { task: { id: 100, title: 'First', column_id: 20 } });

    const once = applyBoardEvent(makeProject(), moved);
    const twice = applyBoardEvent(once, moved);

    assert.deepEqual(taskIds(once, 0), [102]);
    assert.deepEqual(taskIds(once, 1), [100]);
    assert.deepEqual(twice, once);
});

test('applyBoardEvent supports camelCase columnId and a flat tasks list', () => {
    const project = { ...makeProject(), tasks: [{ id: 100, column_id: 10 }] };

    const next = applyBoardEvent(project, frame('TaskMoved', { task: { id: 100, columnId: 20 } }));

    assert.deepEqual(taskIds(next, 1), [100]);
    assert.equal(next.tasks.length, 1);
    assert.equal(next.tasks[0].columnId, 20);
});

test('applyBoardEvent removes a deleted task and ignores a repeated delete', () => {
    const project = { ...makeProject(), tasks: [{ id: 100 }, { id: 102 }] };

    const once = applyBoardEvent(project, frame('TaskDeleted', { taskId: '100' }));
    const twice = applyBoardEvent(once, frame('TaskDeleted', { taskId: 100 }));

    assert.deepEqual(taskIds(once, 0), [102]);
    assert.deepEqual(once.tasks, [{ id: 102 }]);
    assert.equal(twice, once);
});

test('applyBoardEvent upserts TaskAssigned when it carries the task', () => {
    const next = applyBoardEvent(makeProject(), frame('TaskAssigned', {
        task: { id: 102, column_id: 10, assigned_to: 'u2' },
    }));

    assert.equal(next.columns[0].tasks[1].assigned_to, 'u2');
    assert.equal(applyBoardEvent(makeProject(), frame('TaskAssigned', {})), null);
});

test('applyBoardEvent asks for a refetch when a task cannot be applied', () => {
    const project = makeProject();

    assert.equal(applyBoardEvent(project, frame('TaskMoved', { task: { id: 100, column_id: 99 } })), null);
    assert.equal(applyBoardEvent(project, frame('TaskCreated', {})), null);
    assert.equal(applyBoardEvent(project, frame('TaskUpdated', { task: { id: 100 } })), null);
    assert.equal(applyBoardEvent(project, frame('TaskDeleted', {})), null);
});

for (const type of ['ColumnCreated', 'ColumnRenamed', 'ColumnsReordered', 'ColumnDeleted', 'MemberJoined', 'MemberRemoved']) {
    test(`applyBoardEvent returns null for ${type}`, () => {
        assert.equal(applyBoardEvent(makeProject(), frame(type, {})), null);
    });
}

test('applyBoardEvent ignores frames for another project', () => {
    const project = makeProject();

    assert.equal(applyBoardEvent(project, frame('TaskDeleted', { taskId: 100 }, '2')), project);
    assert.equal(applyBoardEvent(project, frame('ColumnCreated', {}, '2')), project);
});

test('applyBoardEvent leaves the project unchanged for unknown or invalid frames', () => {
    const project = makeProject();

    assert.equal(applyBoardEvent(project, frame('SomethingElse', {})), project);
    assert.equal(applyBoardEvent(project, null), project);
    assert.equal(applyBoardEvent(project, {}), project);
    assert.equal(applyBoardEvent(null, frame('TaskCreated', {})), null);
});

function createFakeWebSocketClass() {
    const instances = [];

    class FakeWebSocket {
        constructor(url) {
            this.url = url;
            this.readyState = 1;
            this.sent = [];
            this.onmessage = null;
            this.onclose = null;
            this.onerror = null;
            instances.push(this);
        }

        send(data) {
            this.sent.push(JSON.parse(data));
        }

        close() {
            if (this.readyState === 3) {
                return;
            }
            this.readyState = 3;
            if (this.onclose) {
                this.onclose({});
            }
        }

        receive(message) {
            this.onmessage({ data: typeof message === 'string' ? message : JSON.stringify(message) });
        }
    }

    FakeWebSocket.instances = instances;
    return FakeWebSocket;
}

function setup(t, options = {}) {
    const FakeWebSocket = createFakeWebSocketClass();
    const events = [];
    const errors = [];
    const reconnects = [];
    const sync = createBoardSync({
        url: 'ws://test/ws',
        WebSocket: FakeWebSocket,
        onEvent: (message) => events.push(message),
        onError: (message) => errors.push(message),
        onReconnect: (projectId) => reconnects.push(projectId),
        ...options,
    });
    t.after(() => sync.close());

    return {
        sync,
        events,
        errors,
        reconnects,
        FakeWebSocket,
        get socket() {
            return FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
        },
    };
}

test('createBoardSync sends subscribe only after the connected message', (t) => {
    const ctx = setup(t);
    assert.equal(ctx.socket.url, 'ws://test/ws');

    ctx.sync.subscribe('1');
    assert.deepEqual(ctx.socket.sent, []);
    assert.equal(ctx.sync.socketId, null);

    ctx.socket.receive({ type: 'connected', socketId: 'sock-1' });

    assert.equal(ctx.sync.socketId, 'sock-1');
    assert.equal(ctx.sync.projectId, '1');
    assert.deepEqual(ctx.socket.sent, [{ type: 'subscribe', projectId: '1' }]);
});

test('createBoardSync subscribes immediately once connected and can unsubscribe', (t) => {
    const ctx = setup(t);
    ctx.socket.receive({ type: 'connected', socketId: 'sock-1' });

    ctx.sync.subscribe('2');
    ctx.sync.unsubscribe();

    assert.deepEqual(ctx.socket.sent, [
        { type: 'subscribe', projectId: '2' },
        { type: 'unsubscribe' },
    ]);
    assert.equal(ctx.sync.projectId, null);
});

test('createBoardSync forwards only frames for the subscribed project', (t) => {
    const ctx = setup(t);
    ctx.socket.receive({ type: 'connected', socketId: 'sock-1' });
    ctx.sync.subscribe(1);
    ctx.socket.receive({ type: 'subscribed', projectId: '1' });

    ctx.socket.receive(frame('TaskCreated', { task: { id: 1 } }, '1'));
    ctx.socket.receive(frame('TaskCreated', { task: { id: 2 } }, '2'));
    ctx.socket.receive({ type: 'TaskCreated' });
    ctx.socket.receive('not json');
    ctx.socket.receive({ nope: true });

    assert.deepEqual(ctx.events.map((event) => event.payload.task.id), [1]);

    ctx.sync.unsubscribe();
    ctx.socket.receive(frame('TaskCreated', { task: { id: 3 } }, '1'));
    assert.equal(ctx.events.length, 1);
});

test('createBoardSync reports server errors, including unknown codes, without throwing', (t) => {
    const ctx = setup(t);
    ctx.socket.receive({ type: 'connected', socketId: 'sock-1' });
    ctx.sync.subscribe('1');

    ctx.socket.receive({ type: 'error', code: 'FORBIDDEN', projectId: '1' });
    ctx.socket.receive({ type: 'error', code: 'INTERNAL_ERROR', projectId: '1' });
    ctx.socket.receive({ type: 'error', code: 'SOMETHING_NEW' });

    assert.deepEqual(ctx.errors.map((error) => error.code), ['FORBIDDEN', 'INTERNAL_ERROR', 'SOMETHING_NEW']);
    assert.deepEqual(ctx.events, []);
});

test('createBoardSync works without optional callbacks', (t) => {
    const FakeWebSocket = createFakeWebSocketClass();
    const sync = createBoardSync({ url: 'ws://test/ws', WebSocket: FakeWebSocket });
    t.after(() => sync.close());
    const socket = FakeWebSocket.instances[0];

    socket.receive({ type: 'connected', socketId: 'sock-1' });
    sync.subscribe('1');
    socket.receive({ type: 'subscribed', projectId: '1' });
    socket.receive(frame('TaskCreated', {}, '1'));
    socket.receive({ type: 'error', code: 'INTERNAL_ERROR' });
});

test('createBoardSync reconnects, re-subscribes and calls onReconnect', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const ctx = setup(t);
    const first = ctx.socket;
    first.receive({ type: 'connected', socketId: 'sock-1' });
    ctx.sync.subscribe('1');
    first.receive({ type: 'subscribed', projectId: '1' });
    assert.deepEqual(ctx.reconnects, [], 'initial subscribe is not a reconnect');

    first.close();
    assert.equal(ctx.sync.socketId, null);
    assert.equal(ctx.FakeWebSocket.instances.length, 1);

    t.mock.timers.tick(1000);
    const second = ctx.socket;
    assert.notEqual(second, first);

    second.receive({ type: 'connected', socketId: 'sock-2' });
    assert.equal(ctx.sync.socketId, 'sock-2');
    assert.deepEqual(second.sent, [{ type: 'subscribe', projectId: '1' }]);
    assert.deepEqual(ctx.reconnects, []);

    second.receive({ type: 'subscribed', projectId: '1' });
    assert.deepEqual(ctx.reconnects, ['1']);

    second.receive({ type: 'subscribed', projectId: '1' });
    assert.deepEqual(ctx.reconnects, ['1'], 'onReconnect fires once per reconnect');
});

test('createBoardSync calls onReconnect(null) when reconnecting without a project', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const ctx = setup(t);
    ctx.socket.receive({ type: 'connected', socketId: 'sock-1' });

    ctx.socket.close();
    t.mock.timers.tick(1000);
    ctx.socket.receive({ type: 'connected', socketId: 'sock-2' });

    assert.deepEqual(ctx.reconnects, [null]);
});

test('createBoardSync does not call onReconnect when the re-subscribe is refused', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const ctx = setup(t);
    ctx.socket.receive({ type: 'connected', socketId: 'sock-1' });
    ctx.sync.subscribe('1');

    ctx.socket.close();
    t.mock.timers.tick(1000);
    ctx.socket.receive({ type: 'connected', socketId: 'sock-2' });
    ctx.socket.receive({ type: 'error', code: 'FORBIDDEN', projectId: '1' });

    assert.deepEqual(ctx.reconnects, []);
    assert.equal(ctx.errors.length, 1);
});

test('createBoardSync closes the socket on error and retries', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const ctx = setup(t);
    const first = ctx.socket;

    first.onerror({});

    assert.equal(first.readyState, 3);
    t.mock.timers.tick(1000);
    assert.equal(ctx.FakeWebSocket.instances.length, 2);
});

test('createBoardSync retries when the WebSocket constructor throws', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let calls = 0;
    const Working = createFakeWebSocketClass();
    function Flaky(url) {
        calls += 1;
        if (calls === 1) {
            throw new Error('blocked');
        }
        return new Working(url);
    }

    const sync = createBoardSync({ url: 'ws://test/ws', WebSocket: Flaky });
    t.after(() => sync.close());

    assert.equal(Working.instances.length, 0);
    t.mock.timers.tick(1000);
    assert.equal(Working.instances.length, 1);
});

test('createBoardSync close stops reconnecting', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const ctx = setup(t);
    ctx.socket.receive({ type: 'connected', socketId: 'sock-1' });
    ctx.socket.close();

    ctx.sync.close();
    t.mock.timers.tick(60000);

    assert.equal(ctx.FakeWebSocket.instances.length, 1);
    assert.equal(ctx.sync.socketId, null);
});

test('createBoardSync close closes the open socket', (t) => {
    const ctx = setup(t);
    const socket = ctx.socket;

    ctx.sync.close();

    assert.equal(socket.readyState, 3);
});

test('createBoardSync does not connect without a url', () => {
    const FakeWebSocket = createFakeWebSocketClass();
    const sync = createBoardSync({ WebSocket: FakeWebSocket });

    assert.equal(FakeWebSocket.instances.length, 0);
    sync.subscribe('1');
    sync.close();
});
