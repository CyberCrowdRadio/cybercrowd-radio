import {execFileSync} from "node:child_process";
import {lstatSync, mkdirSync, readFileSync, realpathSync} from "node:fs";
import {join} from "node:path";

export const profileRoot = "/var/lib/cc-browser/profiles";

function readMount(path) {
  const output = execFileSync("/usr/bin/findmnt", [
    "--kernel", "--json", "--target", path, "--output", "TARGET,MAJ:MIN,FSROOT"
  ], {encoding: "utf8", timeout: 2000});
  return JSON.parse(output).filesystems?.[0];
}

function readDeviceUuid(device) {
  return readFileSync(`/sys/dev/block/${device}/dm/uuid`, "utf8").trim();
}

export function assertProfileMount(path, mount = readMount, deviceUuid = readDeviceUuid) {
  try {
    const entry = mount(path);
    const device = entry?.["maj:min"];
    if (entry?.target === path && entry.fsroot === "/" && /^\d+:\d+$/.test(device) &&
        /^CRYPT-LUKS2-[a-f\d]{32}-/i.test(deviceUuid(device)) &&
        realpathSync(path) === path && lstatSync(path).isDirectory()) return;
  } catch {
    // The gateway can reopen profiles once the encrypted filesystem is available.
  }
  throw new Error("Browser profiles require a dedicated LUKS2 filesystem mounted at " + path);
}

export async function prepareProfileDirectory(volume, docker) {
  if (!/^cc-browser-profile-[a-f0-9]{64}$/.test(volume)) throw Error("Invalid profile identifier");
  assertProfileMount(profileRoot);
  const path = join(profileRoot, volume);
  if (!lstatSync(path, {throwIfNoEntry: false})) {
    const legacyVolume = await docker.getVolume(volume).inspect().catch(error => {
      if (error.statusCode !== 404) throw error;
      return null;
    });
    if (legacyVolume) throw new Error("Existing browser profile needs migration to encrypted storage");
    assertProfileMount(profileRoot);
    try {
      mkdirSync(path, {mode: 0o700});
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  assertProfileMount(profileRoot);
  const directory = lstatSync(path);
  if (!directory.isDirectory() || directory.dev !== lstatSync(profileRoot).dev)
    throw new Error("Invalid encrypted browser profile directory");
  return path;
}
