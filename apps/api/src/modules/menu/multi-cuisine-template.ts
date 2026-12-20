import {
  AllergenType,
  DietaryType,
  SpiceLevel,
} from '../../generated/prisma/enums.js';

export interface MultiCuisineTemplateItem {
  name: string;
  description: string;
  basePrice: number;
  dietaryType: DietaryType;
  spiceLevel: SpiceLevel;
  prepTimeMinutes: number;
  variants?: Array<{ name: string; price: number; isDefault?: boolean }>;
  addons?: Array<{ name: string; price: number }>;
  allergens?: AllergenType[];
}

export interface MultiCuisineTemplateCategory {
  name: string;
  description: string;
  items: MultiCuisineTemplateItem[];
}

export const MULTI_CUISINE_MENU_TEMPLATE: readonly MultiCuisineTemplateCategory[] =
  [
    {
      name: 'Soups & Appetizers',
      description:
        'Steaming broths, tandoori kebabs, and crispy pan-Asian starters.',
      items: [
        {
          name: 'Sweet Corn Veg Soup',
          description:
            'Velvety golden corn broth simmered with garden vegetables and white pepper.',
          basePrice: 149,
          dietaryType: DietaryType.VEGAN,
          spiceLevel: SpiceLevel.NONE,
          prepTimeMinutes: 10,
        },
        {
          name: 'Crispy Chilli Paneer',
          description:
            'Cottage cheese cubes tossed with bell peppers, scallions, and fiery soy-garlic glaze.',
          basePrice: 269,
          dietaryType: DietaryType.VEG,
          spiceLevel: SpiceLevel.HOT,
          prepTimeMinutes: 14,
          addons: [{ name: 'Extra Schezwan Dip', price: 35 }],
          allergens: [AllergenType.DAIRY, AllergenType.SOY],
        },
        {
          name: 'Classic Chicken Tikka',
          description:
            'Char-grilled boneless chicken marinated in spiced yogurt, Kashmiri chilli, and kasuri methi.',
          basePrice: 329,
          dietaryType: DietaryType.NON_VEG,
          spiceLevel: SpiceLevel.MEDIUM,
          prepTimeMinutes: 18,
          variants: [
            { name: 'Half (4 pcs)', price: 219 },
            { name: 'Full (8 pcs)', price: 329, isDefault: true },
          ],
          addons: [{ name: 'Mint Chutney & Onion Rings', price: 30 }],
          allergens: [AllergenType.DAIRY],
        },
        {
          name: 'Crispy Honey Chilli Potato',
          description:
            'Hand-cut potato fingers glazed in roasted sesame, honey, and red chilli flakes.',
          basePrice: 219,
          dietaryType: DietaryType.VEGAN,
          spiceLevel: SpiceLevel.MEDIUM,
          prepTimeMinutes: 12,
          allergens: [AllergenType.SESAME, AllergenType.SOY],
        },
      ],
    },
    {
      name: 'North Indian & Mughlai',
      description:
        'Slow-simmered gravies, aromatic spices, and signature tandoor curries.',
      items: [
        {
          name: 'Paneer Butter Masala',
          description:
            'Soft malai paneer simmered in rich tomato-cashew makhani gravy finished with cream.',
          basePrice: 319,
          dietaryType: DietaryType.VEG,
          spiceLevel: SpiceLevel.MILD,
          prepTimeMinutes: 16,
          addons: [{ name: 'Extra Butter Glaze', price: 30 }],
          allergens: [AllergenType.DAIRY, AllergenType.NUTS],
        },
        {
          name: 'Dal Makhani',
          description:
            'Overnight slow-cooked black urad lentils finished with white butter and fresh cream.',
          basePrice: 279,
          dietaryType: DietaryType.VEG,
          spiceLevel: SpiceLevel.MILD,
          prepTimeMinutes: 14,
          allergens: [AllergenType.DAIRY],
        },
        {
          name: 'Old Delhi Butter Chicken',
          description:
            'Tandoor-roasted chicken tikka folded into silky smoked tomato and fenugreek butter gravy.',
          basePrice: 379,
          dietaryType: DietaryType.NON_VEG,
          spiceLevel: SpiceLevel.MILD,
          prepTimeMinutes: 18,
          variants: [
            { name: 'Boneless', price: 379, isDefault: true },
            { name: 'Bone-In Curry Cut', price: 349 },
          ],
          allergens: [AllergenType.DAIRY, AllergenType.NUTS],
        },
        {
          name: 'Kadai Chicken',
          description:
            'Wok-tossed chicken with crushed coriander seeds, roasted capsicum, and onion-tomato masala.',
          basePrice: 369,
          dietaryType: DietaryType.NON_VEG,
          spiceLevel: SpiceLevel.HOT,
          prepTimeMinutes: 18,
        },
      ],
    },
    {
      name: 'Oriental & Indo-Chinese',
      description:
        'Wok-seared noodles, fragrant fried rice, and bold pan-Asian curries.',
      items: [
        {
          name: 'Street-Style Veg Hakka Noodles',
          description:
            'Smoky wok-tossed noodles with julienned cabbage, carrots, bell peppers, and spring onions.',
          basePrice: 229,
          dietaryType: DietaryType.VEGAN,
          spiceLevel: SpiceLevel.MILD,
          prepTimeMinutes: 12,
          variants: [
            { name: 'Veg', price: 229, isDefault: true },
            { name: 'Egg & Veg', price: 259 },
            { name: 'Chicken', price: 289 },
          ],
          allergens: [AllergenType.GLUTEN, AllergenType.SOY],
        },
        {
          name: 'Burnt Garlic Chicken Fried Rice',
          description:
            'Long-grain jasmine rice stir-fried with crispy roasted garlic, chicken strips, and egg.',
          basePrice: 279,
          dietaryType: DietaryType.NON_VEG,
          spiceLevel: SpiceLevel.MEDIUM,
          prepTimeMinutes: 14,
          addons: [{ name: 'Chilli Garlic Chicken Gravy', price: 95 }],
          allergens: [AllergenType.SOY, AllergenType.EGGS],
        },
        {
          name: 'Thai Red Curry with Steamed Rice',
          description:
            'Fragrant coconut milk curry infused with lemongrass, galangal, basil, and kaffir lime.',
          basePrice: 349,
          dietaryType: DietaryType.VEGAN,
          spiceLevel: SpiceLevel.MEDIUM,
          prepTimeMinutes: 16,
          variants: [
            { name: 'Exotic Vegetables', price: 349, isDefault: true },
            { name: 'Grilled Chicken', price: 399 },
          ],
        },
      ],
    },
    {
      name: 'Continental & Wood-Fired',
      description:
        'Artisan hand-stretched pizzas, creamy Italian pastas, and herb-seared grills.',
      items: [
        {
          name: 'Classic Margherita Pizza',
          description:
            'San Marzano tomato base topped with fresh buffalo mozzarella and sweet basil leaves.',
          basePrice: 299,
          dietaryType: DietaryType.VEG,
          spiceLevel: SpiceLevel.NONE,
          prepTimeMinutes: 16,
          variants: [
            { name: 'Regular (9 inch)', price: 299, isDefault: true },
            { name: 'Large (12 inch)', price: 429 },
          ],
          addons: [
            { name: 'Extra Mozzarella', price: 65 },
            { name: 'Jalapenos & Olives', price: 45 },
          ],
          allergens: [AllergenType.GLUTEN, AllergenType.DAIRY],
        },
        {
          name: 'Penne Alfredo Creamy Pasta',
          description:
            'Al dente penne tossed in parmesan garlic cream sauce with broccoli, olives, and garlic bread.',
          basePrice: 289,
          dietaryType: DietaryType.VEG,
          spiceLevel: SpiceLevel.NONE,
          prepTimeMinutes: 15,
          variants: [
            { name: 'Classic Veg', price: 289, isDefault: true },
            { name: 'Herb Grilled Chicken', price: 349 },
          ],
          allergens: [AllergenType.GLUTEN, AllergenType.DAIRY],
        },
        {
          name: 'Herb-Crusted Grilled Chicken Steak',
          description:
            'Juicy rosemary-thyme grilled chicken breast served with mashed potatoes, sauteed greens, and pepper jus.',
          basePrice: 419,
          dietaryType: DietaryType.NON_VEG,
          spiceLevel: SpiceLevel.MILD,
          prepTimeMinutes: 20,
          allergens: [AllergenType.DAIRY],
        },
      ],
    },
    {
      name: 'Biryani, Rice & Breads',
      description:
        'Slow-sealed aromatic dum biryanis and freshly baked clay-oven breads.',
      items: [
        {
          name: 'Hyderabadi Chicken Dum Biryani',
          description:
            'Aged basmati rice layered with saffron, mint, fried onions, and spiced chicken served with burhani raita.',
          basePrice: 349,
          dietaryType: DietaryType.NON_VEG,
          spiceLevel: SpiceLevel.MEDIUM,
          prepTimeMinutes: 20,
          variants: [
            { name: 'Regular', price: 349, isDefault: true },
            { name: 'Jumbo Family Pack', price: 649 },
          ],
          addons: [
            { name: 'Extra Raita', price: 40 },
            { name: 'Boiled Egg', price: 25 },
          ],
          allergens: [AllergenType.DAIRY],
        },
        {
          name: 'Subz Zafrani Dum Biryani',
          description:
            'Seasonal vegetables, paneer, and saffron basmati slow-cooked on dum with rosewater and aromatic spices.',
          basePrice: 289,
          dietaryType: DietaryType.VEG,
          spiceLevel: SpiceLevel.MILD,
          prepTimeMinutes: 18,
          allergens: [AllergenType.DAIRY, AllergenType.NUTS],
        },
        {
          name: 'Garlic Butter Naan',
          description:
            'Fluffy clay-oven leavened flatbread brushed with roasted garlic butter and chopped cilantro.',
          basePrice: 69,
          dietaryType: DietaryType.VEG,
          spiceLevel: SpiceLevel.NONE,
          prepTimeMinutes: 8,
          variants: [
            { name: 'Plain Butter Naan', price: 59 },
            { name: 'Garlic Butter Naan', price: 69, isDefault: true },
          ],
          allergens: [AllergenType.GLUTEN, AllergenType.DAIRY],
        },
        {
          name: 'Tandoori Wheat Roti',
          description:
            'Whole-wheat crisp bread baked fresh to order on blazing tandoor walls.',
          basePrice: 39,
          dietaryType: DietaryType.VEGAN,
          spiceLevel: SpiceLevel.NONE,
          prepTimeMinutes: 6,
          allergens: [AllergenType.GLUTEN],
        },
      ],
    },
    {
      name: 'Desserts & Beverages',
      description:
        'Signature Indian & Western sweets paired with refreshing mocktails and brews.',
      items: [
        {
          name: 'Warm Gulab Jamun with Vanilla Scoop',
          description:
            'Golden khoya dumplings soaked in cardamom saffron syrup paired with cold vanilla bean ice cream.',
          basePrice: 159,
          dietaryType: DietaryType.VEG,
          spiceLevel: SpiceLevel.NONE,
          prepTimeMinutes: 8,
          allergens: [AllergenType.DAIRY, AllergenType.GLUTEN, AllergenType.NUTS],
        },
        {
          name: 'Sizzling Chocolate Brownie',
          description:
            'Warm walnut fudge brownie served on a hot plate with melted dark chocolate sauce and vanilla ice cream.',
          basePrice: 229,
          dietaryType: DietaryType.EGG,
          spiceLevel: SpiceLevel.NONE,
          prepTimeMinutes: 10,
          allergens: [
            AllergenType.DAIRY,
            AllergenType.GLUTEN,
            AllergenType.EGGS,
            AllergenType.NUTS,
          ],
        },
        {
          name: 'Virgin Mint Mojito',
          description:
            'Crushed garden mint, muddled fresh lime, cane sugar, and chilled sparkling soda.',
          basePrice: 129,
          dietaryType: DietaryType.VEGAN,
          spiceLevel: SpiceLevel.NONE,
          prepTimeMinutes: 5,
        },
        {
          name: 'Alphonso Mango Lassi',
          description:
            'Thick churned farm yogurt blended with sweet Alphonso mango puree and cardamom.',
          basePrice: 139,
          dietaryType: DietaryType.VEG,
          spiceLevel: SpiceLevel.NONE,
          prepTimeMinutes: 5,
          allergens: [AllergenType.DAIRY],
        },
      ],
    },
  ];
