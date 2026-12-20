import type { CuratedFoodSeed } from "../seedFoods.js";

function kjToKcal(kj: number): number {
  return Math.round(kj / 4.184);
}

/**
 * Roll'd Vietnamese (Australia) 2026 Nutritional Information (Updated 16 Sep 2026).
 * Source: scratch/Rolld_2026_-_Sheet1.pdf (official Per-Serve kJ converted to kcal via / 4.184).
 * Names use plain ASCII (Pho, Bun, Com, Goi, Banh Mi) so clients can search easily on mobile keyboards.
 */
export const ROLLD_FOODS: CuratedFoodSeed[] = [
  // ===================== BANH MI (VIET BAGUETTE — 1 Banh Mi / 300g) =====================
  { name: "Banh Mi - BBQ Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Banh Mi (300g)", servingGrams: 300, calories: kjToKcal(1929), proteinG: 31.2, carbsG: 58.2, fatG: 8.7, fiberG: 10.8 },
  { name: "Banh Mi - Crispy Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Banh Mi (300g)", servingGrams: 300, calories: kjToKcal(3018), proteinG: 37.0, carbsG: 74.1, fatG: 25.0, fiberG: 0 },
  { name: "Banh Mi - Lemongrass Beef", brand: "Roll'd", category: "meals", servingDesc: "1 Banh Mi (300g)", servingGrams: 300, calories: kjToKcal(2637), proteinG: 35.7, carbsG: 60.9, fatG: 25.5, fiberG: 6.3 },
  { name: "Banh Mi - Roast Pork & Crackling", brand: "Roll'd", category: "meals", servingDesc: "1 Banh Mi (300g)", servingGrams: 300, calories: kjToKcal(2487), proteinG: 39.0, carbsG: 68.7, fatG: 17.7, fiberG: 6.9 },
  { name: "Banh Mi - Crispy Flathead", brand: "Roll'd", category: "meals", servingDesc: "1 Banh Mi (300g)", servingGrams: 300, calories: kjToKcal(2670), proteinG: 24.3, carbsG: 76.1, fatG: 25.8, fiberG: 0 },
  { name: "Banh Mi - Tofu", brand: "Roll'd", category: "meals", servingDesc: "1 Banh Mi (260g)", servingGrams: 260, calories: kjToKcal(2197), proteinG: 21.8, carbsG: 65.3, fatG: 16.1, fiberG: 15.1 },

  // ===================== BAO (STEAMED BUN — 1 Bao / 99g) =====================
  { name: "Bao - BBQ Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Bao (99g)", servingGrams: 99, calories: kjToKcal(908), proteinG: 8.2, carbsG: 26.5, fatG: 8.3, fiberG: 1.2 },
  { name: "Bao - Crispy Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Bao (100g)", servingGrams: 100, calories: kjToKcal(910), proteinG: 12.9, carbsG: 28.8, fatG: 11.0, fiberG: 0 },
  { name: "Bao - Crispy Prawn", brand: "Roll'd", category: "meals", servingDesc: "1 Bao (99g)", servingGrams: 99, calories: kjToKcal(842), proteinG: 6.1, carbsG: 24.6, fatG: 8.3, fiberG: 2.1 },
  { name: "Bao - Lemongrass Beef", brand: "Roll'd", category: "meals", servingDesc: "1 Bao (99g)", servingGrams: 99, calories: kjToKcal(905), proteinG: 8.5, carbsG: 25.5, fatG: 8.4, fiberG: 1.9 },
  { name: "Bao - Roast Duck", brand: "Roll'd", category: "meals", servingDesc: "1 Bao (99g)", servingGrams: 99, calories: kjToKcal(920), proteinG: 8.5, carbsG: 29.3, fatG: 7.1, fiberG: 1.7 },
  { name: "Bao - Roast Pork & Crackling", brand: "Roll'd", category: "meals", servingDesc: "1 Bao (99g)", servingGrams: 99, calories: kjToKcal(899), proteinG: 11.1, carbsG: 25.8, fatG: 7.3, fiberG: 2.0 },
  { name: "Bao - Crispy Flathead", brand: "Roll'd", category: "meals", servingDesc: "1 Bao (99g)", servingGrams: 99, calories: kjToKcal(886), proteinG: 14.6, carbsG: 34.2, fatG: 10.8, fiberG: 0 },
  { name: "Bao - Tofu", brand: "Roll'd", category: "meals", servingDesc: "1 Bao (99g)", servingGrams: 99, calories: kjToKcal(987), proteinG: 5.7, carbsG: 30.0, fatG: 9.9, fiberG: 1.7 },

  // ===================== FRESH ROLLS / SOLDIERS (RICE PAPER ROLLS — 1 Roll / 115g) =====================
  { name: "Fresh Roll (Rice Paper) - BBQ Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(639), proteinG: 5.9, carbsG: 26.2, fatG: 2.5, fiberG: 0.6 },
  { name: "Fresh Roll (Rice Paper) - Crispy Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (127g)", servingGrams: 127, calories: kjToKcal(677), proteinG: 8.2, carbsG: 26.1, fatG: 6.2, fiberG: 2.8 },
  { name: "Fresh Roll (Rice Paper) - Crispy Flathead & Avocado", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(683), proteinG: 7.1, carbsG: 25.0, fatG: 3.6, fiberG: 0.7 },
  { name: "Fresh Roll (Rice Paper) - Garlic Prawn", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(544), proteinG: 4.7, carbsG: 25.0, fatG: 0.9, fiberG: 0.7 },
  { name: "Fresh Roll (Rice Paper) - Lemongrass Beef", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(725), proteinG: 8.5, carbsG: 25.3, fatG: 3.9, fiberG: 0.6 },
  { name: "Fresh Roll (Low Carb) - Crispy Flathead", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(497), proteinG: 5.5, carbsG: 15.9, fatG: 3.2, fiberG: 2.2 },
  { name: "Fresh Roll (Low Carb) - Poached Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(409), proteinG: 6.3, carbsG: 13.6, fatG: 1.5, fiberG: 2.0 },
  { name: "Fresh Roll (Low Carb) - Tofu", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(551), proteinG: 5.9, carbsG: 14.1, fatG: 5.2, fiberG: 2.4 },
  { name: "Fresh Roll (Rice Paper) - Poached Chicken Breast & Avocado", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(675), proteinG: 6.6, carbsG: 25.9, fatG: 3.1, fiberG: 1.2 },
  { name: "Fresh Roll (Rice Paper) - Pork & Prawn", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(622), proteinG: 6.6, carbsG: 25.5, fatG: 2.1, fiberG: 0.6 },
  { name: "Fresh Roll (Rice Paper) - Roast Duck", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(712), proteinG: 6.2, carbsG: 25.3, fatG: 4.6, fiberG: 0.8 },
  { name: "Fresh Roll (Rice Paper) - Soft Shell Crab", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(789), proteinG: 3.9, carbsG: 30.5, fatG: 5.3, fiberG: 1.0 },
  { name: "Fresh Roll (Rice Paper) - Tofu", brand: "Roll'd", category: "meals", servingDesc: "1 Fresh Roll (115g)", servingGrams: 115, calories: kjToKcal(674), proteinG: 4.6, carbsG: 25.4, fatG: 4.1, fiberG: 1.4 },

  // ===================== DRINKS =====================
  { name: "Iced Tea - Lemon", brand: "Roll'd", category: "drinks", servingDesc: "1 Drink (380ml)", servingGrams: 380, calories: kjToKcal(228), proteinG: 0, carbsG: 13.3, fatG: 0, fiberG: 0 },
  { name: "Iced Tea - Peach", brand: "Roll'd", category: "drinks", servingDesc: "1 Drink (380ml)", servingGrams: 380, calories: kjToKcal(228), proteinG: 0, carbsG: 12.9, fatG: 0, fiberG: 0 },
  { name: "Vietnamese Iced Coffee", brand: "Roll'd", category: "drinks", servingDesc: "1 Drink (334ml)", servingGrams: 334, calories: kjToKcal(995), proteinG: 5.3, carbsG: 43.1, fatG: 4.7, fiberG: 3.3 },

  // ===================== SIDES =====================
  { name: "Crab Crackers (10 Pieces)", brand: "Roll'd", category: "snacks", servingDesc: "10 Pieces (30g)", servingGrams: 30, calories: kjToKcal(609), proteinG: 0.4, carbsG: 20.7, fatG: 6.7, fiberG: 3.9 },
  { name: "Crispy Chicken Wings (4 Pieces)", brand: "Roll'd", category: "snacks", servingDesc: "4 Pieces (160g)", servingGrams: 160, calories: kjToKcal(1324), proteinG: 9.8, carbsG: 14.7, fatG: 24.3, fiberG: 0 },
  { name: "Crispy Prawns (6 Pieces)", brand: "Roll'd", category: "snacks", servingDesc: "6 Pieces (54g)", servingGrams: 54, calories: kjToKcal(675), proteinG: 4.8, carbsG: 13.6, fatG: 9.8, fiberG: 0.5 },
  { name: "Seafood Spring Rolls (3 Pieces)", brand: "Roll'd", category: "snacks", servingDesc: "3 Pieces (64g)", servingGrams: 64, calories: kjToKcal(941), proteinG: 2.6, carbsG: 22.5, fatG: 13.6, fiberG: 1.1 },
  { name: "Sweet Potato Fries (1 Cup)", brand: "Roll'd", category: "snacks", servingDesc: "1 Cup (196g)", servingGrams: 196, calories: kjToKcal(1811), proteinG: 4.5, carbsG: 50.4, fatG: 22.1, fiberG: 7.4 },
  { name: "Vegetable Spring Rolls (3 Pieces)", brand: "Roll'd", category: "snacks", servingDesc: "3 Pieces (70g)", servingGrams: 70, calories: kjToKcal(1120), proteinG: 2.5, carbsG: 25.1, fatG: 17.2, fiberG: 1.8 },

  // ===================== CONDIMENTS & SAUCES =====================
  { name: "Pho Condiment - Hoisin", brand: "Roll'd", category: "snacks", servingDesc: "1 Serve (20g)", servingGrams: 20, calories: kjToKcal(195), proteinG: 0.3, carbsG: 10.1, fatG: 0.4, fiberG: 0 },
  { name: "Pho Condiment - Sriracha", brand: "Roll'd", category: "snacks", servingDesc: "1 Serve (17g)", servingGrams: 17, calories: kjToKcal(57), proteinG: 0.4, carbsG: 3.2, fatG: 0.2, fiberG: 0 },
  { name: "Sauce Sachet - Chilli Mayo", brand: "Roll'd", category: "snacks", servingDesc: "1 Sachet (8g)", servingGrams: 8, calories: kjToKcal(143), proteinG: 0.1, carbsG: 0.5, fatG: 3.4, fiberG: 0 },
  { name: "Sauce Sachet - Hoisin", brand: "Roll'd", category: "snacks", servingDesc: "1 Sachet (8g)", servingGrams: 8, calories: kjToKcal(63), proteinG: 0.3, carbsG: 3.9, fatG: 0.1, fiberG: 0 },
  { name: "Sauce Sachet - Hot Sauce", brand: "Roll'd", category: "snacks", servingDesc: "1 Sachet (8g)", servingGrams: 8, calories: kjToKcal(59), proteinG: 0.1, carbsG: 3.2, fatG: 0, fiberG: 0 },
  { name: "Sauce Sachet - Nuoc Mam", brand: "Roll'd", category: "snacks", servingDesc: "1 Sachet (8g)", servingGrams: 8, calories: kjToKcal(47), proteinG: 0.1, carbsG: 2.6, fatG: 0, fiberG: 0 },
  { name: "Sauce Sachet - Spicy Hoisin", brand: "Roll'd", category: "snacks", servingDesc: "1 Sachet (8g)", servingGrams: 8, calories: kjToKcal(70), proteinG: 0.3, carbsG: 3.3, fatG: 0.1, fiberG: 0 },
  { name: "Sauce Sachet - Veg Nuoc Mam", brand: "Roll'd", category: "snacks", servingDesc: "1 Sachet (8g)", servingGrams: 8, calories: kjToKcal(31), proteinG: 0.1, carbsG: 1.7, fatG: 0, fiberG: 0 },
  { name: "Sauce Tub - Garlic Chilli Oil", brand: "Roll'd", category: "snacks", servingDesc: "1 Tub (8g)", servingGrams: 8, calories: kjToKcal(258), proteinG: 0.1, carbsG: 0.3, fatG: 6.7, fiberG: 0 },

  // ===================== PHO & NOODLE SOUP CUPS (1 Cup / 354g) =====================
  { name: "Pho Cup - Chicken Curry", brand: "Roll'd", category: "meals", servingDesc: "1 Cup (354g)", servingGrams: 354, calories: kjToKcal(1421), proteinG: 9.8, carbsG: 41.8, fatG: 14.7, fiberG: 0 },
  { name: "Pho Cup - Mixed Beef & Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Cup (354g)", servingGrams: 354, calories: kjToKcal(906), proteinG: 3.2, carbsG: 38.2, fatG: 3.2, fiberG: 0 },
  { name: "Pho Cup - Mushroom & Tofu", brand: "Roll'd", category: "meals", servingDesc: "1 Cup (354g)", servingGrams: 354, calories: kjToKcal(984), proteinG: 6.4, carbsG: 36.8, fatG: 6.7, fiberG: 0 },
  { name: "Pho Cup - Poached Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Cup (354g)", servingGrams: 354, calories: kjToKcal(865), proteinG: 6.7, carbsG: 38.6, fatG: 2.5, fiberG: 0 },
  { name: "Pho Cup - Seafood", brand: "Roll'd", category: "meals", servingDesc: "1 Cup (354g)", servingGrams: 354, calories: kjToKcal(821), proteinG: 5.0, carbsG: 36.5, fatG: 3.2, fiberG: 0 },
  { name: "Pho Cup - Sliced Rare Beef", brand: "Roll'd", category: "meals", servingDesc: "1 Cup (354g)", servingGrams: 354, calories: kjToKcal(977), proteinG: 9.2, carbsG: 37.5, fatG: 5.0, fiberG: 0 },
  { name: "Pho Cup - Spicy Beef BBH", brand: "Roll'd", category: "meals", servingDesc: "1 Cup (354g)", servingGrams: 354, calories: kjToKcal(1053), proteinG: 12.3, carbsG: 42.6, fatG: 2.8, fiberG: 0 },

  // ===================== PHO & NOODLE SOUP BOWLS (1 Bowl / 808g) =====================
  { name: "Pho Bowl - Chicken Curry", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (808g)", servingGrams: 808, calories: kjToKcal(3923), proteinG: 25.1, carbsG: 98.6, fatG: 32.2, fiberG: 0 },
  { name: "Pho Bowl - Mixed Beef & Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (808g)", servingGrams: 808, calories: kjToKcal(2315), proteinG: 18.2, carbsG: 91.6, fatG: 7.1, fiberG: 0 },
  { name: "Pho Bowl - Mushroom & Tofu", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (808g)", servingGrams: 808, calories: kjToKcal(3002), proteinG: 14.7, carbsG: 80.2, fatG: 15.3, fiberG: 0 },
  { name: "Pho Bowl - Poached Chicken", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (808g)", servingGrams: 808, calories: kjToKcal(1955), proteinG: 15.9, carbsG: 93.3, fatG: 6.6, fiberG: 0 },
  { name: "Pho Bowl - Seafood", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (808g)", servingGrams: 808, calories: kjToKcal(2673), proteinG: 12.1, carbsG: 80.1, fatG: 6.8, fiberG: 0 },
  { name: "Pho Bowl - Sliced Rare Beef", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (808g)", servingGrams: 808, calories: kjToKcal(3197), proteinG: 22.1, carbsG: 92.1, fatG: 11.6, fiberG: 0 },
  { name: "Pho Bowl - Spicy Beef BBH", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (808g)", servingGrams: 808, calories: kjToKcal(3262), proteinG: 32.2, carbsG: 105.5, fatG: 7.1, fiberG: 0 },

  // ===================== BUN (NOODLE SALAD — NO DRESSING, 1 Bowl / 542g) =====================
  { name: "Bun Noodle Salad - BBQ Chicken (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (542g)", servingGrams: 542, calories: kjToKcal(3016), proteinG: 29.3, carbsG: 83.0, fatG: 8.7, fiberG: 0 },
  { name: "Bun Noodle Salad - Crispy Chicken Wings (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (542g)", servingGrams: 542, calories: kjToKcal(4248), proteinG: 28.1, carbsG: 81.0, fatG: 26.8, fiberG: 0 },
  { name: "Bun Noodle Salad - Lemongrass Beef (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (542g)", servingGrams: 542, calories: kjToKcal(3141), proteinG: 26.8, carbsG: 72.4, fatG: 15.8, fiberG: 0 },
  { name: "Bun Noodle Salad - Lemongrass Chilli Chicken (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (542g)", servingGrams: 542, calories: kjToKcal(3098), proteinG: 27.7, carbsG: 68.0, fatG: 7.5, fiberG: 0 },
  { name: "Bun Noodle Salad - Roast Duck (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (542g)", servingGrams: 542, calories: kjToKcal(4443), proteinG: 28.2, carbsG: 72.0, fatG: 17.0, fiberG: 0 },
  { name: "Bun Noodle Salad - Roast Pork & Crackling (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (542g)", servingGrams: 542, calories: kjToKcal(3286), proteinG: 27.8, carbsG: 88.7, fatG: 12.8, fiberG: 0 },
  { name: "Bun Noodle Salad - Crispy Flathead (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (542g)", servingGrams: 542, calories: kjToKcal(3100), proteinG: 18.8, carbsG: 64.0, fatG: 26.1, fiberG: 0 },
  { name: "Bun Noodle Salad - Tofu & Veg Spring Rolls (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (542g)", servingGrams: 542, calories: kjToKcal(3435), proteinG: 25.8, carbsG: 86.8, fatG: 22.6, fiberG: 0 },

  // ===================== COM (RICE BOWL — NO DRESSING, 1 Bowl / 512g) =====================
  { name: "Com Rice Bowl - BBQ Chicken (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (512g)", servingGrams: 512, calories: kjToKcal(2807), proteinG: 30.1, carbsG: 105.6, fatG: 9.1, fiberG: 0 },
  { name: "Com Rice Bowl - Crispy Chicken Wings (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (512g)", servingGrams: 512, calories: kjToKcal(4258), proteinG: 26.8, carbsG: 81.0, fatG: 35.9, fiberG: 0 },
  { name: "Com Rice Bowl - Lemongrass Beef (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (512g)", servingGrams: 512, calories: kjToKcal(3166), proteinG: 39.9, carbsG: 113.1, fatG: 10.3, fiberG: 0 },
  { name: "Com Rice Bowl - Lemongrass Chilli Chicken (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (512g)", servingGrams: 512, calories: kjToKcal(3280), proteinG: 32.2, carbsG: 112.1, fatG: 15.2, fiberG: 0 },
  { name: "Com Rice Bowl - Roast Duck (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (512g)", servingGrams: 512, calories: kjToKcal(4443), proteinG: 28.2, carbsG: 72.0, fatG: 17.0, fiberG: 0 },
  { name: "Com Rice Bowl - Crispy Flathead (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (512g)", servingGrams: 512, calories: kjToKcal(3870), proteinG: 28.9, carbsG: 81.0, fatG: 36.2, fiberG: 0 },
  { name: "Com Rice Bowl - Roast Pork & Crackling (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (512g)", servingGrams: 512, calories: kjToKcal(3370), proteinG: 22.8, carbsG: 115.1, fatG: 29.2, fiberG: 0 },
  { name: "Com Rice Bowl - Tofu & Veg Spring Rolls (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (512g)", servingGrams: 512, calories: kjToKcal(3511), proteinG: 37.2, carbsG: 112.4, fatG: 14.2, fiberG: 0 },

  // ===================== GOI (VIET SALAD — NO DRESSING, 1 Bowl / 433g) =====================
  { name: "Goi Viet Salad - Crispy Chicken Wings (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (433g)", servingGrams: 433, calories: kjToKcal(1385), proteinG: 27.6, carbsG: 28.2, fatG: 26.9, fiberG: 0 },
  { name: "Goi Viet Salad - Lemongrass Beef (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (433g)", servingGrams: 433, calories: kjToKcal(1508), proteinG: 33.1, carbsG: 9.8, fatG: 16.4, fiberG: 0 },
  { name: "Goi Viet Salad - Poached Chicken Breast (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (433g)", servingGrams: 433, calories: kjToKcal(1281), proteinG: 33.2, carbsG: 7.8, fatG: 9.6, fiberG: 0 },
  { name: "Goi Viet Salad - Pork & Prawn (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (433g)", servingGrams: 433, calories: kjToKcal(1335), proteinG: 31.8, carbsG: 7.1, fatG: 14.2, fiberG: 0 },
  { name: "Goi Viet Salad - Prawn (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (433g)", servingGrams: 433, calories: kjToKcal(910), proteinG: 16.5, carbsG: 16.8, fatG: 5.6, fiberG: 0 },
  { name: "Goi Viet Salad - Roast Duck (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (433g)", servingGrams: 433, calories: kjToKcal(2686), proteinG: 28.1, carbsG: 27.8, fatG: 17.0, fiberG: 0 },
  { name: "Goi Viet Salad - Crispy Flathead (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (433g)", servingGrams: 433, calories: kjToKcal(1680), proteinG: 19.8, carbsG: 26.9, fatG: 23.9, fiberG: 0 },
  { name: "Goi Viet Salad - Tofu (No Dressing)", brand: "Roll'd", category: "meals", servingDesc: "1 Bowl (433g)", servingGrams: 433, calories: kjToKcal(1065), proteinG: 8.8, carbsG: 13.8, fatG: 13.9, fiberG: 0 },
];
