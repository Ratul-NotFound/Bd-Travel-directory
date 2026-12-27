import { describe, expect, it } from "vitest";
import type { DistrictBundle } from "@64places/schema";
import { scoreDistrictBundle, PLACEHOLDER_PATTERNS } from "./audit-completeness.js";

function makeMedia(url: string) {
  return {
    url,
    alt: { en: "Verified landmark view", bn: "যাচাইকৃত দর্শনীয় স্থানের ছবি" },
    credit: "Wikimedia Commons Contributor (Wikimedia Commons)",
    license: "cc-by-sa" as const,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
    width: 1280,
    height: 720,
  };
}

function makeProductionBundle(): DistrictBundle {
  return {
    district: {
      slug: "sylhet",
      name: { en: "Sylhet", bn: "সিলেট" },
      division: "sylhet",
      tier: "flagship",
      tagline: { en: "Tea hills, swamp forest, and Sufi shrines", bn: "চা বাগান ও জলাবনের সিলেট" },
      knownFor: [{ en: "Ratargul Swamp Forest", bn: "রাতারগুল জলাবন" }],
      distanceFromDhakaKm: 245,
      coordinates: { lat: 24.8949, lng: 91.8687 },
      heroMedia: makeMedia("/images/photos/sylhet.webp"),
      introStory: {
        en: "Rich river valley heritage of northeastern Bengal.",
        bn: "উত্তর-পূর্ব বাংলার সমৃদ্ধ জনপদ।",
      },
      bestMonths: [10, 11, 12, 1, 2, 3],
      climateSummary: {
        en: "Pleasant winters and lush monsoon rains.",
        bn: "শীতকালে মনোরম ও বর্ষায় সবুজ।",
      },
      foreignVisitorInfo: {
        permitRequired: false,
        atmAndCashNote: { en: "ATMs in Zindabazar.", bn: "জিন্দাবাজারে এটিএম রয়েছে।" },
        networkCoverage: { en: "Strong 4G across city.", bn: "শহরে ভালো ৪জি।" },
        etiquetteAndSafety: { en: "Modest dress at shrines.", bn: "মাজারে শালীন পোশাক।" },
        touristPoliceContact: "+8801320160000",
      },
      upazilas: [
        { en: "Sylhet Sadar", bn: "সিলেট সদর" },
        { en: "Gowainghat", bn: "গোয়াইনঘাট" },
        { en: "Jaintiapur", bn: "জৈন্তাপুর" },
      ],
      localTransportGuide: {
        en: "Shared CNGs from Amberkhana cost BDT 50–100; reserved CNG to Ratargul is BDT 400.",
        bn: "আম্বরখানা থেকে রাতারগুল রিজার্ভ সিএনজি ৪০০ টাকা।",
      },
      dailyBudgetBdt: {
        budget: { min: 1500, max: 2400 },
        mid: { min: 3200, max: 5800 },
        luxury: { min: 9000, max: 22000 },
      },
      emergencyContacts: {
        touristPolice: "+8801320160000",
        districtHospital: "+880821713667",
      },
      directoryTags: ["nature", "haor", "food", "craft"],
      updatedAt: "2026-12-27",
      searchAliases: ["sylhet"],
    },
    places: [
      {
        slug: "ratargul-swamp-forest",
        districtSlug: "sylhet",
        name: { en: "Ratargul Swamp Forest", bn: "রাতারগুল জলাবন" },
        category: "nature",
        coordinates: { lat: 25.0112, lng: 91.9261 },
        upazila: { en: "Gowainghat", bn: "গোয়াইনঘাট" },
        howToReachFromSadar: {
          en: "CNG from Amberkhana to Motorghat.",
          bn: "আম্বরখানা থেকে সিএনজি।",
        },
        story: { en: "Only freshwater swamp forest in Bangladesh.", bn: "একমাত্র মিঠাপানির জলাবন।" },
        openingHours: { en: "08:00–17:00", bn: "সকাল ৮:০০–বিকাল ৫:০০" },
        entryFeeBdt: { min: 50, max: 500 },
        bestMonths: [7, 8, 9, 10],
        unescoFlag: false,
        media: [makeMedia("/images/photos/ratargul-swamp-forest.webp")],
        updatedAt: "2026-12-27",
        searchAliases: ["ratargul"],
      },
      {
        slug: "jaflong-zero-point",
        districtSlug: "sylhet",
        name: { en: "Jaflong", bn: "জাফলং" },
        category: "nature",
        coordinates: { lat: 25.1636, lng: 92.0176 },
        upazila: { en: "Gowainghat", bn: "গোয়াইনঘাট" },
        howToReachFromSadar: { en: "Bus from Sobhanighat.", bn: "সোবহানীঘাট থেকে বাস।" },
        story: {
          en: "Crystal stone river below Meghalaya hills.",
          bn: "পিয়াইন নদীর পাথরের বিছানা।",
        },
        openingHours: { en: "07:00–17:30", bn: "সকাল ৭:০০–বিকাল ৫:৩০" },
        bestMonths: [6, 7, 8, 9],
        unescoFlag: false,
        media: [makeMedia("/images/photos/jaflong-zero-point.webp")],
        updatedAt: "2026-12-27",
        searchAliases: ["jaflong"],
      },
      {
        slug: "lalakhal-canal",
        districtSlug: "sylhet",
        name: { en: "Lalakhal", bn: "লালাখাল" },
        category: "nature",
        coordinates: { lat: 25.1072, lng: 92.1825 },
        upazila: { en: "Jaintiapur", bn: "জৈন্তাপুর" },
        howToReachFromSadar: { en: "Bus to Shari Ghat + boat.", bn: "শারিঘাট থেকে নৌকা।" },
        story: {
          en: "Turquoise river waters flowing from Jaintia hills.",
          bn: "নীল জলের শারি নদী।",
        },
        openingHours: { en: "08:00–17:00", bn: "সকাল ৮:০০–বিকাল ৫:০০" },
        bestMonths: [10, 11, 12],
        unescoFlag: false,
        media: [makeMedia("/images/photos/sylhet.webp")],
        updatedAt: "2026-12-27",
        searchAliases: ["lalakhal"],
      },
      {
        slug: "bisnakandi-valley",
        districtSlug: "sylhet",
        name: { en: "Bisnakandi", bn: "বিছনাকান্দি" },
        category: "nature",
        coordinates: { lat: 25.1714, lng: 91.8742 },
        upazila: { en: "Gowainghat", bn: "গোয়াইনঘাট" },
        howToReachFromSadar: { en: "CNG to Hadarpar + engine boat.", bn: "হাদারপাড় থেকে নৌকা।" },
        story: { en: "Granite boulder valley beneath hills.", bn: "পাথুরে উপত্যকা।" },
        openingHours: { en: "08:00–17:00", bn: "সকাল ৮:০০–বিকাল ৫:০০" },
        bestMonths: [6, 7, 8, 9],
        unescoFlag: false,
        media: [makeMedia("/images/photos/ratargul-swamp-forest.webp")],
        updatedAt: "2026-12-27",
        searchAliases: ["bisnakandi"],
      },
      {
        slug: "sada-pathor-bholaganj",
        districtSlug: "sylhet",
        name: { en: "Bholaganj Sada Pathor", bn: "ভোলাগঞ্জ সাদা পাথর" },
        category: "nature",
        coordinates: { lat: 25.1821, lng: 91.7519 },
        upazila: { en: "Companiganj", bn: "কোম্পানীগঞ্জ" },
        howToReachFromSadar: { en: "BRTC bus from Amberkhana.", bn: "আম্বরখানা থেকে বিআরটিসি।" },
        story: {
          en: "White river boulders washed down from Meghalaya.",
          bn: "ধলাই নদীর সাদা পাথর।",
        },
        openingHours: { en: "08:00–17:00", bn: "সকাল ৮:০০–বিকাল ৫:০০" },
        bestMonths: [7, 8, 9, 10],
        unescoFlag: false,
        media: [makeMedia("/images/photos/jaflong-zero-point.webp")],
        updatedAt: "2026-12-27",
        searchAliases: ["sada pathor"],
      },
      {
        slug: "shah-jalal-dargah",
        districtSlug: "sylhet",
        name: { en: "Hazrat Shah Jalal Shrine", bn: "হযরত শাহজালাল মাজার" },
        category: "religious",
        coordinates: { lat: 24.9016, lng: 91.8698 },
        upazila: { en: "Sylhet Sadar", bn: "সিলেট সদর" },
        howToReachFromSadar: { en: "Rickshaw in central city.", bn: "শহরের কেন্দ্র থেকে রিকশা।" },
        story: {
          en: "14th-century Sufi shrine in heart of Sylhet.",
          bn: "চতুর্দশ শতকের ঐতিহাসিক দরগাহ।",
        },
        openingHours: { en: "Open all day", bn: "সারাদিন খোলা" },
        bestMonths: [11, 12, 1, 2],
        unescoFlag: false,
        media: [makeMedia("/images/photos/sylhet.webp")],
        updatedAt: "2026-12-27",
        searchAliases: ["shah jalal"],
      },
    ],
    foods: [
      {
        slug: "satkora-beef",
        districtSlug: "sylhet",
        name: { en: "Satkora Beef Bhuna", bn: "সাতকরা গরুর মাংস" },
        description: { en: "Citrus-infused beef bhuna.", bn: "সাতকরা দিয়ে গরুর ভুনা।" },
        priceRangeBdt: { min: 220, max: 420 },
        whereToTry: [{ name: { en: "Panshi", bn: "পানসী" } }],
        media: makeMedia("/images/photos/satkora-beef.webp"),
        updatedAt: "2026-12-27",
        searchAliases: ["satkora"],
      },
      {
        slug: "akhni-polao",
        districtSlug: "sylhet",
        name: { en: "Sylheti Akhni Polao", bn: "সিলেটি আখনি পোলাও" },
        description: { en: "Spiced beef rice dish.", bn: "সুগন্ধি মাংসের আখনি।" },
        priceRangeBdt: { min: 200, max: 350 },
        whereToTry: [{ name: { en: "Pach Bhai", bn: "পাঁচ ভাই" } }],
        media: makeMedia("/images/photos/kacchi-biryani.webp"),
        updatedAt: "2026-12-27",
        searchAliases: ["akhni"],
      },
      {
        slug: "handesh-pitha",
        districtSlug: "sylhet",
        name: { en: "Handesh & Nunor Bora Pitha", bn: "হান্দেশ ও নুনের বড়া" },
        description: {
          en: "Traditional Sylheti fried rice-flour pithas.",
          bn: "সিলেটের ঐতিহ্যবাহী পিঠা।",
        },
        priceRangeBdt: { min: 40, max: 120 },
        whereToTry: [{ name: { en: "Bondor Bazaar", bn: "বন্দর বাজার" } }],
        media: makeMedia("/images/photos/coconut-pitha-bagerhat.webp"),
        updatedAt: "2026-12-27",
        searchAliases: ["handesh"],
      },
    ],
    products: [],
    routes: [
      {
        id: "dhaka-sylhet-train",
        districtSlug: "sylhet",
        origin: "dhaka",
        summaryMode: "train",
        easiestBadge: true,
        totalDistanceKm: 245,
        totalDurationMin: { min: 360, max: 420 },
        totalFareBdt: { min: 320, max: 1100 },
        fareClasses: [
          { className: { en: "Shovon Chair", bn: "শোভন চেয়ার" }, fareBdt: { min: 320, max: 375 } },
        ],
        bookingLinks: [],
        legs: [
          {
            mode: "train",
            fromHub: { en: "Kamalapur, Dhaka", bn: "কমলাপুর, ঢাকা" },
            toHub: { en: "Sylhet Station", bn: "সিলেট স্টেশন" },
            operators: ["Parabat Express", "Jayantika Express"],
            durationMin: { min: 360, max: 420 },
            fareBdt: { min: 320, max: 1100 },
          },
        ],
        lastVerified: "2026-12-27",
        searchAliases: ["train"],
      },
      {
        id: "dhaka-sylhet-bus",
        districtSlug: "sylhet",
        origin: "dhaka",
        summaryMode: "bus",
        easiestBadge: false,
        totalDistanceKm: 245,
        totalDurationMin: { min: 300, max: 390 },
        totalFareBdt: { min: 570, max: 1400 },
        bookingLinks: [],
        legs: [
          {
            mode: "bus",
            fromHub: { en: "Mohakhali / Fakirapul, Dhaka", bn: "মহাখালী / ফকিরাপুল" },
            toHub: { en: "Kadamtali Terminal, Sylhet", bn: "কদমতলী, সিলেট" },
            operators: ["Ena Transport", "Green Line"],
            durationMin: { min: 300, max: 390 },
            fareBdt: { min: 570, max: 1400 },
          },
        ],
        lastVerified: "2026-12-27",
        searchAliases: ["bus"],
      },
    ],
    stays: [
      {
        id: "stay-sylhet-nirvana",
        districtSlug: "sylhet",
        name: { en: "Nirvana Inn", bn: "নির্ভানা ইন" },
        tier: "mid",
        area: { en: "Mirzajangal", bn: "মির্জাজাঙ্গল" },
        address: { en: "Ramkrishna Mission Rd, Mirzajangal", bn: "মির্জাজাঙ্গল রোড" },
        amenities: ["wifi", "breakfast", "ac"],
        priceBandBdt: { min: 4500, max: 7500 },
        isSponsored: false,
        lastVerified: "2026-12-27",
        searchAliases: ["nirvana"],
      },
      {
        id: "stay-sylhet-roseview",
        districtSlug: "sylhet",
        name: { en: "Rose View Hotel", bn: "রোজ ভিউ হোটেল" },
        tier: "luxury",
        area: { en: "Shahjalal Upashahar", bn: "শাহজালাল উপশহর" },
        address: { en: "Plot-2, Block-D, Upashahar", bn: "ব্লক-ডি, উপশহর" },
        amenities: ["pool", "wifi", "gym"],
        priceBandBdt: { min: 8500, max: 18000 },
        isSponsored: false,
        lastVerified: "2026-12-27",
        searchAliases: ["rose view"],
      },
      {
        id: "stay-sylhet-supreme",
        districtSlug: "sylhet",
        name: { en: "Hotel Supreme", bn: "হোটেল সুপ্রিম" },
        tier: "budget",
        area: { en: "Mirabazar", bn: "মিরাবাজার" },
        address: { en: "Tamabil Road, Mirabazar", bn: "তামাবিল রোড" },
        amenities: ["wifi", "ac"],
        priceBandBdt: { min: 1800, max: 3200 },
        isSponsored: false,
        lastVerified: "2026-12-27",
        searchAliases: ["supreme"],
      },
    ],
    restaurants: [1, 2, 3, 4, 5].map((i) => ({
      id: `rest-sylhet-${i}`,
      districtSlug: "sylhet",
      name: { en: `Panshi Branch ${i}`, bn: `পানসী শাখা ${i}` },
      type: "restaurant" as const,
      area: { en: "Zindabazar", bn: "জিন্দাবাজার" },
      address: { en: `Road ${i}, Zindabazar`, bn: `সড়ক ${i}` },
      signatureDishes: [{ en: "Satkora Beef", bn: "সাতকরা গরু" }],
      pricePerPersonBdt: { min: 200, max: 450 },
      isSponsored: false,
      lastVerified: "2026-12-27",
      searchAliases: ["panshi"],
    })),
    traditions: [
      {
        slug: "manipuri-dance",
        districtSlug: "sylhet",
        name: { en: "Manipuri Dance", bn: "মণিপুরি নৃত্য" },
        description: { en: "Classical dance heritage.", bn: "শাস্ত্রীয় নৃত্য।" },
        updatedAt: "2026-12-27",
        searchAliases: ["manipuri"],
      },
      {
        slug: "sufi-marfati",
        districtSlug: "sylhet",
        name: { en: "Sylheti Marfati & Dhamail", bn: "সিলেটি ধামাইল গান" },
        description: { en: "Traditional circle dance songs.", bn: "লোকসংগীত।" },
        updatedAt: "2026-12-27",
        searchAliases: ["dhamail"],
      },
    ],
    stories: [
      {
        slug: "shah-jalal-history",
        districtSlug: "sylhet",
        title: { en: "1303 Arrival", bn: "১৩০৩ আগমন" },
        summary: { en: "Spiritual turning point.", bn: "আধ্যাত্মিক ইতিহাস।" },
        body: { en: "Full story.", bn: "পূর্ণ গল্প।" },
        updatedAt: "2026-12-27",
        searchAliases: ["history"],
      },
      {
        slug: "tea-estate-history",
        districtSlug: "sylhet",
        title: { en: "1854 Malnicherra Tea", bn: "১৮৫৪ চা বাগান" },
        summary: { en: "Oldest tea garden.", bn: "প্রাচীন চা বাগান।" },
        body: { en: "Tea history.", bn: "চা ইতিহাস।" },
        updatedAt: "2026-12-27",
        searchAliases: ["tea"],
      },
    ],
    heritages: [
      {
        slug: "keane-bridge",
        districtSlug: "sylhet",
        name: { en: "Keane Bridge & Ali Amjad Clock", bn: "ক্বীন ব্রিজ ও আলী আমজাদের ঘড়ি" },
        heritageType: "architectural",
        summary: { en: "1936 Surma landmarks.", bn: "সুরমা পাড়ের ঐতিহ্য।" },
        unescoFlag: false,
        updatedAt: "2026-12-27",
        searchAliases: ["keane bridge"],
      },
    ],
    events: [
      {
        slug: "shah-jalal-urs",
        districtSlug: "sylhet",
        name: { en: "Hazrat Shah Jalal Urs", bn: "হযরত শাহজালাল ওরস" },
        description: { en: "Annual spiritual festival.", bn: "বার্ষিক ওরস।" },
        months: [5],
        banglaCalendarNote: { en: "19-20 Zilhaj", bn: "১৯-২০ জিলহজ" },
        location: { en: "Dargah Gate", bn: "দরগাহ গেট" },
        updatedAt: "2026-12-27",
        searchAliases: ["urs"],
      },
    ],
    itineraries: [
      {
        slug: "sylhet-weekend",
        districtSlug: "sylhet",
        title: { en: "2-Day Sylhet Itinerary", bn: "২ দিনের সিলেট ভ্রমণ" },
        durationDays: 2,
        summary: {
          en: "Complete route across swamp, waterfall, and shrines.",
          bn: "জলাবন, ঝর্ণা ও মাজার।",
        },
        days: [
          {
            dayNumber: 1,
            title: { en: "Swamp & Stones", bn: "জলাবন ও পাথর" },
            placeSlugs: ["ratargul-swamp-forest", "sada-pathor-bholaganj"],
            summary: { en: "Morning boat and white stone river.", bn: "সকাল ও বিকাল।" },
          },
          {
            dayNumber: 2,
            title: { en: "Jaflong & Shrine", bn: "জাফলং ও মাজার" },
            placeSlugs: ["jaflong-zero-point", "lalakhal-canal", "shah-jalal-dargah"],
            summary: { en: "Hill streams and shrine visit.", bn: "জাফলং ও দরগাহ।" },
          },
        ],
        updatedAt: "2026-12-27",
        searchAliases: ["itinerary"],
      },
    ],
  };
}

