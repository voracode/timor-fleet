/** Catalog photos live in vehicles.images_json (see prisma/seed-data/photos.ts). */
export type VehicleImage = {
  key: string;
  alt: string;
  credit: string;
  license: string;
  sourceUrl: string;
  changes?: string;
};

export function parseImages(json: unknown): VehicleImage[] {
  if (!Array.isArray(json)) return [];
  return json.filter(
    (i): i is VehicleImage =>
      typeof i === "object" && i !== null && typeof (i as VehicleImage).key === "string" && typeof (i as VehicleImage).credit === "string",
  );
}

/** Public URL of a catalog photo (files are served from /public). */
export const imageSrc = (img: Pick<VehicleImage, "key">) => `/${img.key}`;
