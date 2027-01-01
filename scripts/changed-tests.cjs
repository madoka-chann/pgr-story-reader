// 改了哪些文件，就该跑哪些检查。提交时会列出来；node scripts/changed-tests.cjs [起点，默认 main] 列出，加 --run 就跑。
// 新写的测试要在这里登记，test-repo-rules.cjs 会查漏。浏览器测试要 Edge、Playwright 和资源包；触屏是模拟的，不能当真机。
const {execFileSync,spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'..');
const TABLE=[
  [/test-story-archive|story-archive|engine\/runtime\/local\.js|site-server|^assets\.lock\.json/,['node scripts/test-story-archive.cjs']],
  [/story-asset-lock|life-tree-assets|stage-map-assets|story-languages|^assets\.lock\.json/,['node scripts/test-story-asset-lock.cjs']],
  [/^(src|engine|scripts|clients|sample)\/.*\.([cm]?js|tsx?)$|js-types-todo|oxlintrc/,['npm run check:types','npm run check:lint']],
  [/^(src|engine\/runtime|sample)\/|test-sample-browser/,['npm run test:sample-browser']],
  [/^(src|engine\/runtime)\//,['npm run build']],
  [/^(\.githooks\/|scripts\/(commit-rules|ui-check|ui-rules)\.cjs)/,['node scripts/test-commit-rules.cjs']],
  [/^scripts\/(check-leaks|test-leaks|check-quotes|shared-files)\.cjs$|^package(-lock)?\.json$/,['node scripts/check-leaks.cjs','node scripts/test-leaks.cjs']],
  [/^(AGENTS|CLAUDE)\.md$|^docs\/|^scripts\/(repo-rules|changed-tests)\.cjs|\.css$/,['node scripts/repo-rules.cjs','node scripts/test-repo-rules.cjs']],
  [/^(docs|scripts\/test-|engine\/i18n)|\.md$|story-memory-data/,['npm run check:quotes']],
  [/^sample\/|^engine\/shell\/|^scripts\/(sample-release|missing-picture|own-text|release|serve|site-server|assemble)\.cjs/,['npm run test:sample']],
  [/^scripts\/private-path\.cjs/,['node scripts/test-private-path.cjs']],
  [/voiceCache|voice-cache|opusCaf/i,['npm run test:voice']],
  [/storyText|test-plain-line/,['node scripts/test-plain-line.cjs']],
  [/particle-timeline|fx-particles/,['npm run test:particles']],
  [/^scripts\/(site-server|assemble|release|drama-stage)\.cjs|^src\/index\.html|^assets\.lock\.json/,['npm run test:routes','npm run test:contract','npm run test:browser']],
  [/scene-assets|site-server|^engine\/runtime\/(audio|sound|local|integration)[^/]*\.js/,['node scripts/test-scene-assets.cjs 20']],
  [/site-worker/,['node scripts/test-site-worker.cjs']],
  [/story-graph|^assets\.lock\.json/,['npm run test:story-walk']],
  [/story-memory|StoryRecap|^assets\.lock\.json/,['npm run test:memory']],
  [/life-tree|game-directory|story-station-meta|reading-guide|guide-modes|guide-clips|home-tour|install-ask|reading-order|chapter-ending|ChapterEnding|About|Cast|voice-cast/,['npm run test:life-tree']],
  [/engine\/runtime\/(home|game-directory|stage-directory|game-side)\.js/,['npm run test:back']],
  [/story-find|library-search/,['npm run test:find']],
  [/site-look|key-face|library\/(Options|options)/,['npm run test:look']],
  [/^src\/components\/reader\/(library\/Reader|LineMarks|StoryReview|RichLine|ScenePicture|ChoiceAnswers|Gallery|KeepPicture|SectionEnding|book-look|useGlide)|person-thread/,['npm run test:reading']],
  [/engine\/runtime\/(stage-(directory|original|moments|effects)|side-original|game-side|chapter-gallery|custom-mainline)/,['npm run test:maps']],
  [/^engine\/i18n\/(interface|game-words|kept-words)\.json|site-text|\.tsx$|^engine\/runtime\/.*\.m?js$/,['npm run test:languages']],
  [/site-music/,['npm run test:music']],
  [/site-news|site-updates/,['npm run test:news']],
  [/sceneMixer|VoicePanel|reader-video|stage-cinematics|integration\.js/,['npm run test:sound']],
  [/voice-languages|videoLanguages/,['npm run test:voice-languages']],
  [/storyProgress|autoRate|useStoryClock|typewriter/,['npm run test:auto']],
  [/sound-prompt|useSpeech|BookPlayer|usePlayback|runtime\/(performance|integration)\.js/,['node scripts/test-ios-sound.cjs']],
  [/test-listen-follow|useSpeech|BookPlayer/,['npm run test:listen']],
  [/test-slow-voice|voiceCache|story44Audio|useSpeech|BookPlayer|usePlayback/,['node scripts/test-slow-voice.cjs','npm run test:voice-languages','npm run test:browser']],
  [/story-voices/,['node scripts/test-story-voices.cjs --browser']],
  [/site-design|panel-leave/,['npm run test:design']],
  [/reader\/[Nn]otices\./,['npm run test:design','npm run test:browser','npm run test:news','npm run test:life-tree']],
  [/^src\/components\/reader\/(StoryStage|TurnTour|stage)|phone-screen/,['npm run test:browser','node scripts/test-browser.cjs reports/landscape --landscape']],
];
// 要先开着一份预览，或者只给别的测试用。
const BYHAND=new Set(['test-map-fades.cjs','test-map-groups.cjs','test-shatter-framing.cjs','test-phone.cjs']);
const testsFor=files=>[...new Set(TABLE.flatMap(([where,tests])=>files.some(file=>where.test(file))?tests:[]))];
module.exports={TABLE,BYHAND,testsFor};
if(require.main===module){
  const run=process.argv.includes('--run'),base=process.argv.slice(2).find(word=>!word.startsWith('--'))??'main',git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
  const tests=testsFor([...git('diff','--name-only','-z',git('merge-base',base,'HEAD').join('').trim()),...git('ls-files','-z','--others','--exclude-standard')]);
  if(!run)console.log(tests.join('\n')||'没有要跑的检查');
  else void (async()=>{
    // 先做会写文件的，再把别的同时跑三份（PGR_TEST_JOBS 可以改）；最长的先开始。结果放在 reports/changed 里。
    // 立体目录很吃电脑，test:life-tree 自己已经同时开两页，再拆开一起跑会互相拖到超时。
    const out=path.join(root,'reports/changed'),failed=[],started=Date.now();fs.mkdirSync(out,{recursive:true});
    const FIRST=/^npm run (check:types|build|test:sample)$/,parts=test=>test==='npm run test:browser'?[1,2,3].map(n=>`node scripts/test-browser.cjs reports/changed/browser-${n} --part=${n}/3`):[test];
    const one=test=>new Promise(done=>{
      const from=Date.now(),log=path.join(out,test.replace(/\W+/g,'-')+'.log'),file=fs.openSync(log,'w');
      spawn(test,{cwd:root,shell:true,stdio:['ignore',file,file]}).on('close',code=>{
        fs.closeSync(file);console.log((code?'没过':'通过')+' '+Math.round((Date.now()-from)/1000)+' 秒  '+test);
        if(code){failed.push(test);console.log(fs.readFileSync(log,'utf8').trim().split('\n').slice(-25).join('\n')+'\n全部输出：'+path.relative(root,log));}
        done();
      });
    });
    for(const test of tests.filter(test=>FIRST.test(test)))await one(test);
    const queue=tests.filter(test=>!FIRST.test(test)).flatMap(parts);
    const LONG=/life-tree/,NEXT=/browser|news|languages/,rank=test=>LONG.test(test)?0:NEXT.test(test)?1:2;queue.sort((a,b)=>rank(a)-rank(b));
    await Promise.all(Array.from({length:Number(process.env.PGR_TEST_JOBS)||3},async()=>{for(let test;test=queue.shift();)await one(test);}));
    // 电脑忙的时候偶尔会超时，没过的单独再跑一次；再不过才算错。
    const again=failed.splice(0);if(again.length)console.log('\n单独再跑一次：');for(const test of again)await one(test);
    console.log('一共 '+Math.round((Date.now()-started)/1000)+' 秒');
    if(failed.length){console.error('\n没过：\n'+failed.join('\n'));process.exitCode=1;}
  })();
}
