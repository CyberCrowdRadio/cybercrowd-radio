import assert from "node:assert/strict";
import {mkdtempSync, realpathSync, rmSync, symlinkSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {assertProfileMount} from "./profile-storage.mjs";

test("profile admission requires the exact LUKS2 mount", () => {
  const path = realpathSync(mkdtempSync(join(tmpdir(), "cc-profile-mount-")));
  const encrypted = () => "CRYPT-LUKS2-" + "a".repeat(32) + "-cc-browser";
  const failure = /dedicated LUKS2 filesystem/;
  const entry = {target: path, fsroot: "/", "maj:min": "253:1"};
  try {
    assert.doesNotThrow(() => assertProfileMount(path, () => entry, device => {
      assert.equal(device, "253:1");
      return encrypted();
    }));
    assert.throws(() => assertProfileMount(path, () => ({...entry, target: "/"}), encrypted), failure);
    assert.throws(() => assertProfileMount(path, () => ({...entry, fsroot: "/other"}), encrypted), failure);
    assert.throws(() => assertProfileMount(path, () => entry, () => "LVM-unencrypted"), failure);
    assert.throws(() => assertProfileMount(path, () => entry, () => {throw Error("Device missing");}), failure);
    const link = join(path, "symbolic-link");
    symlinkSync(path, link);
    assert.throws(() => assertProfileMount(link, () => ({...entry, target: link}), encrypted), failure);
  } finally {
    rmSync(path, {recursive: true, force: true});
  }
});
