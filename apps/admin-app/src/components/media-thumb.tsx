/** An image served by media-api, as a square thumbnail. */
export function MediaThumb({ url, alt = "", size = "h-28 w-28" }: { url: string; alt?: string; size?: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className={`block shrink-0 overflow-hidden rounded-md bg-stone-100 ${size}`}>
      <img src={url} alt={alt} loading="lazy" className="h-full w-full object-cover" />
    </a>
  );
}
