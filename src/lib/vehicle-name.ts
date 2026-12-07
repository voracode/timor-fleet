/** "Toyota" + "Yaris" → "Toyota Yaris"; "Mazda" + "Mazda2" → "Mazda2" (don't repeat the brand). */
export function vehicleName(brand: string, model: string): string {
  return model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand} ${model}`;
}
