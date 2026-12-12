const $=id=>document.getElementById(id);
let token="",proposal=null,busy=false;
const status=t=>{$("gh-status").textContent=t;};
function clear(){proposal=null;$("gh-review").replaceChildren();$("gh-commit").hidden=true;}
function sync(){const connected=!!token;$("gh-connect").disabled=busy;$("gh-disconnect").disabled=busy||!connected;$("gh-repo").disabled=busy||!connected;$("gh-plan").disabled=busy||!connected||!$("gh-repo").value;$("gh-commit").disabled=busy||!proposal?.changes?.length;$("gh-task").disabled=busy;}
async function call(path,data){const res=await fetch("/api/github/"+path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(data)});const result=await res.json();if(!res.ok)throw Error(result.error||"Αποτυχία σύνδεσης");return result;}
async function run(fn){if(busy)return;busy=true;sync();try{await fn();}catch(e){status(e.message||"Αποτυχία.");}finally{busy=false;sync();}}
function node(tag,text){const e=document.createElement(tag);e.textContent=text;return e;}
$("open-agent").onclick=()=>$("agent-dialog").showModal();
$("agent-close").onclick=()=>$("agent-dialog").close();
$("gh-connect").onclick=()=>run(async()=>{
  token=$("gh-token").value.trim();$("gh-token").value="";clear();$("gh-repo").replaceChildren();status("Σύνδεση στο GitHub…");
  try{const r=await call("repos",{});for(const repo of r.repos){const o=node("option",repo.name+(repo.write?"":" (ανάγνωση)"));o.value=repo.name;$("gh-repo").append(o);}status("Συνδέθηκε: "+r.login+" · "+r.repos.length+" repositories");}catch(e){token="";throw e;}
});
$("gh-disconnect").onclick=()=>{token="";clear();$("gh-repo").replaceChildren();$("gh-token").value="";status("Αποσυνδέθηκε.");sync();};
$("gh-repo").onchange=()=>{clear();sync();};
$("gh-task").oninput=()=>{if(proposal)clear();sync();};
$("gh-plan").onclick=()=>run(async()=>{
  clear();status("Διαβάζω το repository και αναλύω τα σχετικά αρχεία…");
  const p=await call("plan",{repo:$("gh-repo").value,task:$("gh-task").value});
  proposal=p;const review=$("gh-review");review.append(node("h3","Προτεινόμενες αλλαγές"),node("p",p.summary),node("p","Αρχεία που διαβάστηκαν: "+(p.readFiles.join(", ")||"κανένα")),node("p","Branch: "+p.branch+" · "+p.message));
  for(const c of p.changes){const details=node("details","");details.append(node("summary",c.path+(c.before===null?" (νέο)":" (αλλαγή)")));if(c.before!==null)details.append(node("h4","Πριν"),node("pre",c.before));details.append(node("h4","Μετά"),node("pre",c.content));review.append(details);}
  $("gh-commit").hidden=!p.changes.length;status(p.changes.length?"Έλεγξε τις αλλαγές πριν κάνεις commit.":"Δεν προτάθηκαν αλλαγές.");
});
$("gh-commit").onclick=()=>run(async()=>{
  if(!proposal||!confirm("Commit "+proposal.changes.length+" αρχείων στο "+proposal.repo+" / "+proposal.branch+";"))return;
  status("Δημιουργία commit…");
  const result=await call("commit",{repo:proposal.repo,head:proposal.head,branch:proposal.branch,message:proposal.message||"Update from FlameX",changes:proposal.changes.map(({path,content})=>({path,content})),approved:true});
  clear();status("Το commit ολοκληρώθηκε: "+result.sha.slice(0,8));const link=node("a","Άνοιγμα commit στο GitHub");link.href=result.url;link.target="_blank";link.rel="noopener noreferrer";$("gh-review").append(link);
});
sync();
