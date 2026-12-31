// check-leaks.cjs 自己的测试：每一类都故意放一个，确认拦得住；平常的写法不误报；报错里不带原文。
// 样品拆开写再拼起来，不然这个文件自己就会被拦下。
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{generateKeyPairSync}=require('node:crypto'),{scan,secrets}=require('./check-leaks.cjs');
const root=path.resolve(__dirname,'..'),long=(size,seed='Qz7+a')=>seed.repeat(Math.ceil(size/seed.length)).slice(0,size);
const TOKEN='gh'+'p_'+'wWPw5k4aXcaT4fNP0UcnZwJUVFk6LO0pINUx';
const BAD={
  '一张图片':[Buffer.from([0x89,0x50,0x4e,0x47,0,0,0,13]),/不是文字文件/],
  '改了后缀的声音':[Buffer.from([0xff,0xfb,0x90,0x64,0xc0]),/不是文字文件/],
  '打包好的剧情':['PGRLocal.'+'register("s/ZX00000BA","'+long(400)+'")',/打包好的剧情/],
  '塞进样式的图片':['a{background:url(data:image'+'/png;base64,'+long(3000)+')}',/塞在文字里的图片/],
  '一大段数据':['const a="'+long(5000)+'"',/编码过的数据/],
  'GitHub 密钥':['token: '+TOKEN,/密钥/],
  '私钥':[generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}}).privateKey,/密钥/],
  '带密码的网址':['https://root:hunter2pass'+'@db.test-host.org/a',/密钥/],
  '邮箱':['作者 someone.real'+'@gmail.com',/邮箱/],
  'Windows 用户文件夹':['C:'+'\\Users\\zhangsan\\Desktop\\a.txt',/本机文件夹/],
  'Windows 用户文件夹，斜杠':['C:'+'/Users/16000/a.txt',/本机文件夹/],
  '苹果电脑用户文件夹':['/Us'+'ers/zhangsan/project/a',/本机文件夹/],
  '局域网地址':['http://192.168.'+'3.77:8790/',/局域网地址/],
  '手机号':['电话 138'+'12345678',/手机号/],
  '身份证号':['110101'+'19900101'+'1234',/身份证号/]
};
const GOOD=['git@github.com:a/b.git','noreply@anthropic.com','1+a@users.noreply.github.com','test@example.com','http://127.0.0.1:8788/','图标 sprite@2x.png','D:/pgr-assets/release','a/home/page','C:/Users/<你的名字>/a',
  'sha256 '+'a1b2c3d4'.repeat(8),'const id="591918337727004693"','QQ 群 731668751','data:image/svg+xml;base64,'+long(300)];

(async()=>{
  const find=await secrets();assert(find,'没装 secretlint，先 npm ci');
  const look=body=>scan([{file:'docs/a.md',body:Buffer.from(body)}],find);
  for(const [name,[body,said]] of Object.entries(BAD)){
    const found=await look(body);assert(found.length,name+' 没拦住');assert.match(found.join('\n'),said,name);
    if(typeof body==='string')for(const word of body.match(/[\w.+-]{8,}/g)||[])if(!/^[a-z]+$/i.test(word))assert(!found.join('\n').includes(word),name+' 的报错带了原文');
  }
  for(const body of GOOD)assert.deepEqual(await look(body),[],body.slice(0,40));
  assert.match((await look('一\n二\n'+BAD['手机号'][0]))[0],/^docs\/a\.md:3 /,'行号');

  // 真的仓库：放进去又删掉的，历史里还在，也要查出来。
  const repo=fs.mkdtempSync(path.join(os.tmpdir(),'leaks-')),env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!name.startsWith('GIT_')));
  const run=(command,...args)=>spawnSync(command,args,{cwd:repo,env,encoding:'utf8'}),git=(...args)=>{const done=run('git',...args);assert.equal(done.status,0,args.join(' ')+done.stderr);return done.stdout.trim()};
  const check=(...args)=>{const done=run(process.execPath,'scripts/check-leaks.cjs',...args);return {bad:done.status!==0,said:done.stdout+done.stderr}};
  try{
    fs.mkdirSync(path.join(repo,'scripts'));fs.copyFileSync(path.join(root,'scripts/check-leaks.cjs'),path.join(repo,'scripts/check-leaks.cjs'));
    fs.symlinkSync(path.join(root,'node_modules'),path.join(repo,'node_modules'),'junction');fs.writeFileSync(path.join(repo,'.gitignore'),'node_modules\n');
    fs.writeFileSync(path.join(repo,'THIRD-PARTY-LICENSES.txt'),'Copyright someone.real'+'@gmail.com');
    git('init','-q');git('config','user.name','test');git('config','user.email','test@example.invalid');git('config','core.autocrlf','false');
    git('add','-A');git('commit','-qm','一');const base=git('rev-parse','HEAD');
    assert(!check('--range',base).bad);assert(!check('--range','0'.repeat(40)).bad,'别人的许可证在历史里也不算');
    fs.writeFileSync(path.join(repo,'中文 名.md'),'token: '+TOKEN);git('add','-A');
    const staged=check('--staged');assert(staged.bad&&/中文 名\.md:1 密钥/.test(staged.said)&&!staged.said.includes(TOKEN),staged.said);
    git('commit','-qm','二');git('rm','-q','中文 名.md');git('commit','-qm','三');
    assert(!check('--staged').bad);const past=check('--range',base);assert(past.bad&&/：中文 名\.md:1 密钥/.test(past.said),past.said);
    // 新仓库第一次推送，GitHub 给的上一个提交全是 0。
    assert(check('--range','0'.repeat(40)).bad);
    const here=git('branch','--show-current');git('checkout','-q','--orphan','other');git('commit','-qm','别处的历史');git('checkout','-q',here);git('merge','-q','--allow-unrelated-histories','-X','ours','-m','合并','other');
    const mixed=check('--range',git('rev-parse','HEAD'));assert(mixed.bad&&/另一个仓库的历史/.test(mixed.said),mixed.said);
  }finally{fs.rmSync(path.join(repo,'node_modules'),{force:true,recursive:false});fs.rmSync(repo,{recursive:true,force:true})}
  console.log(`PASS 不该进仓库的 ${Object.keys(BAD).length} 种样品都拦住了，${GOOD.length} 种平常写法不误报，删掉的也能从历史里查出来`);
})().catch(error=>{console.error(error);process.exitCode=1});
