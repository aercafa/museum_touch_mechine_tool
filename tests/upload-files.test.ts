import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { moveUploadedFile } from "../app/server/src/uploadFiles.js";

type FileOperations = NonNullable<Parameters<typeof moveUploadedFile>[2]>;
const failure = (code: string) => Object.assign(new Error(code), { code });

async function fixture(t: TestContext) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "museum-upload-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, "incoming");
  const destination = path.join(root, "archive", "picture.png");
  const bytes = Buffer.from([0, 1, 2, 255, 128, 10]);
  await fs.mkdir(path.dirname(destination));
  await fs.writeFile(source, bytes);
  const crossDevice: FileOperations = {
    ...fs,
    rename: async (from, to) => {
      if (from === source) throw failure("EXDEV");
      await fs.rename(from, to);
    }
  };
  const unchanged = async () => {
    assert.deepEqual(await fs.readFile(source), bytes);
    assert.deepEqual(await fs.readdir(path.dirname(destination)), []);
  };
  return { root, source, destination, bytes, crossDevice, unchanged };
}

test("same-filesystem uploads use rename without copying", async (t) => {
  const f = await fixture(t);
  await moveUploadedFile(f.source, f.destination, { ...fs, copyFile: async () => { throw new Error("copy must not run"); } });
  assert.deepEqual(await fs.readFile(f.destination), f.bytes);
  await assert.rejects(fs.access(f.source));
});

test("EXDEV uploads copy complete bytes, publish in the destination filesystem and remove OS temp", async (t) => {
  const f = await fixture(t);
  await moveUploadedFile(f.source, f.destination, f.crossDevice);
  assert.deepEqual(await fs.readFile(f.destination), f.bytes);
  assert.deepEqual(await fs.readdir(path.dirname(f.destination)), ["picture.png"]);
  await assert.rejects(fs.access(f.source));
});

test("rename errors other than EXDEV are preserved without attempting a copy", async (t) => {
  const f = await fixture(t);
  const error = failure("EACCES");
  await assert.rejects(moveUploadedFile(f.source, f.destination, {
    ...fs,
    rename: async () => { throw error; },
    copyFile: async () => { assert.fail("copy must not bypass permissions"); }
  }), (caught) => caught === error);
  await f.unchanged();
});

test("failed cross-device copies remove partial staging files and retain the original upload", async (t) => {
  const f = await fixture(t);
  const error = failure("ENOSPC");
  await assert.rejects(moveUploadedFile(f.source, f.destination, {
    ...f.crossDevice,
    copyFile: async (_from, to) => { await fs.writeFile(to, "partial"); throw error; }
  }), (caught) => caught === error);
  await f.unchanged();
});

test("failed syncs do not publish incomplete attachments", async (t) => {
  const f = await fixture(t);
  const error = failure("EIO");
  await assert.rejects(moveUploadedFile(f.source, f.destination, {
    ...f.crossDevice,
    open: async (...args) => {
      const handle = await fs.open(...args);
      handle.sync = async () => { throw error; };
      return handle;
    }
  }), (caught) => caught === error);
  await f.unchanged();
});

test("failed destination publishing removes staging and retains the source", async (t) => {
  const f = await fixture(t);
  const error = failure("EPERM");
  await assert.rejects(moveUploadedFile(f.source, f.destination, {
    ...f.crossDevice,
    rename: async (from) => { throw from === f.source ? failure("EXDEV") : error; }
  }), (caught) => caught === error);
  await f.unchanged();
});

test("temp cleanup failures after publication do not report a successful upload as failed", async (t) => {
  const f = await fixture(t);
  const warning = t.mock.method(console, "warn", () => undefined);
  await moveUploadedFile(f.source, f.destination, {
    ...f.crossDevice,
    unlink: async (file) => { if (file === f.source) throw failure("EPERM"); await fs.unlink(file); }
  });
  assert.deepEqual(await fs.readFile(f.destination), f.bytes);
  assert.deepEqual(await fs.readFile(f.source), f.bytes);
  assert.equal(warning.mock.calls.length, 1);
});
