import { photoSrcSet, type Photo } from "@/lib/photos";

/**
 * An AVIF photo with a WebP fallback. The parent decides how big it is; `sizes`
 * tells the browser, so a thumbnail never downloads the large file.
 */
export function CarPhoto({
  photo,
  sizes,
  alt = photo.alt,
  className,
}: {
  photo: Photo;
  sizes: string;
  /** Pass "" when the car is already named next to the photo. */
  alt?: string;
  className?: string;
}) {
  const largest = photo.widths[photo.widths.length - 1];
  return (
    <picture style={{ display: "contents" }}>
      <source type="image/avif" srcSet={photoSrcSet(photo.name, photo.widths, "avif")} sizes={sizes} />
      {/* next/image's optimizer is off site-wide (listing photos come from dealer CDNs), so sizes are prebuilt. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/photos/${photo.name}-${largest}.webp`}
        srcSet={photoSrcSet(photo.name, photo.widths, "webp")}
        sizes={sizes}
        width={largest}
        height={Math.round(largest / photo.ratio)}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={className}
        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
      />
    </picture>
  );
}
