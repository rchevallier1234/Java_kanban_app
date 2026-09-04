# Testing Policy

This document describes how we write and organize tests in this project.

The goal is simple: **no code ships without tests that prove it works, and prove it fails safely.**

## 0. Testing tool

The backend is tested using **[Jest](https://jestjs.io/)**. It's already used as the reference throughout this document : all code examples below are written with Jest's `test`/`describe`/`expect` API. Install it as a dev dependency if it isn't already present:

```bash
npm install --save-dev jest
```

And add a `test` script in `package.json`:

```json
"scripts": {
  "test": "jest"
}
```

## 1. Philosophy

We treat bugs as a coverage gap. If a bug slips through, the first fix is not just patching the code : it's adding the test that should have caught it. Every branch of logic in the codebase should be exercised by at least one test.

## 2. Coverage rule: every `if` gets tested

For every conditional branch (`if`, `else`, `switch`, ternary, early return, thrown error), we write a test that forces execution down **that specific path**.

If a function has 3 branches, it needs a minimum of 3 tests (one per branch) before it's considered covered.

Example: `getItem(id)` in `sqlite.js` has an implicit branch (item found vs. not found). That means:
- a test where the item **exists** and is returned correctly
- a test where the item **does not exist** and the function returns `undefined`/handles it gracefully

If you find yourself unable to write a test for a branch, that's a signal the branch may be dead code or untestable as written flag it in the PR rather than skipping it silently.

## 3. Minimum test set per feature

Every function or route we write must ship with **at least these three kinds of tests**:

| Type | Purpose | Example |
|---|---|---|
| **Happy path** | Confirms the feature works under normal, expected input | `storeItem()` successfully inserts a valid todo |
| **Error case** | Confirms failures are caught and handled, not silently swallowed or crashing the process | `storeItem()` with a DB connection closed rejects with an error |
| **Edge case** (when applicable) | Confirms behavior at boundaries, unusual-but-valid input, or special states | `getItems()` on an empty database returns `[]`, not `null`/`undefined` |

If a special/edge case genuinely doesn't apply to a given function, that's fine : document why in the PR description rather than omitting it silently.

## 4. Test structure

We use the **Arrange / Act / Assert** pattern for readability:

```js
test('storeItem saves a valid todo item', async () => {
  // Arrange
  const item = { id: '1', name: 'Buy milk', completed: false };

  // Act
  await storeItem(item);
  const items = await getItems();

  // Assert
  expect(items).toContainEqual(item);
});
```

## 5. Example: applying the policy to `sqlite.js`

Below is what "maximum coverage" looks like applied to a real module in this repo.

```js
const { init, teardown, storeItem, getItem, getItems, removeItem } = require('../src/persistence/sqlite');

beforeEach(async () => {
  process.env.SQLITE_DB_LOCATION = ':memory:';
  await init();
});

afterEach(async () => {
  await teardown();
});

describe('storeItem', () => {
  // 1. Happy path
  test('stores a valid item successfully', async () => {
    const item = { id: '1', name: 'Buy milk', completed: false };
    await expect(storeItem(item)).resolves.toBeUndefined();

    const stored = await getItem('1');
    expect(stored).toEqual(item);
  });

  // 2. Error case
  test('rejects when the database is closed', async () => {
    await teardown(); // force db into a broken state
    const item = { id: '2', name: 'Broken insert', completed: false };

    await expect(storeItem(item)).rejects.toThrow();
  });
});

describe('getItem', () => {
  // 1. Happy path
  test('returns the correct item when it exists', async () => {
    await storeItem({ id: '3', name: 'Walk the dog', completed: true });
    const item = await getItem('3');

    expect(item.name).toBe('Walk the dog');
    expect(item.completed).toBe(true); // covers the 0/1 -> boolean branch
  });

  // 3. Edge / special case
  test('returns undefined when the item does not exist', async () => {
    const item = await getItem('does-not-exist');
    expect(item).toBeUndefined();
  });
});

describe('getItems', () => {
  // 3. Edge / special case
  test('returns an empty array when there are no items', async () => {
    const items = await getItems();
    expect(items).toEqual([]);
  });

  // 1. Happy path
  test('returns all stored items with completed as a boolean', async () => {
    await storeItem({ id: '4', name: 'Read a book', completed: true });
    await storeItem({ id: '5', name: 'Write code', completed: false });

    const items = await getItems();
    expect(items).toHaveLength(2);
    expect(items.every(i => typeof i.completed === 'boolean')).toBe(true);
  });
});
```

This single file demonstrates the pattern we expect everywhere: **happy path, forced error, and at least one boundary/edge condition**, per function that has meaningfully different behaviors.

## 6. What "maximum coverage" does NOT mean

To keep this policy sane and avoid busywork:

- We don't write redundant tests that exercise the exact same branch twice with trivially different input.
- We don't mock things that don't need mocking just to hit a coverage percentage : coverage numbers are a signal, not the goal itself. The goal is **branches genuinely tested**, not a green dashboard.
- Integration/end-to-end tests (e.g. hitting Express routes with `supertest`) complement, but don't replace, unit tests on individual functions both are expected where relevant.

## 7. Running tests

```bash
npm test
```

CI runs this on every push and blocks merges on failure. Coverage reports should be reviewed in the PR, any uncovered branch should be justified or fixed before merge.

## 8. Checklist before opening a PR

- [ ] Every `if`/`else`/`switch`/early-return branch I added has a test that hits it
- [ ] At least one happy-path test
- [ ] At least one test that forces and asserts an error/rejection
- [ ] At least one edge/special-case test, or a note explaining why none applies
- [ ] `npm test` passes locally
