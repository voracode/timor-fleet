/**
 * Sample catalog for Timor Fleet. ILLUSTRATIVE DATA — plates, prices and dates are placeholders
 * to be replaced with the real fleet before launch.
 *
 * Kept free of Prisma imports so it can be unit-tested / validated without a generated client.
 *
 * Photos: catalog images must come from free-licence sources (CC0 / CC BY / CC BY-SA, e.g. Wikimedia
 * Commons) and carry credit + licence + sourceUrl. They live in public/vehicles/ and are attached to
 * each vehicle by plate from ./photos.ts (see public/vehicles/ATTRIBUTION.md).
 */
import { PHOTOS } from "./photos";

export type SeedLocale = "en" | "tet" | "pt" | "id";
export type SeedI18n = { en: string } & Partial<Record<Exclude<SeedLocale, "en">, string>>;

export type SeedVehicle = {
  plateNumber: string;
  brand: string;
  model: string;
  year: number;
  category: "ECONOMY" | "SUV" | "LUXURY" | "VAN" | "PICKUP";
  transmission: "MANUAL" | "AUTOMATIC";
  seatCapacity: number;
  basePricePerDay: string;
  overtimePricePerHour: string;
  depositAmount: string;
  bufferHours: number;
  currentOdometer: number;
  stnkExpiry: string; // yyyy-MM-dd
  insuranceExpiry: string; // yyyy-MM-dd
  description: SeedI18n;
  images: SeedImage[];
};

/** One catalog photo. `key` is relative to /public, e.g. "vehicles/daihatsu-terrios-2019/1-front.jpg". */
export type SeedImage = {
  key: string;
  alt: string;
  credit: string;
  license: string;
  sourceUrl: string;
  /** Edits made to the original, shown with the credit (CC BY-SA requires indicating changes). Optional. */
  changes?: string;
};

export const RENTAL_TERMS: SeedI18n = {
  en: "Minimum age 21 with a valid driver's licence held for at least 1 year. Refundable security deposit is released after check-in inspection. Fuel is returned at the level it was handed over. Late returns are charged per overtime hour. Free cancellation up to 24 hours before pick-up.",
  tet: "Idade minimu tinan 21 ho karta kondusaun ne'ebé válidu ba tinan 1 ka liu. Depózitu seguransa fila fali depois inspesaun entrega. Gasolina tenke fila hanesan bainhira simu. Fila tarde selu tuir oras. Kansela livre to'o oras 24 molok foti kareta.",
  pt: "Idade mínima de 21 anos com carta de condução válida há pelo menos 1 ano. A caução reembolsável é devolvida após a inspeção de devolução. O combustível deve ser devolvido ao nível em que foi entregue. Atrasos são cobrados por hora extra. Cancelamento gratuito até 24 horas antes da recolha.",
  id: "Usia minimal 21 tahun dengan SIM yang berlaku minimal 1 tahun. Deposit jaminan dikembalikan setelah inspeksi pengembalian. Bahan bakar dikembalikan pada level saat serah terima. Keterlambatan dikenakan biaya per jam. Pembatalan gratis hingga 24 jam sebelum pengambilan.",
};

