// The story text belongs to the game. Docs, tests and our own summaries may name things, but not repeat its lines.
// Compares every shared text file with all lines of the locked release. Prints places, never the text itself.
const fs=require("node:fs");
const path=require("node:path");
const {gunzipSync}=require("node:zlib");
const {resolveRelease}=require("./release.cjs");
const root=path.resolve(__dirname,".."),LENGTH=18;
const plain=text=>text.replace(/<[^>]*>/g,"").replace(/[^\p{Script=Han}A-Za-z0-9]/gu,"");

const files=require("./shared-files.cjs").sharedFiles();
if(!files.includes("scripts/check-quotes.cjs"))throw Error("The list of shared files is incomplete.");
const wanted=new Map();
for(const name of files){
  if(name==="package-lock.json"||!fs.existsSync(path.join(root,name)))continue;
  fs.readFileSync(path.join(root,name),"utf8").split("\n").forEach((line,row)=>{
    const text=plain(line);
    for(let i=0;i+LENGTH<=text.length;i++){
      const piece=text.slice(i,i+LENGTH);
      // Titles and names repeat across the game. Only running text counts.
      if(/^\p{Script=Han}+$/u.test(piece)&&!wanted.has(piece))wanted.set(piece,name+":"+(row+1));
    }
  });
}
const scenes=path.join(resolveRelease(),"site/scenes"),found=new Map();let count=0;
for(const file of fs.readdirSync(scenes)){
  if(!file.endsWith(".js"))continue;
  const packed=fs.readFileSync(path.join(scenes,file),"latin1");
  const scene=JSON.parse(gunzipSync(Buffer.from(packed.slice(packed.indexOf('","')+3,packed.lastIndexOf('")')),"base64")));
  for(const {text} of scene.lines){
    const line=plain(text.zh||"");count++;
    for(let i=0;i+LENGTH<=line.length;i++){const place=wanted.get(line.slice(i,i+LENGTH));if(place&&!found.has(place))found.set(place,scene.id)}
  }
}
if(found.size){for(const [place,id] of found)console.error(place+" repeats a line of "+id);process.exitCode=1}
else console.log("PASS no shared file repeats "+LENGTH+" characters of the "+count+" story lines");
