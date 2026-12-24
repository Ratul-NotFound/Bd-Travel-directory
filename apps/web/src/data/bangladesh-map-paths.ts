import type { Division, LocalizedText } from "@64places/schema";

export const MAP_VIEWBOX = { width: 680, height: 860 } as const;

export const DIVISION_CODES = [
  "dhaka",
  "chattogram",
  "rajshahi",
  "khulna",
  "barishal",
  "sylhet",
  "rangpur",
  "mymensingh",
] as const satisfies readonly Division[];

export interface DivisionMapMeta {
  code: Division;
  name: LocalizedText;
  /** Semantic CSS custom property tint token for light/dark contrast harmony */
  accentVar: string;
  fillClass: string;
  badgeVariant: "river" | "paddy" | "terracotta" | "brass" | "neutral";
}

export const DIVISION_META: Record<Division, DivisionMapMeta> = {
  dhaka: {
    code: "dhaka",
    name: { en: "Dhaka", bn: "ঢাকা" },
    accentVar: "var(--accent-terracotta)",
    fillClass: "div-dhaka",
    badgeVariant: "terracotta",
  },
  chattogram: {
    code: "chattogram",
    name: { en: "Chattogram", bn: "চট্টগ্রাম" },
    accentVar: "var(--accent-river)",
    fillClass: "div-chattogram",
    badgeVariant: "river",
  },
  rajshahi: {
    code: "rajshahi",
    name: { en: "Rajshahi", bn: "রাজশাহী" },
    accentVar: "var(--accent-brass)",
    fillClass: "div-rajshahi",
    badgeVariant: "brass",
  },
  khulna: {
    code: "khulna",
    name: { en: "Khulna", bn: "খুলনা" },
    accentVar: "var(--accent-paddy)",
    fillClass: "div-khulna",
    badgeVariant: "paddy",
  },
  barishal: {
    code: "barishal",
    name: { en: "Barishal", bn: "বরিশাল" },
    accentVar: "var(--accent-river)",
    fillClass: "div-barishal",
    badgeVariant: "river",
  },
  sylhet: {
    code: "sylhet",
    name: { en: "Sylhet", bn: "সিলেট" },
    accentVar: "var(--accent-paddy)",
    fillClass: "div-sylhet",
    badgeVariant: "paddy",
  },
  rangpur: {
    code: "rangpur",
    name: { en: "Rangpur", bn: "রংপুর" },
    accentVar: "var(--accent-brass)",
    fillClass: "div-rangpur",
    badgeVariant: "brass",
  },
  mymensingh: {
    code: "mymensingh",
    name: { en: "Mymensingh", bn: "ময়মনসিংহ" },
    accentVar: "var(--accent-terracotta)",
    fillClass: "div-mymensingh",
    badgeVariant: "terracotta",
  },
};

export interface MapDistrictShape {
  slug: string;
  division: Division;
  name: LocalizedText;
  path: string;
  centroid: { x: number; y: number };
}

export interface MapRiverPath {
  id: string;
  name: LocalizedText;
  d: string;
}

export const BANGLADESH_SILHOUETTE_PATH =
  "M107.4,41.9L132.7,61.7L164.1,85.4L188.2,76.1L229.1,94.6L271.3,101.1L287,140.6L279.8,180.1L285.8,211.6L328,218.2L368.9,231.4L409.9,228.7L453.3,226.1L501.5,228.7L544.8,232.7L590.6,251.1L588.2,277.4L566.5,303.7L542.4,345.8L506.3,366.9L470.1,374.8L450.9,403.7L458.1,443.2L462.9,487.9L491.8,501L482.2,530L513.5,485.2L535.2,440.5L566.5,456.3L581,501L595.5,556.3L605.1,608.9L614.7,666.8L600.3,706.2L578.6,751L578.6,814.1L560.5,795.7L542.4,748.3L530.4,706.2L520.7,658.9L506.3,616.8L482.2,572.1L462.9,537.9L434,564.2L414.7,595.7L397.8,629.9L381,664.1L361.7,645.7L318.3,677.3L289.4,664.1L255.7,679.9L221.9,693.1L188.2,695.7L173.7,637.8L171.3,572.1L161.7,514.2L144.8,466.8L123.1,414.2L137.6,377.4L99,340.6L62.9,309L74.9,274.8L108.6,256.4L142.4,222.2L120.7,185.3L94.2,143.2L77.3,98.5L87,64.3Z";

