import { Car } from "lucide-react";
import Image from "next/image";
import { cn } from "@/components/ui";
import { imageSrc, type VehicleImage } from "@/lib/vehicle-images";

/** A catalog photo that fills its (relatively-positioned, sized) parent, or a neutral placeholder if there is none. */
export function VehiclePhoto({
  image,
  sizes,
  priority,
  className,
  fallbackAlt,
}: {
  image?: VehicleImage;
  sizes: string;
  priority?: boolean;
  className?: string;
  fallbackAlt: string;
}) {
  if (!image) {
    return (
      <div role="img" aria-label={fallbackAlt} className={cn("flex size-full items-center justify-center bg-slate-100 text-slate-300", className)}>
        <Car className="size-1/3" aria-hidden />
      </div>
    );
  }
  return <Image src={imageSrc(image)} alt={image.alt} fill sizes={sizes} priority={priority} className={cn("object-cover", className)} />;
}
