// Installs the pinned desktop build tools into <tools>/windows. Nothing goes to the system or the user's profile.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {tools}=require('../tools.cjs');
const folder=path.join(tools,'windows');
fs.mkdirSync(folder,{recursive:true});
for(const name of ['package.json','package-lock.json']){
  const file=path.join(__dirname,name);
  if(fs.existsSync(file))fs.copyFileSync(file,path.join(folder,name));
}
const locked=fs.existsSync(path.join(__dirname,'package-lock.json'));
execFileSync('npm',[locked?'ci':'install','--no-audit','--no-fund','--ignore-scripts'],{cwd:folder,stdio:'inherit',shell:true,
  env:{...process.env,npm_config_cache:path.join(tools,'npm-cache')}});
if(!locked)fs.copyFileSync(path.join(folder,'package-lock.json'),path.join(__dirname,'package-lock.json'));
console.log(folder);
