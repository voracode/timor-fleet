/**
 * Catalog photos, keyed by vehicle plate. Files live in public/vehicles/ (served at /vehicles/...).
 * All images are free-licence files from Wikimedia Commons (CC0 or CC BY-SA 4.0), downloaded at 1920 px width.
 * Full attribution table: public/vehicles/ATTRIBUTION.md. CC BY-SA images MUST show `credit` + `license`
 * wherever they are displayed. Do not edit by hand without updating ATTRIBUTION.md.
 */
import type { SeedImage } from "./vehicles";

export const PHOTOS: Record<string, SeedImage[]> = {
  "TL-SAMPLE-01": [
    { key: "vehicles/toyota-yaris-2021/1-front.jpg", alt: "Toyota Yaris, front three-quarter view", credit: "TTTNIS", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:2020-2024_Toyota_Yaris_Hybrid.jpg" },
    { key: "vehicles/toyota-yaris-2021/2-front.jpg", alt: "Toyota Yaris X, front three-quarter view", credit: "Oq10pass", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Toyota_Yaris_X_%2720_(1).jpg" },
  ],
  "TL-SAMPLE-02": [
    { key: "vehicles/mazda2-2020/1-front.jpg", alt: "Mazda2 hatchback in white, front three-quarter view", credit: "Ethan Llamas", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Mazda2_DJ_FL2_1.5_Sport_Hatchback_Snowflake_White_Pearl.jpg", changes: "Resized; licence plate pixelated" },
  ],
  "TL-SAMPLE-03": [
    { key: "vehicles/mazda-cx-5-2019/1-front.jpg", alt: "Mazda CX-5, front three-quarter view", credit: "Vauxford", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:2018_Mazda_CX-5_Sport_NAV_Diesel_Automatic_2.2.jpg" },
    { key: "vehicles/mazda-cx-5-2019/2-front.jpg", alt: "Mazda CX-5 facelift, front three-quarter view", credit: "Alexander Migl", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Mazda_CX-5_(KF)_Facelift_1X7A0331_(2).jpg" },
  ],
  "TL-SAMPLE-04": [
    { key: "vehicles/daihatsu-terrios-2019/1-front.jpg", alt: "Daihatsu Terrios, front three-quarter view", credit: "Wilzz99", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Daihatsu_Terios_1.5_X_Deluxe_-_Indonesia_International_Motor_Show_2018_-_Front_view_-_April_26_2018.jpg" },
    { key: "vehicles/daihatsu-terrios-2019/2-side.jpg", alt: "Daihatsu Terrios, side view", credit: "Wilzz99", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Daihatsu_Terios_1.5_X_Deluxe_-_Indonesia_International_Motor_Show_2018_-_Side_view_-_April_26_2018.jpg" },
    { key: "vehicles/daihatsu-terrios-2019/3-rear.jpg", alt: "Daihatsu Terrios, rear three-quarter view", credit: "Wilzz99", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Daihatsu_Terios_1.5_X_Deluxe_-_Indonesia_International_Motor_Show_2018_-_Rear_view_-_April_26_2018.jpg" },
  ],
  "TL-SAMPLE-05": [
    { key: "vehicles/mitsubishi-pajero-sport-2021/1-front.jpg", alt: "Mitsubishi Pajero Sport, front three-quarter view", credit: "QImaker", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:2442cc_2021_Mitsubishi_Pajero_Sport_facelift.jpg" },
    { key: "vehicles/mitsubishi-pajero-sport-2021/2-front.jpg", alt: "Mitsubishi Pajero Sport Dakar, front three-quarter view", credit: "オーバードライブ83", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:2018_Mitsubishi_Pajero_Sport_Dakar_4x2_2.4_KR1W_(20190622).jpg" },
  ],
  "TL-SAMPLE-06": [
    { key: "vehicles/toyota-hilux-double-cab-2021/1-front.jpg", alt: "Toyota Hilux Double Cab, front three-quarter view", credit: "Bindydad123", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:2019_Toyota_Hilux_Double_Cab_2.4_L-Edition_4x4_(9).jpg" },
  ],
  "TL-SAMPLE-07": [
    { key: "vehicles/toyota-hiace-2019/1-front.jpg", alt: "Toyota HiAce van, front three-quarter view", credit: "Firzafp", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Toyota_HiAce_(H300)_(parked)_in_Wyndham_OPI_Hotel_Palembang_-_Rambutan,_Banyuasin,_SS.jpg" },
    { key: "vehicles/toyota-hiace-2019/2-rear.jpg", alt: "Toyota HiAce van, rear three-quarter view", credit: "Oq10pass", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Toyota_HiAce_Van_DX_%2720_(2).jpg" },
  ],
  "TL-SAMPLE-08": [
    { key: "vehicles/mercedes-benz-c-class-2018/1-front.jpg", alt: "Mercedes-Benz C-Class sedan, front three-quarter view", credit: "Chanokchon", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:2019_Mercedes-Benz_C-Class_C300e_AMG_Dynamic.jpg" },
  ],
};
