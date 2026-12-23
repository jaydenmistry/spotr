// Photos of the sample cars and the showroom. All are openly licensed, and the credits
// on /data-sources are a condition of those licenses, so every photo needs one.
// Files live in public/photos as `<name>-<width>.avif` and `.webp`.

export interface PhotoCredit {
  subject: string;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
}

export interface Photo {
  name: string;
  widths: readonly number[];
  /** Width divided by height, so the page can reserve space before it loads. */
  ratio: number;
  alt: string;
  credit: PhotoCredit;
}

const COMMONS = "https://commons.wikimedia.org/wiki/File:";
const BY_SA_4 = { license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" };
const BY_2 = { license: "CC BY 2.0", licenseUrl: "https://creativecommons.org/licenses/by/2.0/" };
const CC0 = { license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/" };

export const SHOWROOM_CREDIT: PhotoCredit = {
  subject: "Showroom at night, Munich",
  author: "Diego Delso, delso.photo",
  license: "CC BY-SA 3.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
  sourceUrl: `${COMMONS}Concesionario_de_Mercedes-Benz,_M%C3%BAnich,_Alemania,_2013-03-30,_DD_25.JPG`,
};

const car = (name: string, alt: string, credit: PhotoCredit, widths: readonly number[] = [320, 960]): Photo => ({
  name,
  widths,
  ratio: 1.6,
  alt,
  credit,
});

export const CAR_PHOTOS = {
  ferrari: car(
    "ferrari-458",
    "Yellow Ferrari 458 Italia in a dark room",
    {
      subject: "Ferrari 458 Italia",
      author: "Rahil Rupawala",
      ...BY_2,
      sourceUrl: `${COMMONS}2009_Ferrari_458_Italia_Museo_Nazionale_dell%27Automobile_Torino_01.jpg`,
    },
    [320, 960, 1600]
  ),
  mclaren: car("mclaren-720s", "Red McLaren 720S in a parking lot", {
    subject: "McLaren 720S",
    author: "Kevauto",
    ...BY_SA_4,
    sourceUrl: `${COMMONS}2018_McLaren_720S_front,_Hagerty_6.1.19.jpg`,
  }),
  porsche: car("porsche-911", "White Porsche 911 Carrera S in a parking lot", {
    subject: "Porsche 911 Carrera S",
    author: "Alexander Migl",
    ...BY_SA_4,
    sourceUrl: `${COMMONS}Porsche_992_Carrera_S_coupe_IMG_5838.jpg`,
  }),
  corvette: car("chevrolet-corvette", "White Chevrolet Corvette Stingray at the curb", {
    subject: "Chevrolet Corvette Stingray",
    author: "MercurySable99",
    ...BY_SA_4,
    sourceUrl: `${COMMONS}2021_Chevrolet_Corvette_Stingray,_front_right,_08-30-2026.jpg`,
  }),
  tacoma: car("toyota-tacoma", "Blue Toyota Tacoma TRD Sport in a parking lot", {
    subject: "Toyota Tacoma TRD Sport",
    author: "Kevauto",
    ...BY_SA_4,
    sourceUrl: `${COMMONS}2018_Toyota_Tacoma_TRD_Sport_Double_Cab_3.5L_front,_Hagerty_6.1.19.jpg`,
  }),
  f150: car("ford-f150", "Black Ford F-150 XLT at the curb", {
    subject: "Ford F-150 XLT",
    author: "TaurusEmerald",
    ...BY_SA_4,
    sourceUrl: `${COMMONS}2022_Ford_F-150_XLT_Sonoma_2026.jpg`,
  }),
  m3: car("bmw-m3", "Orange BMW M3 Competition in a crosswalk", {
    subject: "BMW M3 Competition",
    author: "Oleg Yunakov",
    ...BY_SA_4,
    sourceUrl: `${COMMONS}A_BMW_M3.jpg`,
  }),
  miata: car("mazda-mx5", "Gray Mazda MX-5 Miata Club in a parking lot", {
    subject: "Mazda MX-5 Miata Club",
    author: "HJUdall",
    ...CC0,
    sourceUrl: `${COMMONS}20_Mazda_MX-5_Miata_Club.jpg`,
  }),
  c63: car("mercedes-c63", "Black Mercedes-AMG C 63 in a photo booth", {
    subject: "Mercedes-AMG C 63",
    author: "HJUdall",
    ...CC0,
    sourceUrl: `${COMMONS}18_Mercedes-AMG_C63_Base.jpg`,
  }),
  sti: car("subaru-wrx", "Blue Subaru WRX STI parked on grass", {
    subject: "Subaru WRX STI",
    author: "FotoSleuth",
    ...BY_2,
    sourceUrl: `${COMMONS}2014_Subaru_WRX_(VAF_MY15)_STI_sedan_(15880479021).jpg`,
  }),
  wrangler: car("jeep-wrangler", "Red Jeep Wrangler Rubicon on a street at night", {
    subject: "Jeep Wrangler Rubicon",
    author: "Christopher Ziemnowicz",
    ...BY_SA_4,
    sourceUrl: `${COMMONS}Jeep_Wrangler_Rubicon_(red)_on_Worth_Avenue_in_Palm_Beach_1of2.jpg`,
  }),
  rs5: car("audi-rs5", "Black Audi RS 5 Sportback in a garage", {
    subject: "Audi RS 5 Sportback",
    author: "Tokumeigakarinoaoshima",
    ...BY_SA_4,
    sourceUrl: `${COMMONS}Audi_RS5_Sportback_(3BA-F5DECL)_front.jpg`,
  }),
  fourRunner: car("toyota-4runner", "Green Toyota 4Runner TRD Pro", {
    subject: "Toyota 4Runner TRD Pro",
    author: "Jason Lawrence",
    ...BY_2,
    sourceUrl: `${COMMONS}Toyota_4Runner_TRD_Pro.jpg`,
  }),
} satisfies Record<string, Photo>;

export const PHOTO_CREDITS: PhotoCredit[] = [SHOWROOM_CREDIT, ...Object.values(CAR_PHOTOS).map((photo) => photo.credit)];

/** `srcset` for one format, e.g. "/photos/ferrari-458-320.avif 320w, …". */
export function photoSrcSet(name: string, widths: readonly number[], format: "avif" | "webp"): string {
  return widths.map((width) => `/photos/${name}-${width}.${format} ${width}w`).join(", ");
}
