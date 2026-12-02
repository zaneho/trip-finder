// Which photos to show on a trip card: the city first, then the best-known nearby
// place for each chosen interest, taking turns between interests.

const CATEGORY = {
  history: 'unesco', nature: 'parks', snow: 'ski', beaches: 'beaches',
  themeparks: 'themeparks', museums: 'museums', hotsprings: 'hotsprings',
};
const MAX_PHOTOS = 3;

export function pickHighlights(highlights, interests, max = MAX_PHOTOS) {
  if (!highlights) return [];
  const picked = [];
  const add = (photo) => {
    if (photo && picked.length < max && !picked.some((p) => p.thumb === photo.thumb)) picked.push(photo);
  };
  add(highlights.city);
  const lists = interests.map((i) => highlights[CATEGORY[i]] ?? []).filter((l) => l.length);
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let round = 0; round < longest && picked.length < max; round++) {
    for (const list of lists) add(list[round]);
  }
  return picked;
}
