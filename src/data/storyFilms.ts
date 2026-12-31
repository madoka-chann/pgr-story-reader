// 已有正片按站内章目关联。原作者投稿次序、配音包顺序和国服章号分别核对。
export const storyCredit = "鷺沢文香ABCみざわ";

export type StoryFilm = { bv: string; parts: readonly string[] };
export const storyFilms: Readonly<Record<string, StoryFilm | undefined>> = {
  "1044": { bv: "BV1381uzCEA4", parts: ["44008670970", "44008802979"] },
};

export function filmLink(film: StoryFilm, part: number, embed: boolean) {
  const page = Math.max(0, Math.min(part, film.parts.length - 1));
  if (!embed) return `https://www.bilibili.com/video/${film.bv}/?p=${page + 1}`;
  const params = new URLSearchParams({
    isOutside: "true", bvid: film.bv, cid: film.parts[page], page: String(page + 1),
    autoplay: "0", danmaku: "0",
  });
  return "https://player.bilibili.com/player.html?" + params;
}
