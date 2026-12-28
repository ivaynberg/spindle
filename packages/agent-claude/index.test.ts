import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { claude, resolvesAlias } from "./index";

test.each(["existing", "missing"])("Claude session %s", async (providerId) => {
  const cwd = mkdtempSync(join(tmpdir(), "claude-test-"));
  const command = join(cwd, "fake");
  writeFileSync(
    command,
    `#!/usr/bin/env node
const verify = text => {
 for (const phrase of ["spindle repo furnish OWNER/REPO", "git clone", "Spindle CLI reference", "spindle docs list", "git push spindle HEAD"]) {
   if (!text?.includes(phrase)) throw Error("Missing instruction: "+phrase)
 }
}
verify(process.argv[process.argv.indexOf("--append-system-prompt")+1])
const write=x=>console.log(JSON.stringify(x))
require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
 if(process.argv.includes("missing"))return write({type:"result",is_error:true,result:"No conversation found"})
 const msg=JSON.parse(line)
 if(msg.type==="control_request")return write({type:"control_response",response:{request_id:msg.request_id,subtype:"success",response:{current_permission_mode:process.argv[process.argv.indexOf("--permission-mode")+1]}}})
 const text=msg.message.content
 write({type:"system",subtype:"init",session_id:"existing",model:"fixed"})
 const tool={type:"tool_use",id:"read",name:"Read"}
 write({type:"stream_event",event:{content_block:tool}})
 write({type:"assistant",message:{id:"a",content:[tool]}})
 write({type:"user",message:{content:[{type:"tool_result",tool_use_id:"read",content:"ok"}]}})
 write({type:"stream_event",event:{message:{id:"reply"}}})
 write({type:"stream_event",event:{delta:{type:"text_delta",text}}})
 write({type:"assistant",message:{id:"reply",content:[{type:"text",text}]}})
 write({type:"result",subtype:"success",result:text})
})
`,
    { mode: 0o700 },
  );
  const agent = claude(cwd, command);
  const emit = vi.fn(),
    identify = vi.fn();
  try {
    await agent.run({
      cwd,
      model: "fixed",
      mode: "plan",
      prompt: "prompt",
      restored: "history",
      partial: "",
      providerId,
      identify,
      emit,
    });
    expect(identify).toHaveBeenCalledWith("existing", "fixed");
    expect(emit.mock.calls.map(([e]) => e)).toMatchObject([
      { kind: "turnReady" },
      { kind: "toolStart", callId: "read", category: "read" },
      { kind: "toolEnd", callId: "read", result: "ok", outcome: "succeeded" },
      { kind: "delta", messageId: "reply", text: providerId === "missing" ? "history" : "prompt" },
    ]);
  } finally {
    agent.close();
    rmSync(cwd, { recursive: true, force: true });
  }
});
test("only matching family aliases can resolve to a versioned Claude model", () => {
  expect(resolvesAlias("opus", "claude-opus-4-5")).toBe(true);
  expect(resolvesAlias("opus", "claude-sonnet-4-5")).toBe(false);
  expect(resolvesAlias("opus[1m]", "claude-opus-4-5")).toBe(false);
  expect(resolvesAlias("claude-opus-4-5", "claude-opus-4-6")).toBe(false);
});

test("closing a thread cancels an unfinished discovery process", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "claude-lookup-"));
  const file = join(cwd, "hold");
  writeFileSync(file, "#!/usr/bin/env node\nprocess.stdin.resume()\nsetInterval(()=>{},1000)", {
    mode: 0o700,
  });
  const agent = claude(cwd, file);
  try {
    const lookup = expect(agent.commands()).rejects.toThrow();
    await agent.close();
    await lookup;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("Claude uses the last main message, observes boundaries and gates manual compaction", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "claude-context-"));
  const command = join(cwd, "fake");
  writeFileSync(
    command,
    `#!/usr/bin/env node
const write=x=>console.log(JSON.stringify(x))
require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
 const text=JSON.parse(line).message.content
 write({type:"system",subtype:"init",session_id:"existing",model:"fixed",slash_commands:text==="unsupported"?[]:["compact"]})
 write({type:"system",subtype:"compact_boundary"})
 write({type:"assistant",message:{model:"fixed",content:[],usage:{input_tokens:4,cache_read_input_tokens:10,cache_creation_input_tokens:5,output_tokens:1}}})
 if(text==="no report")write({type:"assistant",message:{id:"last",content:[]}})
 write({type:"assistant",parent_tool_use_id:"tool",message:{model:"fixed",content:[],usage:{input_tokens:999,output_tokens:100}}})
 write({type:"result",subtype:"success",modelUsage:{fixed:{contextWindow:200}},usage:{input_tokens:500}})
})
`,
    { mode: 0o700 },
  );
  const agent = claude(cwd, command);
  const emit = vi.fn();
  const run = (prompt: string, providerId = "existing") =>
    agent.run({
      cwd,
      providerId,
      model: "fixed",
      prompt,
      restored: "history",
      partial: "",
      compact: prompt === "/compact",
      identify: vi.fn(),
      emit,
    });
  try {
    await run("hello");
    expect(emit).toHaveBeenCalledWith({ kind: "compacted", manual: false });
    expect(emit).toHaveBeenCalledWith({ kind: "usage", used: 20, limit: 200 });
    await run("/compact");
    expect(emit).toHaveBeenCalledWith({ kind: "compacted", manual: true });
    emit.mockClear();
    await expect(run("/compact", "different")).rejects.toThrow("Session changed");
    expect(emit).not.toHaveBeenCalled();
    await run("no report");
    expect(emit).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "usage" }));
    await run("unsupported");
    await expect(run("/compact")).rejects.toThrow("unavailable");
  } finally {
    await agent.close();
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("Claude confirms the requested mode before sending any prompt", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "claude-modes-"));
  const command = join(cwd, "fake");
  writeFileSync(
    command,
    `#!/usr/bin/env node
const mode=process.argv[process.argv.indexOf("--permission-mode")+1]
const write=x=>console.log(JSON.stringify(x))
require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
 const msg=JSON.parse(line)
 if(msg.type==="control_request")return write({type:"control_response",response:{request_id:msg.request_id,subtype:"success",response:{current_permission_mode:"default"}}})
 if(mode!=="manual")require("node:fs").writeFileSync("unexpected","sent")
 write({type:"system",subtype:"init",session_id:"saved",model:"fixed"})
 write({type:"result",subtype:"success",result:"ok"})
})
`,
    { mode: 0o700 },
  );
  const agent = claude(cwd, command);
  const turn = {
    cwd,
    model: "fixed",
    prompt: "test",
    restored: "test",
    partial: "",
    emit: vi.fn(),
    identify: vi.fn(),
  };
  try {
    await expect(agent.run({ ...turn, mode: "auto" })).rejects.toThrow("mode unavailable");
    expect(existsSync(join(cwd, "unexpected"))).toBe(false);
    await agent.run({ ...turn, mode: "manual" });
    expect(turn.identify).toHaveBeenCalledWith("saved", "fixed");
    expect(resolvesAlias("fable", "claude-fable-5-2")).toBe(true);
  } finally {
    await agent.close();
    rmSync(cwd, { recursive: true, force: true });
  }
});
