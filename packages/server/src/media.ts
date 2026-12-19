/** Public base URL of media-api, where uploaded and library images are served from. */
export const mediaPublicUrl = () => (process.env.MEDIA_PUBLIC_URL ?? "http://localhost:4003").replace(/\/$/, "");

/** The URL an image is served at, from its storage key. */
export const mediaFileUrl = (storageKey: string) => `${mediaPublicUrl()}/files/${storageKey}`;
