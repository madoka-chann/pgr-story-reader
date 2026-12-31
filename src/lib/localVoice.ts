/** 玩家选择本章压缩包后，只读取已核定的字节范围。完全不解压到磁盘，也不上传文件。 */
type Slice = [number, number, number, 0 | 8];
type Catalogue = {
  format: 1; chapter: string; size: number; pack: string; count: number;
  directory: number; directoryHash: string; clips: Record<string, Slice>;
};
export type LocalVoice = { chapter: string; file: File; index: Catalogue };
const sha = /^[0-9a-f]{64}$/;
const limit = 64 * 1024 * 1024;

function inside(x: number, max: number) {
  return Number.isSafeInteger(x) && x > 0 && x <= max;
}
async function fingerprint(raw: ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", raw);
  return Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, "0")).join("");
}
export function canReadLocal() {
  try { return !!window.crypto?.subtle && !!new DecompressionStream("deflate-raw"); }
  catch { return false; }
}

export async function connectVoice(chapter: string, file: File, signal: AbortSignal): Promise<LocalVoice> {
  if (!canReadLocal()) throw Error("浏览器不支持按句读取压缩包。");
  if (!/^(?:[1-9][0-9]{3,8}|garden_[A-Za-z0-9_-]{1,80})$/.test(chapter)) throw Error("本章没有对应配音包。");
  if (!inside(file.size, 4 * 1024**3) || !/\.zip$/i.test(file.name)) throw Error("请选择本章原始 ZIP 文件。");
  const response = await fetch("/story-data/bundles/" + chapter + ".json", { cache: "no-cache", signal });
  if (!response.ok) throw Error("配音包目录暂时无法载入。");
  const index: Catalogue = await response.json();
  if (index?.format !== 1 || index.chapter !== chapter || index.size !== file.size ||
      !sha.test(index.pack) || !sha.test(index.directoryHash) || !inside(index.count, 12000) ||
      !inside(index.directory, Math.min(index.size, 4 * 1024**2)) || !index.clips) {
    throw Error("请选择与本章相符的原始配音包。");
  }
  const end = file.size - index.directory;
  const ranges = Object.entries(index.clips);
  if (!ranges.length || ranges.length > index.count || ranges.some(([key, slice]) =>
    !sha.test(key) || !Array.isArray(slice) || slice.length !== 4 || !inside(slice[0], end) ||
    !inside(slice[1], limit + 65536) || slice[0] + slice[1] > end || !inside(slice[2], limit) ||
    ![0, 8].includes(slice[3]))) throw Error("配音目录不完整。");
  const tail = await file.slice(end).arrayBuffer();
  if (await fingerprint(tail) !== index.directoryHash) throw Error("配音包目录不符，请检查章节和版本。");
  signal.throwIfAborted();
  const local = { file, index, chapter };
  // 能读取 ZIP 的浏览器未必能播放本机音频。只试读一条短录音的元数据，不出声。
  const [sample] = ranges.reduce((a, b) => a[1][2] <= b[1][2] ? a : b);
  await checkPlayback(await localClip(local, sample, signal), signal);
  return local;
}

function checkPlayback(blob: Blob, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const audio = new Audio();
    const url = URL.createObjectURL(blob);
    const abort = () => finish(false);
    const timer = window.setTimeout(abort, 5500);
    function finish(ok: boolean) {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      audio.onerror = audio.onloadedmetadata = null;
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
      if (ok) resolve();
      else reject(Error("浏览器无法播放本机文件，已保留原配音来源。"));
    }
    signal.addEventListener("abort", abort, { once: true });
    audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) && audio.duration > 0);
    audio.onerror = abort;
    audio.preload = "metadata";
    audio.src = url;
    audio.load();
  });
}

/** ZIP 目录已与已知版本核对。每句仍要限制展开字节和验证音频摘要，避免错误片段串播。 */
export async function localClip(local: LocalVoice, key: string, signal: AbortSignal): Promise<Blob> {
  const slice = local.index.clips[key];
  if (!sha.test(key) || !slice) throw Error("配音包中未找到本句。");
  const [start, size, length, method] = slice;
  const bytes = local.file.slice(start, start + size);
  const stream = method === 8 ? bytes.stream().pipeThrough(new DecompressionStream("deflate-raw")) : bytes.stream();
  const reader = stream.getReader();
  const out = new Uint8Array(length);
  let written = 0;
  const abort = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > length - written) throw Error("音频长度异常。");
      out.set(value, written);
      written += value.byteLength;
    }
  } finally {
    signal.removeEventListener("abort", abort);
    if (written !== length) abort();
    reader.releaseLock();
  }
  signal.throwIfAborted();
  if (written !== length || String.fromCharCode(...out.slice(8, 12)) !== "WAVE" ||
      await fingerprint(out.buffer) !== key) throw Error("本句音频与目录不符。");
  signal.throwIfAborted();
  return new Blob([out], { type: "audio/wav" });
}
