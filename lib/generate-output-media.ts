/** Per-output media types survive URL redaction to the private delivery route. */
/** Recipes whose output 0 is always the clip (later outputs are posters/extras). */
export function isPrimaryVideoRecipe(recipe: string): boolean {
  return recipe.startsWith("spark-ltx25-") || /^(fal-(wan-(i2v|flf2v|t2v|stitch)|seedance-ref|kling-elements)|(modal|spark)-wan-i2v)$/.test(recipe);
}

export function generateOutputMediaType(stored: string, recipe: string, index: number): "image" | "video" {
  // Historical motion MP4s sometimes used a .png storage name at index zero.
  if (isPrimaryVideoRecipe(recipe) && index === 0) return "video";
  if (/\.(mp4|webm|mov)([?#]|$)/i.test(stored)) return "video";
  return "image";
}
