import {test} from "node:test";
import assert from "node:assert/strict";
import {safePath,validateChanges,githubAgent} from "../src/github.js";
import {previewResponse} from "../src/preview.js";
test("rejects unsafe paths, secrets and workflow edits",()=>{for(const p of ["../x.js",".github/workflows/test.yml",".env","config/credentials.json","x\\y.js","node_modules/a.js"])assert.equal(safePath(p),false);assert.equal(safePath("src/app.js"),true);});
test("changes must be complete, unique and read existing files",()=>{const files=new Map([["app.js",{read:false}]]);assert.throws(()=>validateChanges([{path:"app.js",content:"x"}],files));assert.throws(()=>validateChanges([{path:"x.js",content:"x"},{path:"x.js",content:"y"}],files));assert.equal(validateChanges([{path:"new.js",content:"export {}"}],files)[0].before,null);});
test("public request cannot reach github without authorization",async()=>{const res=await githubAgent(new Request("https://x.example/api/github/repos",{method:"POST",headers:{Origin:"https://x.example","Content-Type":"application/json"},body:"{}"}),{});assert.equal(res.status,401);});
test("preview is opaque and blocks network connections",()=>{const res=previewResponse(new Request("https://x.example/api/preview"));const csp=res.headers.get("Content-Security-Policy");assert.match(csp,/sandbox allow-scripts;/);assert.match(csp,/connect-src 'none'/);assert.doesNotMatch(csp,/allow-same-origin/);});