export const BANGLADESH_RIVER_PATHS: readonly MapRiverPath[] = [
  {
    id: "jamuna",
    name: { en: "Jamuna", bn: "যমুনা" },
    d: "M270.1,119.6Q267.7,159 262.9,185.3Q258.1,211.6 261.7,237.9Q265.3,264.3 268.9,291.9Q272.5,319.5 271.3,347.1Q270.1,374.8 271.3,394.5L272.5,414.2",
  },
  {
    id: "padma",
    name: { en: "Padma", bn: "পদ্মা" },
    d: "M67.7,309Q127.9,337.9 156.8,356.3Q185.8,374.8 215.9,389.2Q246,403.7 259.3,409Q272.5,414.2 301.4,433.9Q330.4,453.7 352,470.8Q373.7,487.9 377.4,519.4Q381,551 385.8,585.2L390.6,619.4",
  },
  {
    id: "meghna",
    name: { en: "Meghna", bn: "মেঘনা" },
    d: "M528,248.5Q470.1,274.8 455.7,298.5Q441.2,322.1 429.2,351.1Q417.1,380 396.6,407.6Q376.1,435.3 374.9,461.6L373.7,487.9",
  },
  {
    id: "karnaphuli",
    name: { en: "Karnaphuli", bn: "কর্ণফুলী" },
    d: "M573.8,535.2Q561.7,564.2 550.9,577.3Q540,590.5 526.8,603.6L513.5,616.8",
  },
];

/**
 * Clipped Voronoi polygons derived from official lat/lng coordinates of all 64 districts.
 * Apply `BANGLADESH_SILHOUETTE_PATH` as a `<clipPath>` so coastal/border edges remain crisp
 * with zero gaps or pairwise interior overlap.
 */
