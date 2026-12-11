import fs from "node:fs/promises";
import { constants } from "node:fs";
import { randomUUID } from "node:crypto";

type FileOperations = Pick<typeof fs, "rename" | "copyFile" | "open" | "unlink">;

/** Archive an OS-temp upload even when the attachment directory is a Docker volume. */
export async function moveUploadedFile(source: string, destination: string, io: FileOperations = fs) {
  try {
    await io.rename(source, destination);
    return;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
  }

  // Publish only a complete file. The staging file and destination share a filesystem.
  const staging = `${destination}.${randomUUID()}.upload`;
  let copied = false;
  try {
    await io.copyFile(source, staging, constants.COPYFILE_EXCL);
    copied = true;
    const handle = await io.open(staging, "r+");
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
    await io.rename(staging, destination);
  } catch (error) {
    // copyFile can fail after creating a partial file; never remove an EEXIST collision.
    if (copied || (error as NodeJS.ErrnoException).code !== "EEXIST") {
      await io.unlink(staging).catch(() => undefined);
    }
    throw error;
  }

  // The complete attachment is already published; a temp cleanup failure must not
  // turn a successful upload into a 500 response and leave it without a DB index.
  await io.unlink(source).catch((error: NodeJS.ErrnoException) => {
    console.warn("Uploaded attachment archived; temporary file cleanup failed:", error.code);
  });
}
