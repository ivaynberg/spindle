import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { openStore } from "@spindle/conversation-store";
import { expect, test, vi } from "vitest";
import { serve } from "./index";

test("an acknowledged idle request keeps a racing send until confirmed completion", async () => {
  const home = mkdtempSync("/tmp/idle-");
  const path = `${home}/db`;
  writeFileSync(
    `${home}/codex`,
    `#!/usr/bin/env node
const fs=require("node:fs"),write=x=>console.log(JSON.stringify(x))
require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
 const {method,id,params}=JSON.parse(line)
 if(method==="initialized")return
 if(method==="skills/list")return write({id,result:{data:[{cwd:params.cwds[0],skills:[]}]}})
 if(method==="thread/resume")return write({id,result:{model:"fixed",thread:{id:"sample",turns:[]}}})
 if(method==="thread/compact/start"){
 const threadId="sample",turnId="idle"
 write({id,result:{}})
 write({method:"turn/started",params:{threadId,turn:{id:turnId}}})
 write({method:"item/completed",params:{threadId,turnId,item:{type:"contextCompaction"}}})
 fs.appendFileSync(__dirname+"/ack","1")
 const wait=setInterval(()=>{
 if(!fs.existsSync(__dirname+"/release"))return
 clearInterval(wait)
 write({method:"turn/completed",params:{threadId,turn:{id:turnId,status:"completed"}}})
 },20)
 return
 }
 if(method==="turn/start"){
 fs.appendFileSync(__dirname+"/sent",JSON.stringify(params.input))
 write({id,result:{turn:{id:"next"}}})
 return write({method:"turn/completed",params:{turn:{id:"next",status:"completed"}}})
 }
 write({id,result:{exitCode:0}})
})
`,
    { mode: 0o700 },
  );
  vi.stubEnv("PATH", `${home}:${dirname(process.execPath)}:/usr/bin:/bin`);
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  const s = openStore(path);
  const id = s.begin("Original question", undefined, "codex");
  s.identify(id, "sample", "fixed");
  s.append(id, { kind: "usage", used: 90, limit: 100 });
  s.append(id, { kind: "done", summary: "Original reply" });
  s.idle.update({ enabled: true, revision: 0 });
  s.close();
  vi.setSystemTime(Date.now() + 15 * 60000);
  const ready = Promise.withResolvers<string>();
  const stop = serve(path, home, 16367, ready.resolve);
  try {
    const url = new URL(await ready.promise);
    const { bearer } = await (
      await fetch(`${url.origin}/login`, {
        method: "POST",
        headers: { Origin: url.origin, Authorization: `Bearer ${url.hash.slice(1)}` },
      })
    ).json();
    const headers = { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" };
    async function history() {
      const res = await fetch(
        `${url.origin}/api/history?input=${encodeURIComponent(JSON.stringify({ id, after: 0 }))}`,
        { headers },
      );
      return (await res.json()).result.data.map(
        (e: { activity: { kind: string } }) => e.activity.kind,
      );
    }
    vi.advanceTimersByTime(60000);
    await vi.waitFor(() => expect(existsSync(`${home}/ack`)).toBe(true), { timeout: 4000 });
    const response = await fetch(`${url.origin}/api/send`, {
      method: "POST",
      headers,
      body: JSON.stringify({ id, text: "Next question" }),
    });
    expect(response.status).toBe(200);
    expect(await history()).not.toContain("compacted");
    expect(existsSync(`${home}/sent`)).toBe(false);
    writeFileSync(`${home}/release`, "");
    await vi.waitFor(
      async () =>
        expect((await history()).filter((kind: string) => kind === "done")).toHaveLength(3),
      { timeout: 4000 },
    );
    expect(readFileSync(`${home}/sent`, "utf8").match(/Next question/g)).toHaveLength(1);
    expect(readFileSync(`${home}/ack`, "utf8")).toBe("1");
  } finally {
    stop();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    rmSync(home, { recursive: true, force: true });
  }
});
