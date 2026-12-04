/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: browser-service/gateway.mjs
Movements: Route authenticated browser traffic to private session endpoints.
Purpose: Transport interactive Chromium display and input.
Does NOT: Issue credentials, terminate public TLS, or expose Docker.
*/
import httpProxy from "http-proxy";

export function createGateway({sessions, authenticate, browserOrigin}) {
  const proxy = httpProxy.createProxyServer({ws:true, changeOrigin:true, secure:false});
  function authorize(req) {
    if (req.headers.origin && req.headers.origin !== browserOrigin)
      throw new Error("Invalid origin");
    const identity = authenticate(req);
    if (!identity || !/^[a-f0-9]{64}$/.test(identity.sessionId))
      throw new Error("Invalid session");
    const instance = sessions.access(identity.uidl, identity.sessionId);
    delete req.headers.cookie;
    delete req.headers.authorization;
    delete req.headers["proxy-authorization"];
    req.headers.authorization = instance.authorization;
    return instance;
  }
  function web(req,res) {
    try {
      const instance = authorize(req);
      proxy.web(req,res,{target:instance.endpoint},() => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
    } catch {
      res.writeHead(403,{"Cache-Control":"no-store"});
      res.end("Browser session unavailable");
    }
  }
  function upgrade(req,socket,head) {
    try {
      if (req.headers.origin !== browserOrigin) throw new Error("Invalid WebSocket origin");
      const instance = authorize(req);
      proxy.ws(req,socket,head,{target:instance.endpoint},()=>socket.destroy());
    } catch {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    }
  }
  proxy.on("proxyRes", response => {
    delete response.headers["set-cookie"];
    response.headers["cache-control"] = "no-store";
  });
  return Object.freeze({web,upgrade});
}
