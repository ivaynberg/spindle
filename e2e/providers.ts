import { writeFileSync } from "node:fs";
import { join } from "node:path";

// Executables for disposable test homes. No network or authenticated clients.
export function installProviders(home: string, options: { recordEnvironment?: boolean } = {}) {
  const prelude = `#!/usr/bin/env node
const fs=require("node:fs")
if(${!!options.recordEnvironment}) {
 const short=process.argv.includes("exec")||process.argv.includes("--tools")
 const kind=short?"title":process.cwd().startsWith(__dirname+"/")?"session":"discovery"
 fs.appendFileSync(__dirname+"/seen",[kind,process.env.PROJECT_SAMPLE==="example",process.env.GITHUB_TEST_ONLY===undefined].join(":")+"\\n")
}
const mode=()=>fs.readFileSync(__dirname+"/mode","utf8")
const write=x=>console.log(JSON.stringify(x))
if(process.argv.includes("exec")||process.argv.includes("--tools")){
 let input=""
 process.stdin.on("data",chunk=>input+=chunk).on("end",()=>{
 fs.appendFileSync(__dirname+"/titles",JSON.stringify(input)+"\\n")
 function reply(){
 if(mode()==="hold")return setTimeout(reply,50)
 if(mode()==="invalid")return console.log("invalid")
 write({thread:input.includes("retry test")?"Test payment retries":"Guard Pay clicks",task:"Prevent duplicate orders"})
 }
 reply()
 })
}else require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
 const msg=JSON.parse(line)
`;
  writeFileSync(join(home, "mode"), "ok");
  writeFileSync(
    join(home, "claude"),
    prelude +
      `
 const permission=process.argv[process.argv.indexOf("--permission-mode")+1]
 if(msg.type==="control_request"){
 if(msg.request.subtype==="set_permission_mode"){
 const ok=mode()!=="reject-switch"
 write({type:"control_response",response:{request_id:msg.request_id,subtype:ok?"success":"error"}})
 if(ok)write({type:"assistant",message:{id:"reply",content:[{type:"text",text:"Switched to "+msg.request.mode}]}})
 if(ok)write({type:"result",subtype:"success",result:"Switched to "+msg.request.mode})
 return
 }
 if(mode()==="fail")process.exit(1)
 const models=mode()==="empty"?[]:[{value:"sonnet",displayName:"Sonnet 4.5"}]
 if(mode()==="ok")models.push({value:"opus",displayName:"Opus 4.5"})
 return write({type:"control_response",response:{request_id:msg.request_id,subtype:"success",response:{models,current_permission_mode:mode()==="no-auto"&&permission==="auto"?"default":permission}}})
 }
 const i=process.argv.indexOf("--model")
 const requested=i<0?"sonnet":process.argv[i+1]
 const model=requested.startsWith("claude-")?requested:"claude-"+requested+"-4-5"
 write({type:"system",subtype:"init",session_id:"sample",model,slash_commands:["review","security-review","review","bad command"]})
 if(mode()==="reject-switch")return write({type:"assistant",message:{id:"running",content:[{type:"text",text:"Working in "+permission}]}})
 if(mode()==="show-mode")return write({type:"result",subtype:"success",result:"Resumed in "+permission})
 write({type:"result",subtype:"success",result:(process.argv.includes("--resume")?"Resumed ":"Started ")+requested})
})
`,
    { mode: 0o700 },
  );
  writeFileSync(
    join(home, "codex"),
    prelude +
      `
 const {method,id,params}=msg
 if(method==="initialized"){
 if(mode()==="skills-watch")fs.watchFile(__dirname+"/mode",{interval:50},()=>{if(mode()==="skills-fail")write({method:"skills/changed"});if(mode()==="skills-exit")process.exit(1)})
 return
 }
 if(method==="config/read")return write({id,result:{config:{model:"gpt-5.2"}}})
 if(method==="model/list")return setTimeout(()=>write({id,result:params.cursor?{data:[{model:"gpt-codex",displayName:"GPT Codex"}]}:{data:[{model:"gpt-5.2",displayName:"GPT-5.2"}],nextCursor:"more"}}),mode()==="slow"?450:0)
 if(method==="skills/list"){
 if(mode()==="skills-fail")return write({id,error:{message:"unavailable"}})
 const name=["skills-next","queue"].includes(mode())?"refund-check":"csv-audit"
 return write({id,result:{data:[{cwd:params.cwds[0],skills:[{enabled:true,name,path:"/fixture/SKILL.md"}]}]}})
 }
 if(method==="command/exec")return write({id,result:{exitCode:0}})
 if(method==="thread/compact/start"){
 if(mode()==="compact-fail")return write({id,error:{message:"provider rejected"}})
 const threadId=params.threadId,turnId="manual"
 write({method:"turn/started",params:{threadId,turn:{id:turnId}}})
 write({id,result:{}})
 write({method:"thread/tokenUsage/updated",params:{threadId,turnId,tokenUsage:{last:{totalTokens:190000},modelContextWindow:200000}}})
 write({method:"item/completed",params:{threadId,turnId,item:{id:"manual-item",type:"contextCompaction"}}})
 if(mode()!=="compact-no-usage")write({method:"thread/tokenUsage/updated",params:{threadId,turnId,tokenUsage:{last:{totalTokens:24000},modelContextWindow:200000}}})
 return write({method:"turn/completed",params:{threadId,turn:{id:turnId,status:"completed"}}})
 }
 if(method.startsWith("thread/"))return write({id,result:{model:params.model||"gpt-5.2",thread:{id:"example",turns:[]}}})
 if(method==="turn/steer"){
 fs.appendFileSync(__dirname+"/steers",JSON.stringify(params)+"\\n")
 const race=mode()
 if(race==="reject")return write({id,error:{message:"rejected"}})
 if(race==="early"||race==="late"){
 const reply=()=>write(race==="early"?{id,error:{message:"finished"}}:{id,result:{turnId:"one"}})
 if(race==="late")reply()
 fs.writeFileSync(__dirname+"/mode","ok")
 if(race==="early")setTimeout(reply,150)
 return
 }
 return write({id,result:{turnId:"one"}})
 }
 if(method==="turn/start"){
 fs.appendFileSync(__dirname+"/worktrees",JSON.stringify(fs.readdirSync(process.cwd()).filter(x=>x.includes("--")).sort())+"\\n")
 write({id,result:{turn:{id:"one"}}})
 fs.appendFileSync(__dirname+"/prompts",JSON.stringify(params.input)+"\\n")
 if(mode()==="stubborn"){
 process.on("SIGTERM",()=>{})
 fs.writeFileSync("tax.ts","round(subtotal)")
 fs.writeFileSync(__dirname+"/edit",process.cwd()+"/tax.ts")
 write({method:"item/agentMessage/delta",params:{turnId:"one",itemId:"reply",delta:"Rounding the subtotal"}})
 write({method:"item/started",params:{turnId:"one",item:{id:"cmd",type:"commandExecution",command:"yarn test"}}})
 return setInterval(()=>{},1000)
 }
 function complete(){
 if(["queue","reject","early","late"].includes(mode()))return setTimeout(complete,50)
 if(mode()==="uncertain"){
 write({method:"item/started",params:{turnId:"one",item:{id:"cmd",type:"commandExecution",command:"git commit"}}})
 return setTimeout(()=>process.exit(1),50)
 }
 if(mode()==="interrupt")process.exit(1)
 if(mode()==="context"||mode()==="automatic"){
 const threadId=params.threadId,turnId="one"
 if(mode()==="automatic")write({method:"item/completed",params:{threadId,turnId,item:{id:"auto",type:"contextCompaction"}}})
 write({method:"thread/tokenUsage/updated",params:{threadId,turnId,tokenUsage:{total:{totalTokens:700000},last:{totalTokens:mode()==="automatic"?48000:172000},modelContextWindow:200000}}})
 write({method:"thread/tokenUsage/updated",params:{threadId:"other",turnId,tokenUsage:{last:{totalTokens:1},modelContextWindow:2}}})
 }
 write({method:"item/completed",params:{turnId:"one",item:{type:"agentMessage",id:"answer",text:"Example response"}}})
 return write({method:"turn/completed",params:{turn:{id:"one",status:"completed"}}})
 }
 return complete()
 }
 write({id,result:{}})
})
`,
    { mode: 0o700 },
  );
}
