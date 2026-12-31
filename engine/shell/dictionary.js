(() => {
  const cache=new Map(), tags={zk:'中考',gk:'高考',cet4:'四级',cet6:'六级',ky:'考研',toefl:'托福',ielts:'雅思',gre:'GRE'};
  let loading;
  async function load(){if(window.ReaderDictionaryData)return;if(!loading)loading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='dictionary-data.js';script.onload=resolve;script.onerror=()=>{loading=null;script.remove();reject(Error('词库暂未载入'));};document.head.append(script);});await loading;}
  async function entries(word){await load();const prefix=word.slice(0,2);
    if(!cache.has(prefix)){const b64=window.ReaderDictionaryData?.[prefix];if(!b64)return {};
      const task=(async()=>{const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));return JSON.parse(await new Response(stream).text());})();
      cache.set(prefix,task);if(cache.size>16)cache.delete(cache.keys().next().value);
    }return cache.get(prefix);}
  async function find(form){const w=form.toLowerCase().replaceAll('’',"'");const candidates=new Set([w]);if(w.endsWith("'s"))candidates.add(w.slice(0,-2));
    const stem=w.replace(/(?:ing|ed|es|s)$/,'');if(stem!==w){if(/(?:ied|ies)$/.test(w))candidates.add(w.slice(0,-3)+'y');candidates.add(stem);candidates.add(stem+'e');if(/(.)\1$/.test(stem))candidates.add(stem.slice(0,-1));}
    for(const key of candidates){const dict=await entries(key);if(!Object.hasOwn(dict,key))continue;const [phonetic,definition,labels,base]=dict[key];return {word:w,lemma:base||(key!==w?key:''),phonetic,definition,tags:labels.split(/\s+/).filter(Boolean).map(t=>tags[t]||t)};}return null;}
  window.ReaderDictionary={find};
})();
