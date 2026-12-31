// Installs the pinned Android build tools into <tools>/android:
//   node clients/android/install-tools.cjs --jdk "<JDK 17 or newer>" --accept-android-sdk-license
// Nothing goes to the system or the user's profile. Deleting <tools> removes everything.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {parseArgs}=require('node:util');
const {tools}=require('../tools.cjs');
const home=path.join(tools,'android'),sdk=path.join(home,'sdk'),google='https://dl.google.com/android/repository/';
// Checksums as published by Gradle and in Google's repository2-3.xml.
const packages=[
  {url:'https://services.gradle.org/distributions/gradle-9.6.0-bin.zip',sha256:'bbaeb2fef8710818cf0e261201dab964c572f92b942812df0c3620d62a529a01',to:path.join(home,'gradle')},
  {url:google+'platform-36_r02.zip',sha1:'2c1a80dd4d9f7d0e6dd336ec603d9b5c55a6f576',to:path.join(sdk,'platforms/android-36')},
  {url:google+'build-tools_r36_windows.zip',sha1:'f16ccffd34de8790dede813a6c7d8e2c11a27b50',to:path.join(sdk,'build-tools/36.0.0')},
  {url:google+'platform-tools_r37.0.4-win.zip',sha1:'1f41bf0a29e264e62226a9800c7e5b7c0f2b39e8',to:path.join(sdk,'platform-tools')},
];

const {values}=parseArgs({options:{jdk:{type:'string'},'accept-android-sdk-license':{type:'boolean'}}});
if(!values.jdk||!fs.existsSync(path.join(values.jdk,'bin/javac.exe')))throw Error('请用 --jdk 指定 JDK 17 或更新版本的文件夹');
if(!values['accept-android-sdk-license'])throw Error('需要先阅读并接受 Android SDK 许可协议：https://developer.android.com/studio/terms');
const cache=path.join(home,'downloads');
fs.mkdirSync(cache,{recursive:true});
for(const {url,to,...sums} of packages){
  if(fs.existsSync(to)){console.log('已有',to);continue}
  const file=path.join(cache,path.basename(url)),[[kind,expected]]=Object.entries(sums);
  execFileSync('curl.exe',['-fL','--retry','3','-sS','-o',file,url],{stdio:'inherit'});
  const actual=createHash(kind).update(fs.readFileSync(file)).digest('hex');
  if(actual!==expected){fs.rmSync(file);throw Error('校验失败：'+url)}
  const part=to+'.part';
  fs.rmSync(part,{recursive:true,force:true});fs.mkdirSync(part,{recursive:true});
  execFileSync(path.join(process.env.SystemRoot,'System32/tar.exe'),['-xf',file,'-C',part],{stdio:'inherit'});
  const [inner,...more]=fs.readdirSync(part);
  if(more.length)throw Error('压缩包结构变了：'+url);
  fs.renameSync(path.join(part,inner),to);fs.rmdirSync(part);fs.rmSync(file);
  console.log('完成',to);
}
fs.writeFileSync(path.join(home,'local.json'),JSON.stringify({jdk:path.resolve(values.jdk)},null,2));
