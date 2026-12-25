/* Browser-side image shrinking, shared by the Studio and the visitor chat. */
/* big photos are shrunk to 2000 px and re-encoded before upload, so one phone photo can't slow the site */
export async function shrinkImage(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1.2 * 1024 * 1024) { bmp.close(); return file; }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.85));
  return out && out.type === "image/webp" ? out : await new Promise<Blob>((r, j) => canvas.toBlob((b) => (b ? r(b) : j(new Error("could not process this image"))), "image/jpeg", 0.85));
}
