// Serialize the complete read/modify/write request. Use one server per data directory.
let tail: Promise<unknown> = Promise.resolve();

export function exclusive<T>(operation: () => Promise<T>): Promise<T> {
  const result = tail.then(operation, operation);
  tail = result.catch(() => undefined);
  return result;
}

export function assertVersion(expected: unknown, actual: number) {
  if (typeof expected !== "number" || expected !== actual) {
    throw Object.assign(new Error("主机上的记录已更新。已保留本机输入，请载入主机版本后核对修改。"), { status: 409 });
  }
}