export const BANGLADESH_MAP_DISTRICTS: readonly MapDistrictShape[] = [
  {
    slug: "bagerhat",
    division: "khulna",
    name: { en: "Bagerhat", bn: "বাগেরহাট" },
    centroid: { x: 256.4, y: 583.7 },
    path: "M227.7,587.4L267.8,538L296.4,540.8L263.4,613.2L223.2,637.9Z",
  },
  {
    slug: "bandarban",
    division: "chattogram",
    name: { en: "Bandarban", bn: "বান্দরবান" },
    centroid: { x: 572.7, y: 637.7 },
    path: "M518.9,664.4L547.5,593.8L620.1,588.1L624.8,676.5L621.1,690.3Z",
  },
  {
    slug: "barguna",
    division: "barishal",
    name: { en: "Barguna", bn: "বরগুনা" },
    centroid: { x: 276.6, y: 646.4 },
    path: "M223.2,637.9L263.4,613.2L309.2,598.1L417.4,699.2L388,768.4L182.6,708.1Z",
  },
  {
    slug: "barishal",
    division: "barishal",
    name: { en: "Barishal", bn: "বরিশাল" },
    centroid: { x: 344.4, y: 547.5 },
    path: "M340.2,578.6L319.3,529.7L347.3,520.7L360.3,522.4L361.2,524.1L358.1,579.7Z",
  },
  {
    slug: "bhola",
    division: "barishal",
    name: { en: "Bhola", bn: "ভোলা" },
    centroid: { x: 387, y: 572.2 },
    path: "M407.7,553.7L434.6,614.2L426.3,640.6L358.1,579.7L361.2,524.1Z",
  },
  {
    slug: "bogura",
    division: "rajshahi",
    name: { en: "Bogura", bn: "বগুড়া" },
    centroid: { x: 226.5, y: 275.5 },
    path: "M220.2,317.2L200.1,301.1L195.4,266.3L218.2,237L253.8,248.5L259.8,287.1Z",
  },
  {
    slug: "brahmanbaria",
    division: "chattogram",
    name: { en: "Brahmanbaria", bn: "ব্রাহ্মণবাড়িয়া" },
    centroid: { x: 433.2, y: 387.9 },
    path: "M406.8,363.5L430,348.9L517,407.4L521,412.1L520.3,412.8L411.8,426.5Z",
  },
  {
    slug: "chandpur",
    division: "chattogram",
    name: { en: "Chandpur", bn: "চাঁদপুর" },
    centroid: { x: 388.1, y: 484.7 },
    path: "M366.3,469.8L402.5,454.5L419.8,490L364.3,517.6Z",
  },
  {
    slug: "chapainawabganj",
    division: "rajshahi",
    name: { en: "Chapainawabganj", bn: "চাঁপাইনবাবগঞ্জ" },
    centroid: { x: 97.8, y: 294.8 },
    path: "M110.5,238.6L114.5,244.1L131.1,294.5L72.4,373.7L49.8,304L56.8,221.4Z",
  },
  {
    slug: "chattogram",
    division: "chattogram",
    name: { en: "Chattogram", bn: "চট্টগ্রাম" },
    centroid: { x: 515.1, y: 595.5 },
    path: "M426.2,684.7L426.3,640.6L434.6,614.2L472.7,567.7L509.8,547.8L547.5,593.8L518.9,664.4Z",
  },
  {
    slug: "chuadanga",
    division: "khulna",
    name: { en: "Chuadanga", bn: "চুয়াডাঙ্গা" },
    centroid: { x: 158.8, y: 443.2 },
    path: "M161.7,401.2L183.7,422.7L166,475.6L127.2,503.7L115.4,506.4L108.5,485Z",
  },
  {
    slug: "comilla",
    division: "chattogram",
    name: { en: "Cumilla", bn: "কুমিল্লা" },
    centroid: { x: 433.1, y: 457 },
    path: "M495,467.3L433.6,494.7L425.8,493.8L419.8,490L402.5,454.5L404.6,433.1L411.8,426.5L520.3,412.8Z",
  },
  {
    slug: "coxs-bazar",
    division: "chattogram",
    name: { en: "Cox's Bazar", bn: "কক্সবাজার" },
    centroid: { x: 562.1, y: 722.9 },
    path: "M417.4,699.2L426.2,684.7L518.9,664.4L621.1,690.3L585.4,826.4L388,768.4Z",
  },
  {
    slug: "dhaka",
    division: "dhaka",
    name: { en: "Dhaka", bn: "ঢাকা" },
    centroid: { x: 342.2, y: 412.2 },
    path: "M371.7,412.9L320,435.8L325.3,396.9L365.3,398.4Z",
  },
  {
    slug: "dinajpur",
    division: "rangpur",
    name: { en: "Dinajpur", bn: "দিনাজপুর" },
    centroid: { x: 142.8, y: 176.9 },
    path: "M132.6,141.6L174.1,168.6L179.1,192.2L110.5,238.6L56.8,221.4L61.2,169.2Z",
  },
  {
    slug: "faridpur",
    division: "dhaka",
    name: { en: "Faridpur", bn: "ফরিদপুর" },
    centroid: { x: 286, y: 447.3 },
    path: "M278.8,414.1L319.3,437.1L320.4,452.2L286.2,476.7L275.9,476.5L261.2,466.3L254.3,443.8Z",
  },
  {
    slug: "feni",
    division: "chattogram",
    name: { en: "Feni", bn: "ফেনী" },
    centroid: { x: 474.4, y: 521.4 },
    path: "M510.3,546.9L509.8,547.8L472.7,567.7L433.6,494.7L495,467.3Z",
  },
  {
    slug: "gaibandha",
    division: "rangpur",
    name: { en: "Gaibandha", bn: "গাইবান্ধা" },
    centroid: { x: 245.1, y: 210.6 },
    path: "M238,177.1L301.7,187.7L270.2,234.2L253.8,248.5L218.2,237L199.9,199.7Z",
  },
  {
    slug: "gazipur",
    division: "dhaka",
    name: { en: "Gazipur", bn: "গাজীপুর" },
    centroid: { x: 346, y: 370.8 },
    path: "M316.8,373.4L337.1,336.1L345.1,336.1L375.1,359.4L365.3,398.4L325.3,396.9Z",
  },
  {
    slug: "gopalganj",
    division: "dhaka",
    name: { en: "Gopalganj", bn: "গোপালগঞ্জ" },
    centroid: { x: 282.3, y: 513.5 },
    path: "M253.6,514.7L275.9,476.5L286.2,476.7L311.6,529.8L301.5,539.2L296.4,540.8L267.8,538Z",
  },
  {
    slug: "habiganj",
    division: "sylhet",
    name: { en: "Habiganj", bn: "হবিগঞ্জ" },
    centroid: { x: 464.4, y: 332.4 },
    path: "M437.6,291.4L478.8,290.2L517,407.4L430,348.9L435.6,293.9Z",
  },
  {
    slug: "jamalpur",
    division: "mymensingh",
    name: { en: "Jamalpur", bn: "জামালপুর" },
    centroid: { x: 284, y: 272.3 },
    path: "M319.5,276.4L307,307.8L259.8,287.1L253.8,248.5L270.2,234.2Z",
  },
  {
    slug: "jashore",
    division: "khulna",
    name: { en: "Jashore", bn: "যশোর" },
    centroid: { x: 192.1, y: 497 },
    path: "M127.2,503.7L166,475.6L208.3,469.1L222,476.9L223.3,517.1L210.5,529Z",
  },
  {
    slug: "jhalokathi",
    division: "barishal",
    name: { en: "Jhalokathi", bn: "ঝালকাঠি" },
    centroid: { x: 319.3, y: 559.6 },
    path: "M301.5,539.2L311.6,529.8L319.3,529.7L340.2,578.6L315.2,589.3Z",
  },
  {
    slug: "jhenaidah",
    division: "khulna",
    name: { en: "Jhenaidah", bn: "ঝিনাইদহ" },
    centroid: { x: 194.4, y: 447.2 },
    path: "M208.3,469.1L166,475.6L183.7,422.7L220,419.6Z",
  },
  {
    slug: "joypurhat",
    division: "rajshahi",
    name: { en: "Joypurhat", bn: "জয়পুরহাট" },
    centroid: { x: 175.4, y: 231.6 },
    path: "M199.9,199.7L218.2,237L195.4,266.3L114.5,244.1L110.5,238.6L179.1,192.2Z",
  },
  {
    slug: "khagrachari",
    division: "chattogram",
    name: { en: "Khagrachari", bn: "খাগড়াছড়ি" },
    centroid: { x: 541.7, y: 497.4 },
    path: "M510.3,546.9L495,467.3L520.3,412.8L521,412.1L610.2,399.7L615.8,506.6Z",
  },
  {
    slug: "khulna",
    division: "khulna",
    name: { en: "Khulna", bn: "খুলনা" },
    centroid: { x: 237.6, y: 542.3 },
    path: "M210.5,529L223.3,517.1L253.6,514.7L267.8,538L227.7,587.4Z",
  },
  {
    slug: "kishoreganj",
    division: "dhaka",
    name: { en: "Kishoreganj", bn: "কিশোরগঞ্জ" },
    centroid: { x: 396.6, y: 328.8 },
    path: "M378,301L435.6,293.9L430,348.9L406.8,363.5L375.1,359.4L345.1,336.1Z",
  },
  {
    slug: "kurigram",
    division: "rangpur",
    name: { en: "Kurigram", bn: "কুড়িগ্রাম" },
    centroid: { x: 259.9, y: 143.4 },
    path: "M370.4,155.6L301.7,187.7L238,177.1L230.8,140.2L262.6,86L267.5,87.7L383.5,141.5Z",
  },
  {
    slug: "kushtia",
    division: "khulna",
    name: { en: "Kushtia", bn: "কুষ্টিয়া" },
    centroid: { x: 184.2, y: 397.2 },
    path: "M159.4,369.7L175.5,366.3L222.7,414.3L221.3,418.7L220,419.6L183.7,422.7L161.7,401.2L153.7,375.4Z",
  },
  {
    slug: "lakshmipur",
    division: "chattogram",
    name: { en: "Lakshmipur", bn: "লক্ষ্মীপুর" },
    centroid: { x: 397.7, y: 521 },
    path: "M364.3,517.6L419.8,490L425.8,493.8L407.7,553.7L361.2,524.1L360.3,522.4Z",
  },
  {
    slug: "lalmonirhat",
    division: "rangpur",
    name: { en: "Lalmonirhat", bn: "লালমনিরহাট" },
    centroid: { x: 212, y: 110.8 },
    path: "M230.8,140.2L188.8,138.7L179.7,79.5L189.3,60.9L262.6,86Z",
  },
  {
    slug: "madaripur",
    division: "dhaka",
    name: { en: "Madaripur", bn: "মাদারীপুর" },
    centroid: { x: 317.3, y: 493.7 },
    path: "M311.6,529.8L286.2,476.7L320.4,452.2L322.4,453.4L324.5,455.3L347.3,520.7L319.3,529.7Z",
  },
  {
    slug: "magura",
    division: "khulna",
    name: { en: "Magura", bn: "মাগুরা" },
    centroid: { x: 232, y: 452 },
    path: "M222,476.9L208.3,469.1L220,419.6L221.3,418.7L254.3,443.8L261.2,466.3Z",
  },
  {
    slug: "manikganj",
    division: "dhaka",
    name: { en: "Manikganj", bn: "মানিকগঞ্জ" },
    centroid: { x: 300.8, y: 401.7 },
    path: "M316.8,373.4L325.3,396.9L320,435.8L319.3,437.1L278.8,414.1L268.8,382.8Z",
  },
  {
    slug: "meherpur",
    division: "khulna",
    name: { en: "Meherpur", bn: "মেহেরপুর" },
    centroid: { x: 142.2, y: 404.4 },
    path: "M153.7,375.4L161.7,401.2L108.5,485L74,378.7Z",
  },
  {
    slug: "moulvibazar",
    division: "sylhet",
    name: { en: "Moulvibazar", bn: "মৌলভীবাজার" },
    centroid: { x: 518.6, y: 321.4 },
    path: "M521,412.1L517,407.4L478.8,290.2L483.4,287.5L605.5,312.3L610.2,399.7Z",
  },
  {
    slug: "munshiganj",
    division: "dhaka",
    name: { en: "Munshiganj", bn: "মুন্সীগঞ্জ" },
    centroid: { x: 371.7, y: 449.9 },
    path: "M324.5,455.3L322.4,453.4L393.9,428.9L404.6,433.1L402.5,454.5L366.3,469.8Z",
  },
  {
    slug: "mymensingh",
    division: "mymensingh",
    name: { en: "Mymensingh", bn: "ময়মনসিংহ" },
    centroid: { x: 343.3, y: 292.6 },
    path: "M350,237.5L378,301L345.1,336.1L337.1,336.1L307.2,308.3L307,307.8L319.5,276.4Z",
  },
  {
    slug: "naogaon",
    division: "rajshahi",
    name: { en: "Naogaon", bn: "নওগাঁ" },
    centroid: { x: 158.7, y: 279.5 },
    path: "M195.4,266.3L200.1,301.1L151.7,309.3L131.1,294.5L114.5,244.1Z",
  },
  {
    slug: "narail",
    division: "khulna",
    name: { en: "Narail", bn: "নড়াইল" },
    centroid: { x: 244.9, y: 491.4 },
    path: "M223.3,517.1L222,476.9L261.2,466.3L275.9,476.5L253.6,514.7Z",
  },
  {
    slug: "narayanganj",
    division: "dhaka",
    name: { en: "Narayanganj", bn: "নারায়ণগঞ্জ" },
    centroid: { x: 353.1, y: 432.8 },
    path: "M393.9,428.9L322.4,453.4L320.4,452.2L319.3,437.1L320,435.8L371.7,412.9Z",
  },
  {
    slug: "narsingdi",
    division: "dhaka",
    name: { en: "Narsingdi", bn: "নরসিংদী" },
    centroid: { x: 390.2, y: 394.7 },
    path: "M375.1,359.4L406.8,363.5L411.8,426.5L404.6,433.1L393.9,428.9L371.7,412.9L365.3,398.4Z",
  },
  {
    slug: "natore",
    division: "rajshahi",
    name: { en: "Natore", bn: "নাটোর" },
    centroid: { x: 184.6, y: 332.3 },
    path: "M221.5,342.2L175.5,366.3L159.4,369.7L151.7,309.3L200.1,301.1L220.2,317.2Z",
  },
  {
    slug: "netrokona",
    division: "mymensingh",
    name: { en: "Netrokona", bn: "নেত্রকোনা" },
    centroid: { x: 394.6, y: 264.2 },
    path: "M437.6,291.4L435.6,293.9L378,301L350,237.5L370.4,155.6L383.5,141.5L390.9,144.9Z",
  },
  {
    slug: "nilphamari",
    division: "rangpur",
    name: { en: "Nilphamari", bn: "নীলফামারী" },
    centroid: { x: 164, y: 125.6 },
    path: "M143.2,104.1L179.7,79.5L188.8,138.7L174.1,168.6L132.6,141.6Z",
  },
  {
    slug: "noakhali",
    division: "chattogram",
    name: { en: "Noakhali", bn: "নোয়াখালী" },
    centroid: { x: 430.3, y: 537.3 },
    path: "M425.8,493.8L433.6,494.7L472.7,567.7L434.6,614.2L407.7,553.7Z",
  },
  {
    slug: "pabna",
    division: "rajshahi",
    name: { en: "Pabna", bn: "পাবনা" },
    centroid: { x: 216, y: 374.7 },
    path: "M247.5,366.8L250,373.3L222.7,414.3L175.5,366.3L221.5,342.2Z",
  },
  {
    slug: "panchagarh",
    division: "rangpur",
    name: { en: "Panchagarh", bn: "পঞ্চগড়" },
    centroid: { x: 120.1, y: 77.1 },
    path: "M179.7,79.5L143.2,104.1L69.3,83.8L78.4,53.2L99.7,30.3L189.3,60.9Z",
  },
  {
    slug: "patuakhali",
    division: "barishal",
    name: { en: "Patuakhali", bn: "পটুয়াখালী" },
    centroid: { x: 359.2, y: 614.5 },
    path: "M426.2,684.7L417.4,699.2L309.2,598.1L315.2,589.3L340.2,578.6L358.1,579.7L426.3,640.6Z",
  },
  {
    slug: "pirojpur",
    division: "barishal",
    name: { en: "Pirojpur", bn: "পিরোজপুর" },
    centroid: { x: 293, y: 580.4 },
    path: "M301.5,539.2L315.2,589.3L309.2,598.1L263.4,613.2L296.4,540.8Z",
  },
  {
    slug: "rajbari",
    division: "dhaka",
    name: { en: "Rajbari", bn: "রাজবাড়ী" },
    centroid: { x: 252.2, y: 409.2 },
    path: "M250,373.3L268.8,382.8L278.8,414.1L254.3,443.8L221.3,418.7L222.7,414.3Z",
  },
  {
    slug: "rajshahi",
    division: "rajshahi",
    name: { en: "Rajshahi", bn: "রাজশাহী" },
    centroid: { x: 133.7, y: 337.5 },
    path: "M131.1,294.5L151.7,309.3L159.4,369.7L153.7,375.4L74,378.7L72.4,373.7Z",
  },
  {
    slug: "rangamati",
    division: "chattogram",
    name: { en: "Rangamati", bn: "রাঙামাটি" },
    centroid: { x: 561.6, y: 559.6 },
    path: "M547.5,593.8L509.8,547.8L510.3,546.9L615.8,506.6L620.1,588.1Z",
  },
  {
    slug: "rangpur",
    division: "rangpur",
    name: { en: "Rangpur", bn: "রংপুর" },
    centroid: { x: 205.4, y: 166.9 },
    path: "M188.8,138.7L230.8,140.2L238,177.1L199.9,199.7L179.1,192.2L174.1,168.6Z",
  },
  {
    slug: "satkhira",
    division: "khulna",
    name: { en: "Satkhira", bn: "সাতক্ষীরা" },
    centroid: { x: 195.1, y: 595.5 },
    path: "M115.4,506.4L127.2,503.7L210.5,529L227.7,587.4L223.2,637.9L182.6,708.1L180.7,707.6Z",
  },
  {
    slug: "shariatpur",
    division: "dhaka",
    name: { en: "Shariatpur", bn: "শরীয়তপুর" },
    centroid: { x: 349.7, y: 487.6 },
    path: "M324.5,455.3L366.3,469.8L364.3,517.6L360.3,522.4L347.3,520.7Z",
  },
  {
    slug: "sherpur",
    division: "mymensingh",
    name: { en: "Sherpur", bn: "শেরপুর" },
    centroid: { x: 312.3, y: 238.5 },
    path: "M350,237.5L319.5,276.4L270.2,234.2L301.7,187.7L370.4,155.6Z",
  },
  {
    slug: "sirajganj",
    division: "rajshahi",
    name: { en: "Sirajganj", bn: "সিরাজগঞ্জ" },
    centroid: { x: 257.6, y: 322.8 },
    path: "M307,307.8L307.2,308.3L247.5,366.8L221.5,342.2L220.2,317.2L259.8,287.1Z",
  },
  {
    slug: "sunamganj",
    division: "sylhet",
    name: { en: "Sunamganj", bn: "সুনামগঞ্জ" },
    centroid: { x: 461.9, y: 255.8 },
    path: "M483.4,287.5L478.8,290.2L437.6,291.4L390.9,144.9L516.6,203.2Z",
  },
  {
    slug: "sylhet",
    division: "sylhet",
    name: { en: "Sylhet", bn: "সিলেট" },
    centroid: { x: 539.3, y: 266.8 },
    path: "M483.4,287.5L516.6,203.2L601.9,242.8L605.5,312.3Z",
  },
  {
    slug: "tangail",
    division: "dhaka",
    name: { en: "Tangail", bn: "টাঙ্গাইল" },
    centroid: { x: 295.2, y: 350.7 },
    path: "M307.2,308.3L337.1,336.1L316.8,373.4L268.8,382.8L250,373.3L247.5,366.8Z",
  },
  {
    slug: "thakurgaon",
    division: "rangpur",
    name: { en: "Thakurgaon", bn: "ঠাকুরগাঁও" },
    centroid: { x: 109.6, y: 118.7 },
    path: "M143.2,104.1L132.6,141.6L61.2,169.2L68.1,88L69.3,83.8Z",
  },
];
