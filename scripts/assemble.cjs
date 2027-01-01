// Compile the reader and replace the marked executable modules
// in a verified private release. Scene data and asset references stay intact. A new module without a mark in that
// release has to be added here by hand. Server scripts of the private release never run.
const fs = require("node:fs/promises");
const path = require("node:path");
const {createHash} = require("node:crypto");
const options = require("./build-reader.cjs");
const modules = require("../engine/modules.json");
const siteText = require("./site-text.cjs");
const interfaceWords = require("./interface-words.cjs");
const ownText = require("./own-text.cjs");
const root = path.resolve(__dirname, "..");
const digest = value => createHash("sha256").update(value).digest("hex");

async function buildReader() {
  const esbuild = require("esbuild");
  const {outputFiles} = await esbuild.build({...options, plugins:[siteText.plugin,ownText.plugin], write:false});
  const file = extension => {
    const item = outputFiles.find(output => output.path.endsWith(extension));
    if (!item) throw Error("Reader build missing " + extension);
    return Buffer.from(item.contents);
  };
  return {js:file(".js"),css:file(".css")};
}

// The release's own timeline player stands still when the system asks for less motion.
// The site always plays, so its copy goes out without that test. The release file stays as it is.
function timelinePlayer(text) {
  for (const [from,to] of [
    ["  const reduced=matchMedia('(prefers-reduced-motion: reduce)');\n",""],
    [",reduced.matches].join","].join"],
    ["if(layers && !reduced.matches){","if(layers){"],
    ["r.seconds=reduced.matches?0:clock;","r.seconds=clock;"],
    ["if (!reduced.matches && resources.some(","if (resources.some("],
    ["reduced.addEventListener('change',resume);",""],
    ["reduced.removeEventListener('change',resume);",""]
  ]) {
    if (text.split(from).length !== 2) throw Error("Changed timeline player: "+from.trim());
    text = text.replace(from,()=>to);
  }
  return Buffer.from(text);
}

// The reading shell lives in engine/runtime/reading-shell.js.

