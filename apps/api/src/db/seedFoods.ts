import { GYG_FOODS } from "./foods/gygFoods.js";
import { KFC_FOODS } from "./foods/kfcFoods.js";
import { NANDOS_FOODS } from "./foods/nandosFoods.js";
import { OPORTO_FOODS } from "./foods/oportoFoods.js";
import { ROLLD_FOODS } from "./foods/rolldFoods.js";
import { SUBWAY_FOODS } from "./foods/subwayFoods.js";
import { pool, withRlsTx } from "./pool.js";

export interface CuratedFoodSeed {
  name: string;
  brand?: string | null;
  category:
    | "protein"
    | "dairy"
    | "carbs"
    | "fruit"
    | "veg"
    | "fats"
    | "supplements"
    | "drinks"
    | "snacks"
    | "meals";
  servingDesc: string;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  barcode?: string | null;
}

/**
 * Curated everyday AU/NZ + Global whole-food, supermarket, and gym staple catalog
 * calibrated against FSANZ Australian Food Composition Database (AFCD) & USDA FoodData Central.
 * All values represent the listed `servingDesc` (`servingGrams` enables exact gram scaling).
 */
export const CURATED_FOODS: CuratedFoodSeed[] = [
  // ===================== PROTEIN (MEAT, POULTRY, SEAFOOD, EGGS, PLANT) =====================
  { name: "Chicken Breast (Cooked, Grilled)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 248, proteinG: 46.5, carbsG: 0, fatG: 5.4 },
  { name: "Chicken Breast (Raw)", category: "protein", servingDesc: "150g raw", servingGrams: 150, calories: 180, proteinG: 34.5, carbsG: 0, fatG: 3.9 },
  { name: "Chicken Thigh Fillet (Skinless, Cooked)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 294, proteinG: 37.5, carbsG: 0, fatG: 15.2 },
  { name: "Roast Chicken (BBQ / Rotisserie, No Skin)", category: "protein", servingDesc: "150g", servingGrams: 150, calories: 255, proteinG: 42.0, carbsG: 0.5, fatG: 8.8 },
  { name: "Turkey Breast (Sliced Deli)", category: "protein", servingDesc: "100g", servingGrams: 100, calories: 112, proteinG: 23.0, carbsG: 1.5, fatG: 1.4 },
  { name: "Turkey Mince (Extra Lean, Cooked)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 222, proteinG: 40.5, carbsG: 0, fatG: 5.7 },
  { name: "Beef Mince (Extra Lean 5%, Cooked)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 258, proteinG: 41.0, carbsG: 0, fatG: 9.2 },
  { name: "Beef Mince (Regular 15%, Cooked)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 368, proteinG: 37.5, carbsG: 0, fatG: 23.5 },
  { name: "Beef Rump Steak (Trimmed, Grilled)", category: "protein", servingDesc: "200g cooked", servingGrams: 200, calories: 364, proteinG: 60.0, carbsG: 0, fatG: 12.6 },
  { name: "Beef Eye Fillet Steak (Grilled)", category: "protein", servingDesc: "180g cooked", servingGrams: 180, calories: 342, proteinG: 52.0, carbsG: 0, fatG: 13.8 },
  { name: "Beef Scotch Fillet / Ribeye (Grilled)", category: "protein", servingDesc: "200g cooked", servingGrams: 200, calories: 486, proteinG: 52.0, carbsG: 0, fatG: 30.0 },
  { name: "Kangaroo Steak (Grilled)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 186, proteinG: 36.0, carbsG: 0, fatG: 3.3 },
  { name: "Kangaroo Mince (Cooked)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 192, proteinG: 36.5, carbsG: 0, fatG: 3.8 },
  { name: "Pork Loin Chop (Trimmed, Grilled)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 264, proteinG: 41.5, carbsG: 0, fatG: 9.8 },
  { name: "Lamb Backstrap (Grilled)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 267, proteinG: 42.0, carbsG: 0, fatG: 10.2 },
  { name: "Short Cut Bacon (Rindless, Grilled)", category: "protein", servingDesc: "2 rashers (60g)", servingGrams: 60, calories: 118, proteinG: 15.2, carbsG: 0.4, fatG: 6.1 },
  { name: "Leg Ham (Shaved Deli)", category: "protein", servingDesc: "50g (3 slices)", servingGrams: 50, calories: 58, proteinG: 9.5, carbsG: 0.8, fatG: 1.8 },
  { name: "Atlantic Salmon Fillet (Cooked)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 312, proteinG: 33.5, carbsG: 0, fatG: 19.2 },
  { name: "Smoked Salmon", category: "protein", servingDesc: "100g", servingGrams: 100, calories: 158, proteinG: 22.5, carbsG: 0.5, fatG: 7.4 },
  { name: "Barramundi Fillet (Grilled)", category: "protein", servingDesc: "150g cooked", servingGrams: 150, calories: 182, proteinG: 34.5, carbsG: 0, fatG: 4.1 },
  { name: "Tuna in Springwater (Canned, Drained)", category: "protein", servingDesc: "1 small tin (95g)", servingGrams: 95, calories: 102, proteinG: 22.5, carbsG: 0, fatG: 1.0 },
  { name: "Tuna in Olive Oil (Canned, Drained)", category: "protein", servingDesc: "1 small tin (95g)", servingGrams: 95, calories: 168, proteinG: 22.0, carbsG: 0, fatG: 8.6 },
  { name: "Prawns / Shrimp (Cooked, Peeled)", category: "protein", servingDesc: "150g", servingGrams: 150, calories: 148, proteinG: 34.0, carbsG: 0.3, fatG: 1.2 },
  { name: "Whole Egg (Large, Boiled / Poached)", category: "protein", servingDesc: "1 large egg (55g)", servingGrams: 55, calories: 78, proteinG: 6.8, carbsG: 0.4, fatG: 5.4 },
  { name: "Eggs (2 Large, Poached / Boiled)", category: "protein", servingDesc: "2 large eggs (110g)", servingGrams: 110, calories: 156, proteinG: 13.6, carbsG: 0.8, fatG: 10.8 },
  { name: "Scrambled Eggs (2 Large Eggs)", category: "protein", servingDesc: "2 eggs (120g)", servingGrams: 120, calories: 192, proteinG: 14.0, carbsG: 1.4, fatG: 14.4 },
  { name: "Egg Whites (Liquid / Separated)", category: "protein", servingDesc: "100g (~3 whites)", servingGrams: 100, calories: 52, proteinG: 10.9, carbsG: 0.7, fatG: 0.2 },
  { name: "Firm Tofu", category: "protein", servingDesc: "150g", servingGrams: 150, calories: 195, proteinG: 20.5, carbsG: 3.0, fatG: 11.2, fiberG: 2.0 },
  { name: "Tempeh", category: "protein", servingDesc: "100g", servingGrams: 100, calories: 193, proteinG: 19.0, carbsG: 9.4, fatG: 10.8, fiberG: 5.0 },
  { name: "Edamame Beans (Shelled, Cooked)", category: "protein", servingDesc: "100g", servingGrams: 100, calories: 122, proteinG: 11.9, carbsG: 8.9, fatG: 5.2, fiberG: 5.2 },
  { name: "Beef Jerky / Biltong", category: "protein", servingDesc: "50g", servingGrams: 50, calories: 152, proteinG: 24.5, carbsG: 3.5, fatG: 4.2 },

  // ===================== DAIRY & HIGH-PROTEIN DAIRY =====================
  { name: "YoPRO High Protein Yoghurt (Plain / Vanilla)", brand: "YoPRO", category: "dairy", servingDesc: "1 tub (160g)", servingGrams: 160, calories: 92, proteinG: 15.2, carbsG: 6.1, fatG: 0.3, barcode: "9344962001707" },
  { name: "Chobani Fit High Protein Greek Yoghurt", brand: "Chobani", category: "dairy", servingDesc: "1 tub (160g)", servingGrams: 160, calories: 98, proteinG: 15.0, carbsG: 7.4, fatG: 0.5 },
  { name: "Greek Yoghurt (Natural, Full Cream)", category: "dairy", servingDesc: "150g", servingGrams: 150, calories: 174, proteinG: 11.5, carbsG: 6.8, fatG: 11.2 },
  { name: "Greek Yoghurt (0% Fat, Plain)", category: "dairy", servingDesc: "150g", servingGrams: 150, calories: 89, proteinG: 15.0, carbsG: 5.7, fatG: 0.3 },
  { name: "Cottage Cheese (Low Fat)", category: "dairy", servingDesc: "100g", servingGrams: 100, calories: 86, proteinG: 12.5, carbsG: 3.4, fatG: 2.2 },
  { name: "Ricotta Cheese (Light)", category: "dairy", servingDesc: "100g", servingGrams: 100, calories: 128, proteinG: 10.5, carbsG: 4.2, fatG: 7.5 },
  { name: "Cheddar Cheese (Tasty)", category: "dairy", servingDesc: "30g (1 slice)", servingGrams: 30, calories: 122, proteinG: 7.5, carbsG: 0.3, fatG: 10.1 },
  { name: "Mozzarella Cheese (Grated)", category: "dairy", servingDesc: "30g", servingGrams: 30, calories: 90, proteinG: 7.2, carbsG: 0.6, fatG: 6.6 },
  { name: "Parmesan Cheese (Grated)", category: "dairy", servingDesc: "15g (1 tbsp)", servingGrams: 15, calories: 63, proteinG: 5.7, carbsG: 0.2, fatG: 4.3 },
  { name: "Feta Cheese", category: "dairy", servingDesc: "40g", servingGrams: 40, calories: 106, proteinG: 5.8, carbsG: 1.2, fatG: 8.6 },
  { name: "Halloumi Cheese (Grilled)", category: "dairy", servingDesc: "60g (2 slices)", servingGrams: 60, calories: 196, proteinG: 14.0, carbsG: 1.4, fatG: 15.0 },
  { name: "Cream Cheese (Light)", category: "dairy", servingDesc: "30g (1 tbsp)", servingGrams: 30, calories: 66, proteinG: 2.6, carbsG: 1.8, fatG: 5.4 },
  { name: "Full Cream Milk", category: "dairy", servingDesc: "250ml (1 cup)", servingGrams: 250, calories: 162, proteinG: 8.5, carbsG: 11.8, fatG: 8.8 },
  { name: "Skim Milk (No Fat)", category: "dairy", servingDesc: "250ml (1 cup)", servingGrams: 250, calories: 88, proteinG: 9.0, carbsG: 12.2, fatG: 0.3 },
  { name: "High Protein Milk (Rokeby / Pauls PhysCAL)", category: "dairy", servingDesc: "250ml (1 cup)", servingGrams: 250, calories: 145, proteinG: 15.0, carbsG: 12.0, fatG: 3.8 },
  { name: "Oat Milk (Barista)", category: "dairy", servingDesc: "250ml (1 cup)", servingGrams: 250, calories: 148, proteinG: 2.8, carbsG: 17.5, fatG: 7.2, fiberG: 1.8 },
  { name: "Almond Milk (Unsweetened)", category: "dairy", servingDesc: "250ml (1 cup)", servingGrams: 250, calories: 42, proteinG: 1.3, carbsG: 1.5, fatG: 3.4, fiberG: 0.8 },
  { name: "Soy Milk (Regular)", category: "dairy", servingDesc: "250ml (1 cup)", servingGrams: 250, calories: 132, proteinG: 8.2, carbsG: 11.0, fatG: 6.0, fiberG: 1.2 },

  // ===================== CARBS, GRAINS, BREADS & STARCHES =====================
  { name: "Rolled Oats (Uncooked / Dry)", category: "carbs", servingDesc: "50g (1/2 cup)", servingGrams: 50, calories: 192, proteinG: 6.5, carbsG: 31.2, fatG: 4.1, fiberG: 5.0 },
  { name: "Porridge / Cooked Oats (with Water)", category: "carbs", servingDesc: "250g (1 bowl)", servingGrams: 250, calories: 175, proteinG: 6.0, carbsG: 29.0, fatG: 3.5, fiberG: 4.5 },
  { name: "Weet-Bix", brand: "Sanitarium", category: "carbs", servingDesc: "2 biscuits (30g)", servingGrams: 30, calories: 107, proteinG: 3.7, carbsG: 20.1, fatG: 0.4, fiberG: 3.3 },
  { name: "White Rice (Cooked)", category: "carbs", servingDesc: "150g cooked", servingGrams: 150, calories: 195, proteinG: 4.0, carbsG: 42.8, fatG: 0.4, fiberG: 0.6 },
  { name: "Basmati Rice (Cooked)", category: "carbs", servingDesc: "150g cooked", servingGrams: 150, calories: 190, proteinG: 4.5, carbsG: 41.2, fatG: 0.5, fiberG: 0.9 },
  { name: "Jasmine Rice (Cooked)", category: "carbs", servingDesc: "150g cooked", servingGrams: 150, calories: 202, proteinG: 4.0, carbsG: 44.5, fatG: 0.4, fiberG: 0.6 },
  { name: "Brown Rice (Cooked)", category: "carbs", servingDesc: "150g cooked", servingGrams: 150, calories: 184, proteinG: 4.1, carbsG: 37.5, fatG: 1.4, fiberG: 2.7 },
  { name: "Microwave Rice Cup (Basmati / Jasmine)", category: "carbs", servingDesc: "1 cup (125g)", servingGrams: 125, calories: 188, proteinG: 3.8, carbsG: 38.5, fatG: 1.8, fiberG: 0.8 },
  { name: "Quinoa (Cooked)", category: "carbs", servingDesc: "150g cooked", servingGrams: 150, calories: 180, proteinG: 6.6, carbsG: 31.8, fatG: 2.9, fiberG: 4.2 },
  { name: "Pasta (Cooked, Penne / Spaghetti)", category: "carbs", servingDesc: "150g cooked", servingGrams: 150, calories: 228, proteinG: 8.4, carbsG: 44.2, fatG: 1.3, fiberG: 2.4 },
  { name: "Wholemeal Pasta (Cooked)", category: "carbs", servingDesc: "150g cooked", servingGrams: 150, calories: 205, proteinG: 8.6, carbsG: 38.5, fatG: 1.4, fiberG: 5.8 },
  { name: "Sweet Potato (Baked / Steamed)", category: "carbs", servingDesc: "150g", servingGrams: 150, calories: 135, proteinG: 2.4, carbsG: 30.8, fatG: 0.2, fiberG: 4.5 },
  { name: "White Potato (Boiled / Roasted)", category: "carbs", servingDesc: "150g", servingGrams: 150, calories: 124, proteinG: 3.1, carbsG: 26.8, fatG: 0.2, fiberG: 2.7 },
  { name: "Sourdough Bread", category: "carbs", servingDesc: "1 slice (50g)", servingGrams: 50, calories: 128, proteinG: 4.6, carbsG: 25.2, fatG: 0.8, fiberG: 1.6 },
  { name: "Wholemeal / Multigrain Bread", category: "carbs", servingDesc: "2 slices (75g)", servingGrams: 75, calories: 192, proteinG: 8.2, carbsG: 31.5, fatG: 2.8, fiberG: 5.2 },
  { name: "High-Protein Low-Carb Bread", category: "carbs", servingDesc: "2 slices (76g)", servingGrams: 76, calories: 196, proteinG: 21.0, carbsG: 7.8, fatG: 7.6, fiberG: 9.2 },
  { name: "Tortilla / Wrap (Large Wholemeal)", category: "carbs", servingDesc: "1 wrap (65g)", servingGrams: 65, calories: 198, proteinG: 6.2, carbsG: 33.4, fatG: 3.8, fiberG: 3.8 },
  { name: "Low-Carb High-Protein Wrap", category: "carbs", servingDesc: "1 wrap (50g)", servingGrams: 50, calories: 142, proteinG: 11.5, carbsG: 10.2, fatG: 4.2, fiberG: 8.0 },
  { name: "English Muffin", category: "carbs", servingDesc: "1 muffin (67g)", servingGrams: 67, calories: 154, proteinG: 5.8, carbsG: 30.2, fatG: 0.9, fiberG: 1.8 },
  { name: "Crumpet (Golden)", category: "carbs", servingDesc: "1 crumpet (50g)", servingGrams: 50, calories: 94, proteinG: 3.2, carbsG: 19.2, fatG: 0.4, fiberG: 1.0 },
  { name: "Plain Bagel", category: "carbs", servingDesc: "1 bagel (95g)", servingGrams: 95, calories: 258, proteinG: 9.6, carbsG: 50.5, fatG: 1.5, fiberG: 2.4 },
  { name: "Corn Thins / Rice Cakes", category: "carbs", servingDesc: "2 cakes (15g)", servingGrams: 15, calories: 56, proteinG: 1.2, carbsG: 11.6, fatG: 0.4, fiberG: 1.0 },
  { name: "Chickpeas (Canned, Drained)", category: "carbs", servingDesc: "100g", servingGrams: 100, calories: 138, proteinG: 7.2, carbsG: 19.5, fatG: 2.3, fiberG: 6.4 },
  { name: "Black Beans (Canned, Drained)", category: "carbs", servingDesc: "100g", servingGrams: 100, calories: 118, proteinG: 7.6, carbsG: 17.8, fatG: 0.6, fiberG: 7.4 },
  { name: "Lentils (Cooked / Canned)", category: "carbs", servingDesc: "100g", servingGrams: 100, calories: 116, proteinG: 9.0, carbsG: 16.5, fatG: 0.4, fiberG: 7.9 },
  { name: "Honey", category: "carbs", servingDesc: "1 tbsp (21g)", servingGrams: 21, calories: 64, proteinG: 0.1, carbsG: 17.3, fatG: 0 },
  { name: "Maple Syrup (Pure)", category: "carbs", servingDesc: "1 tbsp (20g)", servingGrams: 20, calories: 52, proteinG: 0, carbsG: 13.4, fatG: 0 },

  // ===================== FRUIT =====================
  { name: "Banana (Medium)", category: "fruit", servingDesc: "1 medium (118g)", servingGrams: 118, calories: 105, proteinG: 1.3, carbsG: 26.9, fatG: 0.4, fiberG: 3.1 },
  { name: "Apple (Medium, Pink Lady / Granny Smith)", category: "fruit", servingDesc: "1 medium (180g)", servingGrams: 180, calories: 95, proteinG: 0.5, carbsG: 25.0, fatG: 0.3, fiberG: 4.4 },
  { name: "Blueberries (Fresh / Frozen)", category: "fruit", servingDesc: "100g", servingGrams: 100, calories: 57, proteinG: 0.7, carbsG: 14.5, fatG: 0.3, fiberG: 2.4 },
  { name: "Strawberries", category: "fruit", servingDesc: "100g", servingGrams: 100, calories: 32, proteinG: 0.7, carbsG: 7.7, fatG: 0.3, fiberG: 2.0 },
  { name: "Raspberries", category: "fruit", servingDesc: "100g", servingGrams: 100, calories: 52, proteinG: 1.2, carbsG: 11.9, fatG: 0.7, fiberG: 6.5 },
  { name: "Mixed Berries (Frozen)", category: "fruit", servingDesc: "100g", servingGrams: 100, calories: 48, proteinG: 0.9, carbsG: 11.2, fatG: 0.4, fiberG: 4.2 },
  { name: "Orange (Medium)", category: "fruit", servingDesc: "1 medium (150g)", servingGrams: 150, calories: 70, proteinG: 1.4, carbsG: 17.6, fatG: 0.2, fiberG: 3.6 },
  { name: "Kiwifruit (Green / Gold)", category: "fruit", servingDesc: "1 medium (75g)", servingGrams: 75, calories: 46, proteinG: 0.9, carbsG: 11.0, fatG: 0.4, fiberG: 2.3 },
  { name: "Mango (Fresh)", category: "fruit", servingDesc: "150g (1 cheek)", servingGrams: 150, calories: 90, proteinG: 1.2, carbsG: 22.5, fatG: 0.6, fiberG: 2.4 },
  { name: "Watermelon", category: "fruit", servingDesc: "200g", servingGrams: 200, calories: 60, proteinG: 1.2, carbsG: 15.1, fatG: 0.3, fiberG: 0.8 },
  { name: "Grapes (Seedless)", category: "fruit", servingDesc: "100g", servingGrams: 100, calories: 69, proteinG: 0.7, carbsG: 18.1, fatG: 0.2, fiberG: 0.9 },
  { name: "Pineapple (Fresh)", category: "fruit", servingDesc: "150g", servingGrams: 150, calories: 75, proteinG: 0.8, carbsG: 19.7, fatG: 0.2, fiberG: 2.1 },
  { name: "Medjool Dates", category: "fruit", servingDesc: "2 dates (48g)", servingGrams: 48, calories: 133, proteinG: 0.9, carbsG: 36.0, fatG: 0.1, fiberG: 3.2 },

  // ===================== VEGETABLES =====================
  { name: "Broccoli (Steamed)", category: "veg", servingDesc: "100g", servingGrams: 100, calories: 35, proteinG: 2.8, carbsG: 7.2, fatG: 0.4, fiberG: 3.3 },
  { name: "Baby Spinach", category: "veg", servingDesc: "50g (2 handfuls)", servingGrams: 50, calories: 12, proteinG: 1.5, carbsG: 1.8, fatG: 0.2, fiberG: 1.1 },
  { name: "Mixed Green Salad", category: "veg", servingDesc: "100g", servingGrams: 100, calories: 18, proteinG: 1.4, carbsG: 3.0, fatG: 0.2, fiberG: 1.8 },
  { name: "Green Beans (Steamed)", category: "veg", servingDesc: "100g", servingGrams: 100, calories: 31, proteinG: 1.8, carbsG: 7.0, fatG: 0.2, fiberG: 2.7 },
  { name: "Asparagus", category: "veg", servingDesc: "100g (~6 spears)", servingGrams: 100, calories: 22, proteinG: 2.4, carbsG: 4.1, fatG: 0.2, fiberG: 2.1 },
  { name: "Zucchini / Courgette", category: "veg", servingDesc: "100g", servingGrams: 100, calories: 17, proteinG: 1.2, carbsG: 3.1, fatG: 0.3, fiberG: 1.0 },
  { name: "Mushrooms (Button / Swiss Brown)", category: "veg", servingDesc: "100g", servingGrams: 100, calories: 22, proteinG: 3.1, carbsG: 3.3, fatG: 0.3, fiberG: 1.0 },
  { name: "Capsicum / Bell Pepper (Red)", category: "veg", servingDesc: "100g", servingGrams: 100, calories: 31, proteinG: 1.0, carbsG: 6.0, fatG: 0.3, fiberG: 2.1 },
  { name: "Tomato (Fresh / Cherry)", category: "veg", servingDesc: "100g", servingGrams: 100, calories: 18, proteinG: 0.9, carbsG: 3.9, fatG: 0.2, fiberG: 1.2 },
  { name: "Cucumber", category: "veg", servingDesc: "100g", servingGrams: 100, calories: 15, proteinG: 0.7, carbsG: 3.6, fatG: 0.1, fiberG: 0.5 },
  { name: "Carrot", category: "veg", servingDesc: "1 medium (80g)", servingGrams: 80, calories: 33, proteinG: 0.7, carbsG: 7.7, fatG: 0.2, fiberG: 2.2 },
  { name: "Pumpkin (Roasted)", category: "veg", servingDesc: "150g", servingGrams: 150, calories: 62, proteinG: 1.8, carbsG: 12.6, fatG: 0.4, fiberG: 2.5 },
  { name: "Corn Kernels (Sweet)", category: "veg", servingDesc: "100g", servingGrams: 100, calories: 96, proteinG: 3.4, carbsG: 21.0, fatG: 1.5, fiberG: 2.4 },
  { name: "Green Peas", category: "veg", servingDesc: "100g", servingGrams: 100, calories: 81, proteinG: 5.4, carbsG: 14.5, fatG: 0.4, fiberG: 5.1 },

  // ===================== HEALTHY FATS, NUTS & OILS =====================
  { name: "Avocado", category: "fats", servingDesc: "1/2 medium (75g)", servingGrams: 75, calories: 125, proteinG: 1.5, carbsG: 6.4, fatG: 11.4, fiberG: 5.0 },
  { name: "Extra Virgin Olive Oil", category: "fats", servingDesc: "1 tbsp (14g)", servingGrams: 14, calories: 124, proteinG: 0, carbsG: 0, fatG: 14.0 },
  { name: "Butter", category: "fats", servingDesc: "10g (2 tsp)", servingGrams: 10, calories: 72, proteinG: 0.1, carbsG: 0.1, fatG: 8.1 },
  { name: "Peanut Butter (100% Natural / Mayver's)", category: "fats", servingDesc: "1 tbsp (20g)", servingGrams: 20, calories: 124, proteinG: 5.4, carbsG: 2.6, fatG: 10.2, fiberG: 1.6 },
  { name: "Almond Butter", category: "fats", servingDesc: "1 tbsp (20g)", servingGrams: 20, calories: 126, proteinG: 4.4, carbsG: 3.4, fatG: 11.1, fiberG: 2.1 },
  { name: "Almonds (Raw / Roasted)", category: "fats", servingDesc: "30g (~23 almonds)", servingGrams: 30, calories: 175, proteinG: 6.4, carbsG: 6.0, fatG: 15.2, fiberG: 3.6 },
  { name: "Cashews (Roasted)", category: "fats", servingDesc: "30g", servingGrams: 30, calories: 172, proteinG: 5.2, carbsG: 9.0, fatG: 13.8, fiberG: 1.0 },
  { name: "Walnuts", category: "fats", servingDesc: "30g", servingGrams: 30, calories: 196, proteinG: 4.6, carbsG: 4.1, fatG: 19.6, fiberG: 2.0 },
  { name: "Macadamia Nuts", category: "fats", servingDesc: "30g", servingGrams: 30, calories: 215, proteinG: 2.4, carbsG: 4.1, fatG: 22.7, fiberG: 2.6 },
  { name: "Chia Seeds", category: "fats", servingDesc: "15g (1 tbsp)", servingGrams: 15, calories: 73, proteinG: 2.5, carbsG: 6.3, fatG: 4.6, fiberG: 5.2 },
  { name: "Hummus", category: "fats", servingDesc: "50g (2 tbsp)", servingGrams: 50, calories: 112, proteinG: 3.8, carbsG: 7.5, fatG: 7.4, fiberG: 2.6 },

  // ===================== SUPPLEMENTS & PROTEIN BARS =====================
  { name: "Whey Protein Isolate (WPI)", category: "supplements", servingDesc: "1 scoop (30g)", servingGrams: 30, calories: 115, proteinG: 26.0, carbsG: 1.2, fatG: 0.5 },
  { name: "Whey Protein Concentrate (WPC)", category: "supplements", servingDesc: "1 scoop (32g)", servingGrams: 32, calories: 128, proteinG: 24.0, carbsG: 3.2, fatG: 2.0 },
  { name: "Plant / Pea Protein Powder", category: "supplements", servingDesc: "1 scoop (35g)", servingGrams: 35, calories: 134, proteinG: 24.0, carbsG: 3.8, fatG: 2.4, fiberG: 2.0 },
  { name: "Casein Protein Powder", category: "supplements", servingDesc: "1 scoop (33g)", servingGrams: 33, calories: 120, proteinG: 24.0, carbsG: 3.0, fatG: 1.0 },
  { name: "Musashi High Protein Bar", brand: "Musashi", category: "supplements", servingDesc: "1 bar (90g)", servingGrams: 90, calories: 338, proteinG: 45.0, carbsG: 10.5, fatG: 9.8, fiberG: 2.8 },
  { name: "Musashi Shred & Burn Bar", brand: "Musashi", category: "supplements", servingDesc: "1 bar (60g)", servingGrams: 60, calories: 224, proteinG: 21.5, carbsG: 8.5, fatG: 8.6, fiberG: 3.0 },
  { name: "Quest Protein Bar", brand: "Quest", category: "supplements", servingDesc: "1 bar (60g)", servingGrams: 60, calories: 200, proteinG: 21.0, carbsG: 21.0, fatG: 8.0, fiberG: 12.0 },
  { name: "Carman's Protein Bar", brand: "Carman's", category: "supplements", servingDesc: "1 bar (40g)", servingGrams: 40, calories: 196, proteinG: 10.2, carbsG: 11.4, fatG: 11.6, fiberG: 2.6 },
  { name: "Up&Go Protein Energize", brand: "Sanitarium", category: "supplements", servingDesc: "1 popper (250ml)", servingGrams: 250, calories: 218, proteinG: 17.5, carbsG: 25.0, fatG: 4.5, fiberG: 3.8 },
  { name: "Rokeby Farms Protein Smoothie", brand: "Rokeby", category: "supplements", servingDesc: "1 bottle (425ml)", servingGrams: 425, calories: 315, proteinG: 30.0, carbsG: 32.0, fatG: 6.8 },
  { name: "Creatine Monohydrate", category: "supplements", servingDesc: "5g (1 scoop)", servingGrams: 5, calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },

  // ===================== COFFEE, DRINKS & BEVERAGES =====================
  { name: "Flat White (Full Cream Milk, Regular)", category: "drinks", servingDesc: "1 regular cup (240ml)", servingGrams: 240, calories: 132, proteinG: 7.0, carbsG: 9.8, fatG: 7.2 },
  { name: "Flat White (Skim Milk, Regular)", category: "drinks", servingDesc: "1 regular cup (240ml)", servingGrams: 240, calories: 74, proteinG: 7.4, carbsG: 10.2, fatG: 0.3 },
  { name: "Flat White (Oat Milk, Regular)", category: "drinks", servingDesc: "1 regular cup (240ml)", servingGrams: 240, calories: 124, proteinG: 2.4, carbsG: 14.8, fatG: 6.0 },
  { name: "Flat White (Almond Milk, Regular)", category: "drinks", servingDesc: "1 regular cup (240ml)", servingGrams: 240, calories: 58, proteinG: 1.6, carbsG: 4.2, fatG: 3.8 },
  { name: "Cappuccino / Latte (Full Cream, Large)", category: "drinks", servingDesc: "1 large cup (350ml)", servingGrams: 350, calories: 188, proteinG: 10.0, carbsG: 14.0, fatG: 10.2 },
  { name: "Long Black / Espresso", category: "drinks", servingDesc: "1 cup (240ml)", servingGrams: 240, calories: 5, proteinG: 0.3, carbsG: 0.6, fatG: 0 },
  { name: "Iced Latte (Full Cream)", category: "drinks", servingDesc: "1 glass (350ml)", servingGrams: 350, calories: 145, proteinG: 7.5, carbsG: 10.5, fatG: 7.8 },
  { name: "Orange Juice (100% Fresh)", category: "drinks", servingDesc: "250ml", servingGrams: 250, calories: 112, proteinG: 1.8, carbsG: 26.0, fatG: 0.4 },
  { name: "Coconut Water", category: "drinks", servingDesc: "330ml", servingGrams: 330, calories: 63, proteinG: 0.7, carbsG: 14.8, fatG: 0.2 },
  { name: "Gatorade / Powerade", category: "drinks", servingDesc: "600ml bottle", servingGrams: 600, calories: 150, proteinG: 0, carbsG: 36.0, fatG: 0 },
  { name: "Coke Zero / Pepsi Max", category: "drinks", servingDesc: "375ml can", servingGrams: 375, calories: 1, proteinG: 0, carbsG: 0, fatG: 0 },
  { name: "Beer (Full Strength Schooner / Bottle)", category: "drinks", servingDesc: "375ml", servingGrams: 375, calories: 148, proteinG: 1.4, carbsG: 11.2, fatG: 0 },
  { name: "Beer (Low Carb / Ultra Crisp)", category: "drinks", servingDesc: "355ml", servingGrams: 355, calories: 102, proteinG: 0.8, carbsG: 2.6, fatG: 0 },
  { name: "Wine (Red or White)", category: "drinks", servingDesc: "150ml glass", servingGrams: 150, calories: 125, proteinG: 0.1, carbsG: 3.8, fatG: 0 },

  // ===================== SNACKS & EVERYDAY TREATS =====================
  { name: "Dark Chocolate (70% Cocoa)", category: "snacks", servingDesc: "25g (4 squares)", servingGrams: 25, calories: 148, proteinG: 2.0, carbsG: 9.0, fatG: 11.2, fiberG: 2.8 },
  { name: "Popcorn (Lightly Salted)", category: "snacks", servingDesc: "25g", servingGrams: 25, calories: 118, proteinG: 2.4, carbsG: 15.6, fatG: 4.8, fiberG: 3.0 },
  { name: "Vegemite", brand: "Bega", category: "snacks", servingDesc: "5g (1 tsp)", servingGrams: 5, calories: 9, proteinG: 1.3, carbsG: 0.6, fatG: 0.1 },
  { name: "Tim Tam (Original)", brand: "Arnott's", category: "snacks", servingDesc: "1 biscuit (18.3g)", servingGrams: 18.3, calories: 95, proteinG: 0.9, carbsG: 11.6, fatG: 4.9 },
  { name: "Muesli Bar (Nut / Oat)", category: "snacks", servingDesc: "1 bar (35g)", servingGrams: 35, calories: 162, proteinG: 3.8, carbsG: 19.5, fatG: 7.4, fiberG: 2.2 },
  { name: "Rice Crackers (Sakata)", category: "snacks", servingDesc: "25g (~14 crackers)", servingGrams: 25, calories: 98, proteinG: 2.0, carbsG: 20.8, fatG: 0.6, fiberG: 0.5 },

  // ===================== QUICK MEALS & CAFE CLASSICS =====================
  { name: "Smashed Avo on Sourdough (with 2 Poached Eggs)", category: "meals", servingDesc: "1 cafe serve (320g)", servingGrams: 320, calories: 545, proteinG: 23.5, carbsG: 46.0, fatG: 29.0, fiberG: 8.5 },
  { name: "Bacon & Egg Roll", category: "meals", servingDesc: "1 roll (220g)", servingGrams: 220, calories: 485, proteinG: 25.0, carbsG: 44.0, fatG: 22.5, fiberG: 2.4 },
  { name: "Chicken & Rice Bowl (150g Chicken, 150g Rice, Greens)", category: "meals", servingDesc: "1 bowl (400g)", servingGrams: 400, calories: 485, proteinG: 52.0, carbsG: 48.0, fatG: 7.5, fiberG: 4.0 },
  { name: "Salmon, Sweet Potato & Broccoli Bowl", category: "meals", servingDesc: "1 bowl (400g)", servingGrams: 400, calories: 495, proteinG: 39.0, carbsG: 38.0, fatG: 20.0, fiberG: 7.8 },
  { name: "Chicken Burrito Bowl", category: "meals", servingDesc: "1 regular bowl (450g)", servingGrams: 450, calories: 640, proteinG: 46.0, carbsG: 64.0, fatG: 21.0, fiberG: 10.5 },
  { name: "Chicken Caesar Salad", category: "meals", servingDesc: "1 bowl (350g)", servingGrams: 350, calories: 490, proteinG: 38.0, carbsG: 18.0, fatG: 29.5, fiberG: 3.2 },
  { name: "Sushi Hand Roll (Teriyaki Chicken / Crispy Chicken)", category: "meals", servingDesc: "1 hand roll (110g)", servingGrams: 110, calories: 235, proteinG: 10.5, carbsG: 36.0, fatG: 5.2, fiberG: 1.2 },
  { name: "Sushi Hand Roll (Fresh Salmon & Avocado)", category: "meals", servingDesc: "1 hand roll (110g)", servingGrams: 110, calories: 218, proteinG: 9.8, carbsG: 31.5, fatG: 5.8, fiberG: 1.8 },
  { name: "Ham & Cheese Toastie", category: "meals", servingDesc: "1 sandwich (165g)", servingGrams: 165, calories: 385, proteinG: 23.0, carbsG: 34.5, fatG: 16.5, fiberG: 2.5 },
  { name: "Protein Overnight Oats (Oats, Whey, Milk, Berries)", category: "meals", servingDesc: "1 jar (350g)", servingGrams: 350, calories: 410, proteinG: 38.0, carbsG: 45.0, fatG: 8.2, fiberG: 7.5 },
  { name: "Spaghetti Bolognese (Lean Beef)", category: "meals", servingDesc: "1 serve (400g)", servingGrams: 400, calories: 565, proteinG: 39.0, carbsG: 62.0, fatG: 16.5, fiberG: 5.5 },
  { name: "Acai Bowl (with Granola & Fruit)", category: "meals", servingDesc: "1 regular bowl (380g)", servingGrams: 380, calories: 465, proteinG: 8.5, carbsG: 78.0, fatG: 13.5, fiberG: 10.0 },
  { name: "Protein Shake (1 Scoop WPI + Water)", category: "meals", servingDesc: "1 shaker (350ml)", servingGrams: 350, calories: 115, proteinG: 26.0, carbsG: 1.2, fatG: 0.5 },
  { name: "Protein Smoothie (1 Scoop WPI, Banana, Milk, PB)", category: "meals", servingDesc: "1 smoothie (450ml)", servingGrams: 450, calories: 448, proteinG: 39.5, carbsG: 42.0, fatG: 13.8, fiberG: 4.8 },

  // ===================== AUSTRALIAN RESTAURANT & CAFE CHAINS =====================
  ...ROLLD_FOODS,
  ...OPORTO_FOODS,
  ...NANDOS_FOODS,
  ...KFC_FOODS,
  ...GYG_FOODS,
  ...SUBWAY_FOODS,
];

export async function seedCuratedFoods(): Promise<{ inserted: number; updated: number; total: number }> {
  let inserted = 0;
  let updated = 0;

  await withRlsTx({ role: "platform_admin" }, async (db) => {
    for (const f of CURATED_FOODS) {
      const existing = await db.query<{ id: string }>(
        `SELECT id FROM foods
         WHERE trainer_id IS NULL
           AND LOWER(name) = LOWER($1)
           AND LOWER(serving_desc) = LOWER($2)
           AND LOWER(COALESCE(brand, '')) = LOWER(COALESCE($3, ''))
         LIMIT 1`,
        [f.name, f.servingDesc, f.brand ?? null]
      );

      if (existing.rows[0]) {
        await db.query(
          `UPDATE foods
           SET brand = COALESCE($2, brand),
               barcode = COALESCE($3, barcode),
               category = $4,
               serving_grams = $5,
               calories = $6,
               protein_g = $7,
               carbs_g = $8,
               fat_g = $9,
               fiber_g = $10,
               is_verified = TRUE,
               source = 'curated'
           WHERE id = $1`,
          [
            existing.rows[0].id,
            f.brand ?? null,
            f.barcode ?? null,
            f.category,
            f.servingGrams,
            f.calories,
            f.proteinG,
            f.carbsG,
            f.fatG,
            f.fiberG ?? 0,
          ]
        );
        updated += 1;
      } else {
        await db.query(
          `INSERT INTO foods (
             trainer_id, client_id, name, brand, barcode, category,
             serving_desc, serving_grams, calories, protein_g, carbs_g, fat_g, fiber_g,
             is_verified, source
           ) VALUES (NULL, NULL, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE, 'curated')`,
          [
            f.name,
            f.brand ?? null,
            f.barcode ?? null,
            f.category,
            f.servingDesc,
            f.servingGrams,
            f.calories,
            f.proteinG,
            f.carbsG,
            f.fatG,
            f.fiberG ?? 0,
          ]
        );
        inserted += 1;
      }
    }
  });

  return { inserted, updated, total: CURATED_FOODS.length };
}

// Allow direct CLI execution via `npm run db:seed-foods`
const isDirectRun = process.argv[1]?.includes("seedFoods");
if (isDirectRun) {
  seedCuratedFoods()
    .then(async (res) => {
      console.log(
        `[seed-foods] Done! ${res.inserted} inserted, ${res.updated} updated (${res.total} curated verified foods total).`
      );
      await pool.end();
    })
    .catch(async (err) => {
      console.error("[seed-foods] ERROR:", err);
      await pool.end();
      process.exit(1);
    });
}
