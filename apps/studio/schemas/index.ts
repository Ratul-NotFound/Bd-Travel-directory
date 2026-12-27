import { sharedObjectTypes } from "./_shared.js";
import { districtSchema } from "./district.js";
import { eventSchema } from "./event.js";
import { foodSchema } from "./food.js";
import { heritageSchema } from "./heritage.js";
import { itinerarySchema } from "./itinerary.js";
import { partnerSchema } from "./partner.js";
import { placeSchema } from "./place.js";
import { productSchema } from "./product.js";
import { promotionSchema } from "./promotion.js";
import { restaurantSchema } from "./restaurant.js";
import { routeSchema } from "./route.js";
import { staySchema } from "./stay.js";
import { storySchema } from "./story.js";
import { traditionSchema } from "./tradition.js";

/**
 * Complete Sanity Studio schema registry aligned with `@64places/schema`.
 */
export const schemaTypes = [
  ...sharedObjectTypes,
  districtSchema,
  placeSchema,
  foodSchema,
  productSchema,
  routeSchema,
  staySchema,
  restaurantSchema,
  heritageSchema,
  itinerarySchema,
  traditionSchema,
  storySchema,
  eventSchema,
  partnerSchema,
  promotionSchema,
];
