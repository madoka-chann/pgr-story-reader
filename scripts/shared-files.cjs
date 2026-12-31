// Every file that goes into the repository.
const fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,"..");

// The commit check and the release run on a copy of the shared files. Git ignores or does not know that folder and would
// name nothing in it, so there every file counts.
function sharedFiles(){
  let top;
  try{top=execFileSync("git",["rev-parse","--show-toplevel"],{cwd:root,stdio:["ignore","pipe","ignore"]}).toString("utf8").trim()}catch{}
  if(top&&!path.relative(fs.realpathSync(top),fs.realpathSync(root)))
    return execFileSync("git",["ls-files","-z","--cached","--others","--exclude-standard"],{cwd:root}).toString("utf8").split("\0").filter(Boolean);
  const outside=new Set([".git","node_modules","private","dist","reports"]);
  const walk=folder=>fs.readdirSync(path.join(root,folder),{withFileTypes:true}).flatMap(entry=>
    entry.isDirectory()?outside.has(entry.name)?[]:walk(folder+entry.name+"/"):entry.isFile()?[folder+entry.name]:[]);
  return walk("");
}
module.exports={sharedFiles};
