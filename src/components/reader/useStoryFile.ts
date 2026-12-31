import { useEffect, useState } from "react";

// 只读本站的小节目录与章节文件。切换到另一节后，先前的请求不能再改写当前画面。
export function useStoryFile<T>(url: string, id: string, validate: (v: T, id: string) => boolean) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string; data?: T; failure?: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => controller.abort(), 18000);
    fetch(url, { signal: controller.signal, cache: url.includes("/chapters/") || url.endsWith("/catalog.json") || attempt ? "no-cache" : "default" })
      .then(async response => {
        if (!response.ok) throw new Error("文件不可用");
        const data: T = await response.json();
        if (!validate(data, id)) throw new Error("小节与目录不符");
        if (active) setResult({ url, data });
      })
      .catch(() => { if (active) setResult({ url, failure: true }); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [url, attempt, id, validate]);
  function retry() {
    setResult(undefined);
    setAttempt(n => n + 1);
  }
  return { ...(result?.url === url ? result : undefined), retry };
}