const BASE_VEHICLES: SeedVehicle[] = [
  {
    plateNumber: "TL-SAMPLE-01",
    brand: "Toyota",
    model: "Yaris",
    year: 2021,
    category: "ECONOMY",
    transmission: "AUTOMATIC",
    seatCapacity: 5,
    basePricePerDay: "25.00",
    overtimePricePerHour: "3.00",
    depositAmount: "150.00",
    bufferHours: 2,
    currentOdometer: 28400,
    stnkExpiry: "2027-06-30",
    insuranceExpiry: "2027-05-31",
    description: {
      en: "Compact and fuel-efficient hatchback, ideal for getting around Dili and short trips.",
      tet: "Kareta ki'ik ne'ebé poupa gasolina, di'ak ba lao iha Dili no viajen badak.",
      pt: "Hatchback compacto e económico, ideal para circular em Díli e fazer viagens curtas.",
      id: "Hatchback kompak dan irit bahan bakar, cocok untuk keliling Dili dan perjalanan singkat.",
    },
    images: [],
  },
  {
    plateNumber: "TL-SAMPLE-02",
    brand: "Mazda",
    model: "Mazda2",
    year: 2020,
    category: "ECONOMY",
    transmission: "AUTOMATIC",
    seatCapacity: 5,
    basePricePerDay: "28.00",
    overtimePricePerHour: "3.00",
    depositAmount: "150.00",
    bufferHours: 2,
    currentOdometer: 36200,
    stnkExpiry: "2027-04-30",
    insuranceExpiry: "2027-04-15",
    description: {
      en: "Stylish, nimble city car with a comfortable cabin and great fuel economy.",
      tet: "Kareta sidade ne'ebé moos no lais, ho laran komodu no poupa gasolina.",
      pt: "Citadino elegante e ágil, com habitáculo confortável e excelente economia de combustível.",
      id: "Mobil kota yang bergaya dan lincah dengan kabin nyaman serta hemat bahan bakar.",
    },
    images: [],
  },
  {
    plateNumber: "TL-SAMPLE-03",
    brand: "Mazda",
    model: "CX-5",
    year: 2019,
    category: "SUV",
    transmission: "AUTOMATIC",
    seatCapacity: 5,
    basePricePerDay: "55.00",
    overtimePricePerHour: "6.00",
    depositAmount: "300.00",
    bufferHours: 3,
    currentOdometer: 52100,
    stnkExpiry: "2027-08-31",
    insuranceExpiry: "2027-07-31",
    description: {
      en: "Refined compact SUV with a premium interior and confident handling on both highway and mountain roads.",
      tet: "SUV ki'ik ne'ebé di'ak ho laran luksu no kontrola di'ak iha estrada boot no foho.",
      pt: "SUV compacto requintado, com interior premium e condução segura tanto em autoestrada como em estradas de montanha.",
      id: "SUV kompak elegan dengan interior premium dan kemudi mantap di jalan raya maupun jalan pegunungan.",
    },
    images: [],
  },
  {
    plateNumber: "TL-SAMPLE-04",
    brand: "Daihatsu",
    model: "Terrios",
    year: 2019,
    category: "SUV",
    transmission: "MANUAL",
    seatCapacity: 7,
    basePricePerDay: "40.00",
    overtimePricePerHour: "5.00",
    depositAmount: "200.00",
    bufferHours: 2,
    currentOdometer: 61800,
    stnkExpiry: "2027-03-31",
    insuranceExpiry: "2027-03-15",
    description: {
      en: "Tough, practical 7-seater with high ground clearance — a Timor favourite for family trips and country roads.",
      tet: "Kareta ho asentu hitu ne'ebé forte no prátiku, aas husi rai — ema Timor hakarak ba viajen família no dalan area rural.",
      pt: "Robusto e prático, com 7 lugares e grande distância ao solo — um favorito em Timor para viagens em família e estradas do interior.",
      id: "7-seater tangguh dan praktis dengan ground clearance tinggi — favorit di Timor untuk perjalanan keluarga dan jalan pedesaan.",
    },
    images: [],
  },
  {
    plateNumber: "TL-SAMPLE-05",
    brand: "Mitsubishi",
    model: "Pajero Sport",
    year: 2021,
    category: "SUV",
    transmission: "AUTOMATIC",
    seatCapacity: 7,
    basePricePerDay: "85.00",
    overtimePricePerHour: "9.00",
    depositAmount: "400.00",
    bufferHours: 3,
    currentOdometer: 24500,
    stnkExpiry: "2027-09-30",
    insuranceExpiry: "2027-08-31",
    description: {
      en: "Powerful 4x4 SUV with room for seven — built for long distances and rough terrain across Timor-Leste.",
      tet: "SUV 4x4 ho forsa boot no fatin ba ema hitu — halo ba distánsia dook no rai todan iha Timor-Leste.",
      pt: "SUV 4x4 potente com espaço para sete — feito para longas distâncias e terrenos difíceis em Timor-Leste.",
      id: "SUV 4x4 bertenaga dengan kapasitas tujuh orang — dibuat untuk jarak jauh dan medan berat di Timor-Leste.",
    },
    images: [],
  },
  {
    plateNumber: "TL-SAMPLE-06",
    brand: "Toyota",
    model: "Hilux Double Cab 4x4",
    year: 2021,
    category: "PICKUP",
    transmission: "MANUAL",
    seatCapacity: 5,
    basePricePerDay: "75.00",
    overtimePricePerHour: "8.00",
    depositAmount: "350.00",
    bufferHours: 3,
    currentOdometer: 41300,
    stnkExpiry: "2027-07-31",
    insuranceExpiry: "2027-06-30",
    description: {
      en: "The legendary double-cab 4x4 pickup — reliable on any road with a load bed for cargo and gear.",
      tet: "Pikap 4x4 double cab ne'ebé famozu — fiar iha dalan hotu ho fatin ba lori sasán.",
      pt: "A lendária pick-up 4x4 de cabine dupla — fiável em qualquer estrada, com caixa de carga para bagagem e equipamento.",
      id: "Pikap double cab 4x4 yang legendaris — andal di segala medan dengan bak muatan untuk barang dan perlengkapan.",
    },
    images: [],
  },
  {
    plateNumber: "TL-SAMPLE-07",
    brand: "Toyota",
    model: "HiAce",
    year: 2019,
    category: "VAN",
    transmission: "MANUAL",
    seatCapacity: 12,
    basePricePerDay: "70.00",
    overtimePricePerHour: "8.00",
    depositAmount: "300.00",
    bufferHours: 3,
    currentOdometer: 73900,
    stnkExpiry: "2027-05-31",
    insuranceExpiry: "2027-05-15",
    description: {
      en: "Spacious 12-seat van for group tours, airport transfers and business trips.",
      tet: "Van luan ho asentu 12 ba tur grupu, transporte aeroportu no viajen negósiu.",
      pt: "Carrinha espaçosa de 12 lugares para excursões em grupo, transferes de aeroporto e viagens de negócios.",
      id: "Van luas 12 kursi untuk tur rombongan, antar-jemput bandara, dan perjalanan bisnis.",
    },
    images: [],
  },
  {
    plateNumber: "TL-SAMPLE-08",
    brand: "Mercedes-Benz",
    model: "C-Class",
    year: 2018,
    category: "LUXURY",
    transmission: "AUTOMATIC",
    seatCapacity: 5,
    basePricePerDay: "80.00",
    overtimePricePerHour: "9.00",
    depositAmount: "500.00",
    bufferHours: 3,
    currentOdometer: 47600,
    stnkExpiry: "2027-10-31",
    insuranceExpiry: "2027-09-30",
    description: {
      en: "Executive sedan for business travel, events and arrivals in style, with or without a driver.",
      tet: "Sedan ezekutivu ba viajen negósiu, eventu no tama ho estilu, ho drivér ka la ho drivér.",
      pt: "Berlina executiva para viagens de negócios, eventos e chegadas com estilo, com ou sem motorista.",
      id: "Sedan eksekutif untuk perjalanan bisnis, acara, dan kedatangan penuh gaya, dengan atau tanpa sopir.",
    },
    images: [],
  },
];

/** The catalog with free-licence photos attached (matched by plate number). */
export const VEHICLES: SeedVehicle[] = BASE_VEHICLES.map((v) => ({
  ...v,
  images: PHOTOS[v.plateNumber] ?? [],
}));
