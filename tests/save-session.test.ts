import assert from "node:assert/strict";
import { test } from "node:test";
import { SaveSession } from "../app/client/src/utils/saveSession.js";

test("save serializes in-flight edits and close flush submits latest content", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const writes: Array<{ text: string; version: number }> = [];
  const session = new SaveSession({ text: "old" }, 1, async (value, version) => {
    writes.push({ text: value.text, version });
    if (version === 1) await gate;
    return version + 1;
  });
  session.setValue({ text: "first" });
  const saving = session.flush();
  session.setValue({ text: "latest" });
  const close = session.flush(true);
  release();
  await Promise.all([saving, close]);
  assert.deepEqual(writes, [{ text: "first", version: 1 }, { text: "latest", version: 2 }]);
  assert.equal(session.snapshot().dirty, false);
});

test("polling never replaces unsaved input or rebases its expected version", async () => {
  let expected = 0;
  const session = new SaveSession({ text: "old" }, 1, async (_value, version) => { expected = version; return version + 1; });
  session.setValue({ text: "local" });
  session.acceptRemote({ text: "other computer" }, 2);
  assert.equal(session.snapshot().value.text, "local");
  await session.flush();
  assert.equal(expected, 1);
});

test("offline retry preserves edits; conflict requires explicit reload", async () => {
  let fail = true;
  const session = new SaveSession({ text: "old" }, 1, async () => {
    if (fail) throw new Error("offline");
    return 2;
  });
  session.setValue({ text: "local" });
  await assert.rejects(session.flush());
  assert.equal(session.snapshot().value.text, "local");
  assert.equal(session.snapshot().dirty, true);
  fail = false;
  await session.flush();
  assert.equal(session.snapshot().status, "saved");
  session.save = async () => { throw Object.assign(new Error("conflict"), { status: 409 }); };
  session.setValue({ text: "conflicting input" });
  await assert.rejects(session.flush());
  assert.equal(session.snapshot().status, "conflict");
  session.acceptRemote({ text: "remote" }, 3);
  assert.equal(session.snapshot().value.text, "conflicting input");
  session.reload({ text: "remote" }, 3);
  assert.equal(session.snapshot().dirty, false);
});
