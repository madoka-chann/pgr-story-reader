// 已有正片按站内章目关联。原作者投稿次序、配音包顺序和国服章号分别核对。
export const storyCredit = "鷺沢文香ABCみざわ";

export type StoryFilm = { bv: string; parts: readonly string[] };
export const storyFilms: Readonly<Record<string, StoryFilm | undefined>> = {
  "1044": { bv: "BV1381uzCEA4", parts: ["44008670970", "44008802979"] },
};
