// The catalogue's animations come from the exercises dataset, which also publishes a still frame of
// each one (`images/<id>.jpg`, 180×180, 6-9 KB, against 64-143 KB for the GIF). Lists paint the
// still; the animation is left for the exercise's own detail.
const DATASET_GIF =
  /^(https:\/\/raw\.githubusercontent\.com\/hasaneyldrm\/exercises-dataset\/[^/]+)\/videos\/([^/?#]+)\.gif$/;

/** The still thumbnail of a dataset GIF; any other address (own images, data URLs) as it is. */
export function exerciseThumb(url: string): string;
export function exerciseThumb(url: string | null | undefined): string | undefined;
export function exerciseThumb(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const match = DATASET_GIF.exec(url);
  return match ? `${match[1]}/images/${match[2]}.jpg` : url;
}
