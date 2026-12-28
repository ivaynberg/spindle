import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { codex } from "./index";

test.each(["missing", "existing", "completed", "denied", "unconfirmed"])(
  "Codex session %s",
  async (providerId) => {
    const cwd = mkdtempSync(join(tmpdir(), "codex-test-"));
    const command = join(cwd, "fake");
    writeFileSync(
      command,
      `#!/usr/bin/env node
const verify = text => {
 for (const phrase of ["spindle repo furnish OWNER/REPO", "git clone", "Spindle CLI reference", "spindle docs list", "git push spindle HEAD"]) {
   if (!text?.includes(phrase)) throw Error("Missing instruction: "+phrase)
 }
}
const write=x=>console.log(JSON.stringify(x))
require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
 const {id,method,params}=JSON.parse(line)
 if(method==="initialize")return write({id,result:{}})
 if(method==="skills/list")return write({id,result:{data:[{cwd:params.cwds[0],skills:[]}]}})
 if(method==="command/exec")return write({id,result:{exitCode:0}})
if(method==="initialized")return
 if(method==="thread/resume"||method==="thread/start")verify(params.developerInstructions)
 if(method==="thread/resume"&&["missing","denied"].includes(params.threadId))return write({id,error:{message:params.threadId==="missing"?"no rollout found":"denied"}})
 if(method.startsWith("thread/"))return write({id,result:{model:"fixed",thread:{id:params.threadId||"new",turns:[{id:"old",status:"completed",items:[{type:"agentMessage",text:"finished"}]}]}}})
 if(params.threadId==="existing")write({method:"item/agentMessage/delta",params:{turnId:"next",delta:"early"}})
 write({id,result:{turn:{id:"next"}}})
 const item={id:"cmd",type:"commandExecution",command:"yarn test"}
 write({method:"item/reasoning/summaryTextDelta",params:{turnId:"next",itemId:"summary",delta:"Checking tests"}})
 write({method:"item/completed",params:{turnId:"next",item:{type:"reasoning",id:"summary",summary:["Checking tests"],content:["private"]}}})
 write({method:"item/started",params:{turnId:"next",item}})
 write({method:"item/completed",params:{turnId:"next",item:{...item,status:"completed",aggregatedOutput:"ok"}}})
 write({method:"item/agentMessage/delta",params:{turnId:"next",itemId:"answer",delta:params.input[0].text}})
 write({method:"item/completed",params:{turnId:"next",item:{type:"agentMessage",id:"answer",text:params.input[0].text}}})
 write({method:"turn/completed",params:{turn:{id:"next",status:"completed"}}})
})
`,
      { mode: 0o700 },
    );
    const agent = codex(cwd, command);
    const emit = vi.fn();
    try {
      const result = agent.run({
        cwd,
        model: "fixed",
        prompt: "prompt",
        restored: "history",
        partial: providerId === "completed" ? "fin" : "",
        dispatched: providerId === "unconfirmed" || providerId === "completed",
        turnId:
          providerId === "completed" ? "old" : providerId === "unconfirmed" ? "unknown" : undefined,
        providerId,
        identify: vi.fn(),
        emit,
      });
      if (providerId === "unconfirmed") {
        await expect(result).rejects.toThrow("confirmation");
        expect(emit).not.toHaveBeenCalled();
        return;
      }
      if (providerId === "denied") {
        await expect(result).rejects.toThrow("denied");
        return;
      }
      await result;
      const events = emit.mock.calls.map(([e]) => e);
      if (providerId === "completed") {
        expect(events).toEqual([{ kind: "delta", text: "ished" }]);
        return;
      }
      expect(events.filter((e) => e.kind === "delta").map((e) => e.text)).toEqual(
        providerId === "existing" ? ["early", "prompt"] : ["history"],
      );
      expect(events.filter((e) => e.kind !== "delta")).toMatchObject([
        { kind: "turnReady" },
        { kind: "summaryDelta", text: "Checking tests" },
        { kind: "toolStart", callId: "cmd", target: "yarn test" },
        { kind: "toolEnd", callId: "cmd", outcome: "succeeded", result: "ok" },
        { kind: "messageEnd", messageId: "answer" },
      ]);
    } finally {
      agent.close();
      rmSync(cwd, { recursive: true, force: true });
    }
  },
);

test("manual compaction requires a saved session and a confirmed provider boundary on recovery", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "compact-"));
  const command = join(cwd, "fake");
  writeFileSync(
    command,
    `#!/usr/bin/env node
const write=x=>console.log(JSON.stringify(x))
require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
 const {id,method,params}=JSON.parse(line)
 if(method==="initialized")return
 if(method==="command/exec")return write({id,result:{exitCode:0}})
 if(method==="thread/resume"){
 const items=params.threadId==="confirmed"?[{type:"contextCompaction",id:"boundary"}]:[]
 return write({id,result:{model:"fixed",thread:{id:params.threadId==="mismatch"?"other":params.threadId,turns:[{id:"old",status:"completed",items}]}}})
 }
 write({id,result:{}})
})
`,
    { mode: 0o700 },
  );
  try {
    for (const providerId of [undefined, "unknown", "mismatch", "confirmed"]) {
      const agent = codex(cwd, command),
        emit = vi.fn();
      try {
        const pending = agent.run({
          cwd,
          providerId,
          turnId: "old",
          dispatched: true,
          compact: true,
          compacted: 1,
          partial: "",
          model: "fixed",
          prompt: "/compact",
          restored: "",
          identify: vi.fn(),
          emit,
        });
        if (providerId === "confirmed") await pending;
        else if (providerId === "mismatch")
          await expect(pending).rejects.toThrow("Session changed");
        else await expect(pending).rejects.toThrow(/session|Unconfirmed/);
        expect(emit).not.toHaveBeenCalled();
      } finally {
        await agent.close();
      }
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
