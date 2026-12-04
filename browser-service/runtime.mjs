/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: browser-service/runtime.mjs
Purpose: Run individual browser sessions with private endpoints and encrypted profile storage.
*/
import Docker from "dockerode";
import {randomBytes} from "node:crypto";
import https from "node:https";
import {setTimeout as delay} from "node:timers/promises";
import {prepareProfileDirectory} from "./profile-storage.mjs";

export function createRuntime(config, docker = new Docker({socketPath: "/var/run/docker.sock"})) {
  async function stop(instance) {
    try {
      await docker.getContainer(instance.containerId).remove({force:true,v:false});
    } catch (error) {
      if (error.statusCode !== 404) throw error;
    }
  }
  async function start(profile, sessionId, url) {
    if (!/^[a-f0-9]{64}$/.test(sessionId) ||
        !/^cc-browser-profile-[a-f0-9]{64}$/.test(profile.volume))
      throw new Error("Invalid runtime identifiers");
    const profileDirectory = await prepareProfileDirectory(profile.volume, docker);
    const password = randomBytes(32).toString("hex");
    const username = "browser";
    const env = ["PUID=1000", "PGID=1000", "CUSTOM_USER=" + username, "PASSWORD=" + password];
    if (url) env.push("CHROME_CLI=" + url);
    const container = await docker.createContainer({
      name:"cc-browser-" + sessionId,
      Image:config.browserImage,
      Labels:{"cc.browser.managed":"true","cc.browser.session":sessionId},
      Env:env,
      ExposedPorts:{"3001/tcp":{}},
      HostConfig:{
        PortBindings:{"3001/tcp":[{HostIp:"127.0.0.1",HostPort:""}]},
        Mounts:[{Type:"bind", Source:profileDirectory, Target:"/config", ReadOnly:false}],
        Memory:config.memoryBytes,
        NanoCpus:config.nanoCpus,
        ShmSize:1073741824,
        PidsLimit:512,
        SecurityOpt:["no-new-privileges:true"],
        RestartPolicy:{Name:"no"}
      }
    });
    try {
      await container.start();
      const info = await container.inspect();
      const binding = info.NetworkSettings.Ports["3001/tcp"]?.[0];
      if (!binding || binding.HostIp !== "127.0.0.1" || !/^\d+$/.test(binding.HostPort))
        throw new Error("Private browser endpoint unavailable");
      const endpoint = "https://127.0.0.1:" + binding.HostPort;
      const authorization = "Basic " + Buffer.from(username+":"+password).toString("base64");
      for (let attempt=0; attempt<60; attempt++) {
        const ready = await new Promise(resolve => {
          const request = https.get(endpoint, {rejectUnauthorized:false, headers:{Authorization:authorization},timeout:1000}, response => {
            response.resume();
            resolve(response.statusCode >= 200 && response.statusCode < 400);
          });
          request.on("error",()=>resolve(false));
          request.on("timeout",()=>request.destroy());
        });
        if (ready) return Object.freeze({containerId:container.id, endpoint, authorization});
        await delay(1000);
      }
      throw new Error("Browser startup timed out");
    } catch (error) {
      await stop({containerId:container.id});
      throw error;
    }
  }
  return Object.freeze({start,stop});
}
