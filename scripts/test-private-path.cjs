// 工作树借主文件夹的素材：自己有的先用自己的，没有才借；主文件夹里和不归 Git 管的照旧。
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {mainRoot,privatePath}=require('./private-path.cjs');
const main=fs.mkdtempSync(path.join(os.tmpdir(),'pgr-private-')),tree=path.join(main,'.claude/worktrees/a'),put=(at,name)=>{const file=path.join(at,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'x');return file;};
try{
  put(tree,'package.json');assert.equal(mainRoot(tree),undefined);assert.equal(privatePath('languages',tree),path.join(tree,'private/languages'));
  put(tree,'../x');fs.writeFileSync(path.join(tree,'.git'),`gitdir: ${main.replaceAll('\\','/')}/.git/worktrees/a\n`);assert.equal(mainRoot(tree),main);assert.equal(privatePath('languages',tree),path.join(tree,'private/languages'),'两边都没有，指自己的');
  put(main,'private/languages/manifest.json');assert.equal(privatePath('languages',tree),path.join(main,'private/languages'));put(tree,'private/languages/manifest.json');assert.equal(privatePath('languages',tree),path.join(tree,'private/languages'),'自己有就用自己的');
  fs.mkdirSync(path.join(main,'.git'));assert.equal(mainRoot(main),undefined);console.log('PASS worktrees borrow private assets from the main folder');
}finally{fs.rmSync(main,{recursive:true,force:true});}