describe("audit-completeness", () => {
  it("scores a complete v2 production dossier >= 95/100 with zero placeholder flags", () => {
    const bundle = makeProductionBundle();
    const res = scoreDistrictBundle(bundle, { referenceDate: new Date("2026-12-27T00:00:00Z") });
    expect(res.score).toBeGreaterThanOrEqual(95);
    expect(res.passedProduction).toBe(true);
    expect(res.gaps).toEqual([]);
  });

  it("flags placeholder text, synthetic coordinates, empty operators, and duplicated images", () => {
    const bundle = makeProductionBundle();
    bundle.foods[0]!.whereToTry = [{ name: { en: "Sylhet Heritage Kitchen", bn: "খাবার" } }];
    bundle.routes[0]!.legs[0]!.operators = [];
    bundle.places[1]!.coordinates = {
      lat: Number((bundle.district.coordinates!.lat + 0.014).toFixed(4)),
      lng: Number((bundle.district.coordinates!.lng + 0.014).toFixed(4)),
    };
    bundle.places.forEach((p) => {
      p.media = [makeMedia("/images/photos/sylhet.webp")];
    });

    const res = scoreDistrictBundle(bundle, { referenceDate: new Date("2026-12-27T00:00:00Z") });
    expect(PLACEHOLDER_PATTERNS.length).toBeGreaterThan(0);
    expect(res.score).toBeLessThan(95);
    expect(res.passedProduction).toBe(false);
    expect(res.gaps.some((g) => /placeholder/i.test(g))).toBe(true);
    expect(res.gaps.some((g) => /operator/i.test(g))).toBe(true);
    expect(res.gaps.some((g) => /synthetic/i.test(g))).toBe(true);
    expect(res.gaps.some((g) => /distinct.*image/i.test(g))).toBe(true);
  });
});