// The summaries of the sections come from the language package instead of a script beside the Chinese ones.
function descriptions(text) {
  const from = "    if (pending.has(lang)) return pending.get(lang);\n    const result = new Promise(resolve => {";
  if (text.split(from).length !== 2) throw Error("Changed section summaries");
  return text.replace(from,()=>"    if (pending.has(lang)) return pending.get(lang);\n" +
    "    const result = lang !== 'zh' ? window.PGRText.part(lang,'archive').then(([pages,stages]) => {register(lang,pages,stages);return data.get(lang);},()=>null)\n" +
    "      .finally(()=>{pending.delete(lang);settled.add(lang);}) : new Promise(resolve => {");
}
// Programs of the release whose words readers can see. Its data and the parts for books of one's own stay as they are.
const shownParts = new Map([["chapter-warning.js",text=>text],["section-descriptions.js",text=>text],["archive-descriptions.js",descriptions]]);
// The stage repeats the original where a second language is missing. One line of it is enough.
function stageProgram(text) {
  const from = "    if(context.secondLang) {\n      if (context.settings";
  if (text.split(from).length !== 2) throw Error("Changed stage: second language");
  text = text.replace(from,()=>"    if(context.secondLang && data?.[context.secondLang] && (data[context.lang] || context.secondLang !== 'zh')) {\n      if (context.settings");
  // The game leaves the music alone while someone speaks. Only the records of the newer stories turn it down and up; integration.js knows how far it is.
  for (const [from,to] of [
    ["context.settings?.lookup!==false&&window.ReaderJapanese","context.onLookup&&context.settings?.lookup!==false&&window.ReaderJapanese"],
    // Chrome never looks again inside a frame whose aria-label it translated, and every line of the story comes in here (src/index.html).
    ["root.setAttribute('aria-label',context.mode==='theater'?'剧场阅读器':'图文阅读器');","root.setAttribute('aria-labelledby','name-stage');"],
    ["music*master*(duck ? .32 : 1);","music*master;"],
    // ready() stays false until the reader answers; choosing by itself needs to know the performance is over (usePlayback.ts).
    ["    ready:()=>!!context&&!performancePlaying&&(!activeVideo||activeVideo.ended||!!activeVideo.error)&&canAdvance(),","    settled:()=>!!context&&!performancePlaying&&(!activeVideo||activeVideo.ended||!!activeVideo.error),\n    ready:()=>!!context&&!performancePlaying&&(!activeVideo||activeVideo.ended||!!activeVideo.error)&&canAdvance(),"],
    // An iPhone only plays through a player opened while the reader tapped (sound-prompt.js).
    ["const track=media.music=new Audio();","const track=media.music=PGRSoundPrompt.speaker();"],
    ["(preferences.musicVolume ?? preferences.volume);","(preferences.musicVolume ?? preferences.volume) * (window.PGRIntegration?.musicGain() ?? 1);"],
    ["if(media.music)media.music.volume = musicAndEffectsVolume();","if(media.music)PGRSoundPrompt.setVolume(media.music,musicAndEffectsVolume());"],
    ["if(media.effect)media.effect.volume = musicAndEffectsVolume();","if(media.effect)PGRSoundPrompt.setVolume(media.effect,musicAndEffectsVolume());"],
    ["audio.volume=audio===media.effect?preferences.volume:musicAndEffectsVolume();","PGRSoundPrompt.setVolume(audio,audio===media.effect?preferences.volume:musicAndEffectsVolume());"],
    ["  const media = {music:null, musicUrl:'', effect:null, activeCue:'', preloads:new Map()};\n","  const media = {music:null, musicUrl:'', effect:null, activeCue:'', preloads:new Map()};\n  window.PGRStageMusic = () => { if(media.music)PGRSoundPrompt.setVolume(media.music,musicAndEffectsVolume()); };\n"]
  ]) {
    if (text.split(from).length !== 2) throw Error("Changed stage: "+from.trim());
    text = text.replace(from,()=>to);
  }
  // A stage with nothing but films of its battle has no script, and gets the same player as the others.
  const film = "      if(context.chapter.movie){\n        const clip=";
  if (text.split(film).length !== 2) throw Error("Changed stage: film player");
  return text.replace(film,()=>"      if(context.chapter.movie || line.battle){\n        const clip=");
}
const program = text => text.length < 100000 && /=>\s*\{/.test(text) && !/^window\./.test(text) &&
  !/window\.ReaderContent\s*=|const cache=new Map\(\), tags=|const languageLabels = /.test(text);

// The parts of the runtime that need a compiler. They depend on the source only, so the desktop client
// builds them once when it is packaged and starts without esbuild.
async function buildRuntime() {
  const esbuild = require("esbuild");
  const files = {}, modules = {};
  // The 3D directory's renderer and the scene finder are their own modules. Readers fetch each one only when they open it.
  async function onDemand(name) {
    const body = Buffer.from((await esbuild.build({
      entryPoints:[path.join(root,"engine/runtime",name)], plugins:[siteText.plugin], bundle:true, minify:true, legalComments:"inline",
      platform:"browser", format:"esm", write:false, target:"es2022"
    })).outputFiles[0].contents);
    const file = "pgr/app-"+digest(body).slice(0,24)+".js";
    files[file] = body;
    return JSON.stringify("/"+file);
  }
  const define = {LIFE_TREE_STAGE:await onDemand("life-tree-stage.mjs"),STORY_FINDER:await onDemand("story-finder.mjs")};
  for (const key of ["fx-particles.js","game-directory.js","library-search.js"]) {
    // Keep the release's classic script boundary while allowing private ES modules.
    const bundle = await esbuild.build({
      entryPoints:[path.join(root,"engine/runtime",key)], plugins:[siteText.plugin], bundle:true,
      platform:"browser", format:"iife", write:false, target:"es2022", define
    });
    modules[key] = bundle.outputFiles[0].text.trimEnd();
  }
  return {files,modules};
}

// Only the maps of the directory use these. They wait in the script the directory loads before it opens, so that a page
// opened on a section starts without them. The index of captures serves a library opened from a folder, never a site.
const mapData = new Set(["stage-effects-data.js","special-mainline-data.js","chapter13-data.js"]), unused = new Set(["fx-capture-index.js"]);

async function assemble({scripts,styles,directory},read,reader,voiceChapters={},officialFx=null,music=null,compact=(name,body)=>body) {
  const runtime = reader.runtime ?? await buildRuntime();
  const files = new Map(Object.entries(runtime.files)), retired = new Set(), seen = new Set();
  const editable = new Set(modules);
  const optional = new Set(["voice-wave.js"]);
  // Modules the release does not know yet. They follow the module they belong to.
  const additions = {"stage-effects.js":["notice.js","stage-moments.js","stage-original.js","side-original.js","stage-spine.js"],"stage-effects.css":["notice.css","site-news.css","stage-moments.css","stage-original.css","side-original.css","site-look.css","story-find.css","story-find-phone.css","person-thread.css","site-design.css"]};
  const built = new Map();
  function buildAsset(name,source) {
    const body = compact(name,source);
    const next = path.posix.join(path.posix.dirname(name),
      "app-"+digest(body).slice(0,24)+path.extname(name));
    built.set(name,next);
    if (next !== name) retired.add(name);
    files.set(next,body);
  }
  const moved = [];
  const readerJs = scripts.filter(name=>/^app-[a-f0-9]{24}\.js$/.test(name)).at(-2);
  const readerCss = styles.filter(name=>/^app-[a-f0-9]{24}\.css$/.test(name)).at(-1);
  if (!readerJs || !readerCss) throw Error("Missing reader");
  const js = (await read(readerJs)).toString("utf8");
  const voice = js.match(/^window\.PGR\w+Voices=(.+);\n/)?.[1];
  if (!voice || !JSON.parse(voice).chapters ||
      !(await read(readerCss)).includes(Buffer.from(".story-reader"))) {
    throw Error("Incompatible reader assets");
  }
  const voiceDirectory=JSON.parse(voice);
  voiceDirectory.chapters={...voiceChapters,...voiceDirectory.chapters};
  // The reader offers the languages only when the recordings are here.
  const spoken = ["zh","ja","en"].filter(lang=>lang==="zh" || Object.values(music?.voices ?? {}).some(clips=>clips[lang]));
  buildAsset(readerJs,Buffer.concat([Buffer.from("window.PGRReaderVoices="+JSON.stringify(voiceDirectory)+";\n"+
    (spoken.length>1 ? "window.PGRVoiceLanguages="+JSON.stringify(spoken)+";\n" : "")),reader.js]));
  buildAsset(readerCss,reader.css);

  // Tracks that also exist as Opus: each cue keeps its MP3 for browsers without Ogg Opus. And the lines in the other languages the game speaks.
  const dubs = Object.entries(music?.voices ?? {});
  if (music?.files && Object.keys(music.files).length || dubs.length) {
    const start = "window.PGRAudio=", source = (await read(music.name)).toString("utf8").trim();
    if (!source.startsWith(start)) throw Error("Unexpected audio manifest");
    const manifest = JSON.parse(source.slice(start.length).replace(/;$/,""));
    for (const cue of Object.values(manifest.cues)) {
      const opus = cue.kind === "music" && music.files?.[cue.file];
      if (opus) cue.opus = opus;
    }
    for (const [id,{zh,...others}] of dubs) {
      const voice = manifest.voices[id] ??= zh && {kind:"voice",...zh};
      if (voice && Object.keys(others).length) voice.dubs = others;
    }
    buildAsset(music.name,Buffer.from(start+JSON.stringify(manifest)+";\n"));
  }

  // The Chinese and English sound of films that the release only has inside the file, where a browser cannot choose it,
  // plus cutscenes that the release lacks (client-videos.json).
  const clientVids = music?.clientVideos;
  if (Object.keys(music?.films ?? {}).length || Object.keys(music?.english ?? {}).length ||
      Object.keys(clientVids?.videos ?? {}).length || Object.keys(clientVids?.stages ?? {}).length) {
    const start = "window.PGRVideo=";
    let found;
    for (const name of scripts) { const source = await read(name); if (source.toString("latin1",0,start.length)===start) { found = [name,source.toString("utf8").trim()]; break; } }
    if (!found) throw Error("Missing film manifest");
    const manifest = JSON.parse(found[1].slice(start.length).replace(/;$/,""));
    for (const [id,meta] of Object.entries(clientVids?.videos ?? {})) {
      const entry = manifest.videoIds[id] ??= {id, referencedBy:[], title:meta.title};
      entry.file = meta.file;
      const pb = entry.playback = {...(entry.playback || {}), available:true, file:meta.file, durationSeconds:meta.durationSeconds,
        width:meta.width, height:meta.height, videoCodec:meta.videoCodec, audio:meta.audio};
      if (Object.keys(meta.voices ?? {}).length) pb.voices = {...(pb.voices || {}), ...meta.voices};
      if (Object.keys(meta.subtitles ?? {}).length) pb.subtitles = {...(pb.subtitles || {}), ...meta.subtitles};
    }
    for (const [stageId,stage] of Object.entries(clientVids?.stages ?? {})) {
      manifest.stages[stageId] ??= stage;
      manifest.readingStages[stageId] ??= stage;
    }
    for (const [lang,list] of [["zh",music.films],["en",music.english]])
      for (const [id,file] of Object.entries(list ?? {})) if (manifest.videoIds[id]?.playback) (manifest.videoIds[id].playback.voices ??= {})[lang] = {file};
    buildAsset(found[0],Buffer.from(start+JSON.stringify(manifest)+";\n"));
  }


  // Runs before anything else on the page and decides where the site runs, so it is a script of its own.
  const screenScript = Buffer.from((await fs.readFile(path.join(root,"engine/runtime/phone-screen.js"),"utf8")).replace(/\r\n/g,"\n"));
  const screen = "pgr/app-"+digest(screenScript).slice(0,24)+".js";
  files.set(screen,screenScript);
  // Next come the languages of the interface: this program, and one list of words for each of them.
  const languageScript = Buffer.from((await fs.readFile(path.join(root,"engine/runtime/site-text.js"),"utf8")).replace(/\r\n/g,"\n"));
  const language = "pgr/app-"+digest(languageScript).slice(0,24)+".js";
  files.set(language,languageScript);
  const texts = {};
  for (const [lang,words] of Object.entries(interfaceWords.tables())) {
    const body = Buffer.from("PGRText.words("+JSON.stringify(words)+");\n");
    const name = "pgr/app-"+digest(body).slice(0,24)+".js";
    files.set(name,body);
    texts[lang] = "/"+name;
  }
  const timeline = timelinePlayer((await read("pgr/stage-effects-timeline.js")).toString("utf8").replace(/\r\n/g,"\n"));
  const timelineFile = "pgr/app-"+digest(timeline).slice(0,24)+".js";
  files.set(timelineFile,timeline);
  retired.add("pgr/stage-effects-timeline.js");

  const readingShellSource = (await fs.readFile(path.join(root,"engine/runtime/reading-shell.js"),"utf8")).replace(/\r\n/g,"\n");
  for (const name of scripts) {
    if (!/^app-[a-f0-9]{24}\.js$/.test(name) || name === readerJs) continue;
    let text = (await read(name)).toString("utf8").replace(/\r\n/g,"\n");
    if (!program(text)) continue;
    // The shell and the stage always come from this repository, whatever version the assets were packed with.
    const shell = text.includes('"folio-reader-state-v1"'), stage = text.includes("rs-stage-secondary");
    if (stage) text = (await fs.readFile(path.join(root,"engine/shell/stage.js"),"utf8")).replace(/\r\n/g,"\n");
    if (shell) seen.add("reading shell");
    buildAsset(name,Buffer.from(siteText.wrap(shell ? readingShellSource : stage ? stageProgram(text) : text,name).code));
  }
  if (!seen.has("reading shell")) throw Error("Missing reading shell");
  for (const name of [...scripts,...styles]) {
    if (!/^pgr\/app-[a-f0-9]{24}\.(?:js|css)$/.test(name)) continue;
    const text = (await read(name)).toString("utf8").replace(/\r\n/g,"\n");
    // Client update bundles append newer versions of shared effect presets.
    // Keep the original timing metadata available for existing scenes.
    if (text.startsWith("Object.assign(window.PGRParticleIndex||=(Object.create(null)),")) {
      const scoped = text.replaceAll("Object.assign(window.PGRParticleIndex||=", "Object.assign(window.PGRNativeParticleIndex||=")
        .replaceAll("Object.assign(window.PGRSpecialPrograms||=", "Object.assign(window.PGRNativeSpecialPrograms||=");
      buildAsset(name,Buffer.from(scoped));
      continue;
    }
    // The first 7.0.11 release packaged the voice wave as a standalone script.
    if (text.startsWith("/* The original UiDrama Wave particle program follows actual dialogue audio playback. */\n")) {
      if (seen.has("voice-wave.js")) throw Error("Duplicate runtime module: voice-wave.js");
      seen.add("voice-wave.js");
      buildAsset(name,await fs.readFile(path.join(root,"engine/runtime/voice-wave.js")));
      continue;
    }
    const blocks = [...text.matchAll(/^\/\* pgr\/([\w.-]+) \*\/\n/gm)];
    if (!blocks.length) continue;
    const own = (body,key) => siteText.wrap(body,key).code;
    if (blocks[0].index !== 0) throw Error("Unmarked runtime prefix: "+name);
    const output = [];
    for (let i=0;i<blocks.length;i++) {
      const marker = blocks[i], key = marker[1];
      const body = text.slice(marker.index+marker[0].length,blocks[i+1]?.index??text.length);
      if (unused.has(key)) continue;
      if (directory && mapData.has(key)) { moved.push(marker[0]+body); continue; }
      if (!editable.has(key) && !optional.has(key)) {
        let part = shownParts.has(key) ? own(shownParts.get(key)(body),key) : body;
        if (body.startsWith("window.PGRBattleDialogue=") && (Object.keys(music?.battle?.bindings ?? {}).length || (music?.battle?.stages ?? []).length)) {
          const separator = name.endsWith(".js") && i+1<blocks.length ? "\n;\n" : "";
          const raw = (separator && body.endsWith(separator) ? body.slice(0,-separator.length) : body).trim();
          const manifest = JSON.parse(raw.slice("window.PGRBattleDialogue=".length).replace(/;$/,""));
          for (const [stageId,map] of Object.entries(music.battle.bindings ?? {})) {
            const stage = manifest.stages?.[stageId];
            if (!stage) continue;
            const all = [...(stage.intro||[]),...(stage.lines||[]),...(stage.tail||[]),...(stage.opening?.lines||[]),...(stage.branches||[]).flatMap(b=>b.lines||[])];
            for (const entry of all) if (!entry.voiceCueId && map[entry.id]) entry.voiceCueId = map[entry.id];
          }
          for (const stage of music.battle.stages ?? []) if (stage?.stageId && !manifest.stages[stage.stageId]) manifest.stages[stage.stageId] = stage;
          part = "window.PGRBattleDialogue=" + JSON.stringify(manifest) + ";" + (separator || "\n");
        }
        output.push(marker[0]+part);
        continue;
      }
      if (seen.has(key)) throw Error("Duplicate runtime module: "+key);
      seen.add(key);
      let source = (await fs.readFile(path.join(root,"engine/runtime",key),"utf8")).replace(/\r\n/g,"\n").trimEnd();
      const separator = name.endsWith(".js") && i+1<blocks.length ? "\n;\n" : "";
      if (!body.endsWith(separator)) throw Error("Changed module boundary: "+key);
      const original = body.slice(0,body.length-separator.length);
      if (Object.hasOwn(runtime.modules,key)) source = runtime.modules[key];
      else if (key.endsWith(".js")) source = own(source,key);
      if (key === "performance.js") {
        const program = original.match(/^  const \{ui,opening,emitters,chapterEffects,theme\}=(\{.*\});$/m)?.[1];
        if (!program || source.split("/*PROGRAM*/{}").length !== 2) throw Error("Missing performance program");
        JSON.parse(program);
        source = source.replace("/*PROGRAM*/{}",()=>program);
      }
      if (key === "fx-special.js" && officialFx) {
        const adapter=await fs.readFile(path.join(root,"engine/runtime/official-fx.js"),"utf8");
        source=officialFx.script+"\n"+source+"\n;"+adapter.trimEnd();
      }
      if (key === "stage-effects.js") {
        if (source.split("STAGE_TIMELINE").length !== 2) throw Error("Missing timeline player address");
        source = source.replace("STAGE_TIMELINE",()=>JSON.stringify("/"+timelineFile));
      }
      const whitespace = original.slice(original.trimEnd().length);
      for (const next of additions[key]||[]) {
        if (blocks.some(block=>block[1]===next)) continue;
        seen.add(next);
        source += "\n"+(name.endsWith(".js")?";\n":"")+"/* pgr/"+next+" */\n"+own((await fs.readFile(path.join(root,"engine/runtime",next),"utf8")).replace(/\r\n/g,"\n").trimEnd(),next);
      }
      output.push(marker[0]+source+whitespace+separator);
    }
    buildAsset(name,Buffer.from(output.join("")));
  }
  // Which music plays on the directory and on each map (site-music.mjs) comes with the data of the maps.
  if (music?.site) moved.push("window.PGRSiteMusicData="+JSON.stringify(music.site)+";\n");
  // The clips of the reading guide (guide-modes.mjs).
  if (music?.guide) moved.push("window.PGRGuideClips="+JSON.stringify(music.guide)+";\n");
  if (directory) buildAsset(directory,Buffer.from([(await read(directory)).toString("utf8").trimEnd(),...moved].join("\n;\n")));
  for (const key of editable) if (!seen.has(key)) throw Error("Runtime module missing: "+key);
  return {built,files,retired,screen,language,texts,version:digest([...files.keys()].join("\n"))};
}

module.exports={assemble,buildReader,buildRuntime};
