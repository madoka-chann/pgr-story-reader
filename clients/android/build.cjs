// node clients/android/build.cjs [--debug] [--chapters pgr-1000,…] [--keep-export]
// → <builds>/android/pgr-story-<version>[-debug].apk. --keep-export reuses the last exported reader.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {parseArgs}=require('node:util');
const {tools,builds}=require('../tools.cjs');
const {exportSite}=require('../shared/export.cjs');
const {values}=parseArgs({options:{debug:{type:'boolean'},chapters:{type:'string'},'keep-export':{type:'boolean'}}});
const home=path.join(tools,'android'),out=path.join(builds,'android'),assets=path.join(out,'assets');

// A test key for this computer only. An update installs over the old app only when the same key signs it.
function key(jdk){
  const store=path.join(home,'local-test.jks'),secret=path.join(home,'local-test.txt');
  if(!fs.existsSync(store)){
    fs.writeFileSync(secret,randomBytes(18).toString('hex'),{mode:0o600});
    execFileSync(path.join(jdk,'bin/keytool.exe'),['-genkeypair','-keystore',store,'-storepass:file',secret,'-keypass:file',secret,
      '-alias','pgr-local-test','-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=PGR Story local test'],{stdio:'inherit'});
  }
  return {store,password:fs.readFileSync(secret,'utf8').trim()};
}
async function build(){
  const {jdk}=JSON.parse(fs.readFileSync(path.join(home,'local.json'),'utf8'));
  if(!values['keep-export']||!fs.existsSync(path.join(assets,'chapters/index.json')))
    console.log(JSON.stringify(await exportSite(assets,values.chapters?.split(','))));
  const {store,password}=key(jdk),kind=values.debug?'debug':'release',work=path.join(out,'work');
  execFileSync(path.join(jdk,'bin/java.exe'),['-cp',path.join(home,'gradle/lib/gradle-gradle-cli-main-9.6.0.jar'),
    'org.gradle.launcher.GradleMain','-p',__dirname,'--project-cache-dir',path.join(work,'.gradle'),'--console=plain','-q',
    'assemble'+kind[0].toUpperCase()+kind.slice(1)],{stdio:'inherit',env:{...process.env,JAVA_HOME:jdk,ANDROID_HOME:path.join(home,'sdk'),
      GRADLE_USER_HOME:path.join(home,'gradle-home'),ANDROID_USER_HOME:path.join(home,'android-home'),
      ORG_GRADLE_PROJECT_pgrAssets:assets,ORG_GRADLE_PROJECT_pgrKeystore:store,ORG_GRADLE_PROJECT_pgrKeyPassword:password,
      ORG_GRADLE_PROJECT_pgrBuild:work}});
  const version=/versionName = '([^']+)'/.exec(fs.readFileSync(path.join(__dirname,'app/build.gradle'),'utf8'))[1];
  const apk=path.join(out,`pgr-story-${version}${values.debug?'-debug':''}.apk`);
  fs.copyFileSync(path.join(work,'outputs/apk',kind,`app-${kind}.apk`),apk);
  return apk+'  '+(fs.statSync(apk).size/1e6).toFixed(0)+' MB';
}
build().then(text=>console.log(text),error=>{console.error(error.message);process.exitCode=1});
