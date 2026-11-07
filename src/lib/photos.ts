// Photos used on the marketing site. All are openly licensed, and the credits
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
      license: "CC BY 2.0",
      licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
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
} satisfies Record<string, Photo>;

export const PHOTO_CREDITS: PhotoCredit[] = [SHOWROOM_CREDIT, ...Object.values(CAR_PHOTOS).map((photo) => photo.credit)];

/** `srcset` for one format, e.g. "/photos/ferrari-458-320.avif 320w, …". */
export function photoSrcSet(name: string, widths: readonly number[], format: "avif" | "webp"): string {
  return widths.map((width) => `/photos/${name}-${width}.${format} ${width}w`).join(", ");
}
