// The catalogue's animations come from the exercises dataset, which also publishes a still frame of
// each one (`images/<id>.jpg`, 180×180, 6-9 KB, against 64-143 KB for the GIF). Lists paint the
// still; the animation is left for the exercise's own detail.
const DATASET = 'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset';
const DATASET_GIF =
  /^https:\/\/raw\.githubusercontent\.com\/hasaneyldrm\/exercises-dataset\/[^/]+\/videos\/([^/?#]+)\.gif$/;

// The dataset replaced its whole collection on `main`, so every address with that branch (the
// catalogue's and the ones people saved) is read from the last version that has these files.
const DATASET_VERSION = '7455efae41b330c265e7cd4b78dfa848e7ce5ebd';

/** The address an animation is served from; anything outside the dataset as it is. */
export function exerciseGif(url: string): string {
  const id = DATASET_GIF.exec(url)?.[1];
  return id ? `${DATASET}/${DATASET_VERSION}/videos/${id}.gif` : url;
}

/** The still thumbnail of a dataset GIF; any other address (own images, data URLs) as it is. */
export function exerciseThumb(url: string): string;
export function exerciseThumb(url: string | null | undefined): string | undefined;
export function exerciseThumb(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const id = DATASET_GIF.exec(url)?.[1];
  return id ? `${DATASET}/${DATASET_VERSION}/images/${id}.jpg` : url;
}
