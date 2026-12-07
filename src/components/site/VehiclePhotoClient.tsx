import { VehiclePhoto } from "./VehiclePhoto";
import type { VehicleImage } from "@/lib/vehicle-images";

/** Thin wrapper so client components can show a catalog photo (next/image works in both worlds). */
export function VehiclePhotoClient({ image, alt }: { image?: VehicleImage; alt: string }) {
  return <VehiclePhoto image={image} sizes="(min-width: 1024px) 33vw, 100vw" fallbackAlt={alt} />;
}
