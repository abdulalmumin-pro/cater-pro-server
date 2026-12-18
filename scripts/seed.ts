import { createHash } from 'node:crypto';
import { ObjectId, type Collection } from 'mongodb';
import { connectDB, disconnectDB } from '../src/config/db';
import type { FoodCategory } from '../src/modules/package/package.schema';

interface SeedCategory {
  name: string;
  slug: string;
  description: string;
  image: string;
}

interface SeedManager {
  _id: string;
  name: string;
  email: string;
  phone: string;
  businessName: string;
  businessDescription: string;
  address: string;
  city: string;
  image: string;
  role: 'manager';
  isActive: boolean;
}

interface SeedMenuItem {
  name: string;
  description: string;
  foodCategory: FoodCategory;
  image: string;
}

interface SeedPackage {
  key: string;
  managerId: string;
  categorySlug: string;
  name: string;
  description: string;
  image: string;
  pricePerPerson: number;
  minGuests: number;
  additionalInfo: string;
  isFeatured: boolean;
  menuItems: SeedMenuItem[];
}

interface CategoryDocument extends SeedCategory {
  createdAt: Date;
}

interface ManagerDocument extends SeedManager {
  createdAt: Date;
}

interface MenuItemDocument extends SeedMenuItem {
  _id: ObjectId;
}

interface PackageDocument {
  _id: ObjectId;
  managerId: string;
  name: string;
  description: string;
  categoryId: ObjectId;
  image: string;
  pricePerPerson: number;
  minGuests: number;
  additionalInfo: string;
  isActive: boolean;
  isFeatured: boolean;
  isDeleted: boolean;
  menuItems: MenuItemDocument[];
  createdAt: Date;
  updatedAt: Date;
}

const CATEGORIES: SeedCategory[] = [
  {
    name: 'Wedding',
    slug: 'wedding',
    description:
      'Grand wedding catering with traditional and modern buffet menus for large celebrations.',
    image:
      'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80',
  },
  {
    name: 'Corporate',
    slug: 'corporate',
    description:
      'Professional catering for meetings, conferences, product launches, and office events.',
    image:
      'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=1200&q=80',
  },
  {
    name: 'Birthday',
    slug: 'birthday',
    description:
      'Fun and festive birthday menus for kids, teens, and adults with desserts and mocktails.',
    image:
      'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=1200&q=80',
  },
  {
    name: 'Outdoor',
    slug: 'outdoor',
    description:
      'Open-air catering for garden parties, beach events, barbecues, and picnics.',
    image:
      'https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?auto=format&fit=crop&w=1200&q=80',
  },
  {
    name: 'Family Gathering',
    slug: 'family-gathering',
    description:
      'Warm, generous family-style meals for reunions, dawats, and home celebrations.',
    image:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1200&q=80',
  },
];

const MANAGERS: SeedManager[] = [
  {
    _id: 'demo-manager-1',
    name: 'Rafiq Hasan',
    email: 'rafiq.hasan@caterpro.demo',
    phone: '+8801711000001',
    businessName: 'Dhaka Royal Catering',
    businessDescription:
      'Full-service wedding and corporate catering in Dhaka with experienced chefs and event staff.',
    address: 'House 12, Road 5, Gulshan 1, Dhaka 1212',
    city: 'Dhaka',
    image:
      'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=400&q=80',
    role: 'manager',
    isActive: true,
  },
  {
    _id: 'demo-manager-2',
    name: 'Nusrat Jahan',
    email: 'nusrat.jahan@caterpro.demo',
    phone: '+8801711000002',
    businessName: 'Chittagong Spice Events',
    businessDescription:
      'Coastal and traditional Bengali catering for outdoor events, birthdays, and family gatherings.',
    address: 'Finlay Square, Agrabad, Chattogram 4100',
    city: 'Chattogram',
    image:
      'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80',
    role: 'manager',
    isActive: true,
  },
];

const PACKAGES: SeedPackage[] = [
  {
    key: 'royal-wedding-grand-buffet',
    managerId: 'demo-manager-1',
    categorySlug: 'wedding',
    name: 'Royal Wedding Grand Buffet',
    description:
      'A royal wedding feast featuring kacchi biryani, rich meat curries, prawn malai, and classic desserts for large gatherings.',
    image:
      'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 1850,
    minGuests: 250,
    additionalInfo:
      'Includes buffet setup, serving staff, crockery, and a dedicated wedding coordinator.',
    isFeatured: true,
    menuItems: [
      {
        name: 'Kacchi Biryani',
        description: 'Slow-cooked mutton kacchi biryani with aromatic basmati rice.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Chicken Roast',
        description: 'Whole chicken roasted in a spiced yogurt and ghee marinade.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Beef Rezala',
        description: 'Tender beef simmered in a creamy cashew and poppy seed gravy.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Prawn Malai Curry',
        description: 'Fresh prawns cooked in coconut milk with subtle spices.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Borhani & Salad Bar',
        description: 'Chilled spiced yogurt drink served with a fresh seasonal salad bar.',
        foodCategory: 'Beverage',
        image:
          'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Shahi Tukda',
        description: 'Crisp fried bread layered with saffron rabri and pistachios.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1551024506-0bccd828d307?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'classic-wedding-premium-package',
    managerId: 'demo-manager-1',
    categorySlug: 'wedding',
    name: 'Classic Wedding Premium Package',
    description:
      'A balanced traditional wedding menu with polao, chicken curry, fish fry, and cooling desserts.',
    image:
      'https://images.unsplash.com/photo-1529636798458-92182e662485?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 1350,
    minGuests: 150,
    additionalInfo:
      'Ideal for reception dinners; includes welcome drinks and two live serving counters.',
    isFeatured: false,
    menuItems: [
      {
        name: 'Shahi Polao',
        description: 'Fragrant long-grain rice cooked with ghee, nuts, and whole spices.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Chicken Curry',
        description: 'Home-style chicken curry with potatoes and rich Bengali spices.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Fish Fry',
        description: 'Golden breaded fish fillets served with tangy tartar sauce.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1579208030886-b937da0925dc?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Firni',
        description: 'Creamy ground rice pudding set in clay pots and topped with nuts.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Lemon Mint Cooler',
        description: 'Fresh lemon and mint cooler served chilled.',
        foodCategory: 'Beverage',
        image:
          'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'executive-corporate-lunch',
    managerId: 'demo-manager-1',
    categorySlug: 'corporate',
    name: 'Executive Corporate Lunch',
    description:
      'A polished business lunch with grilled chicken, beef tehari, salads, and refreshments delivered on schedule.',
    image:
      'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 950,
    minGuests: 50,
    additionalInfo:
      'Includes individual hygienic packaging, bottled water, and on-site setup within Dhaka.',
    isFeatured: true,
    menuItems: [
      {
        name: 'Grilled Chicken with Herb Rice',
        description: 'Char-grilled chicken breast served with buttery herb rice.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Beef Tehari',
        description: 'Spiced beef tehari cooked with aromatic chinigura rice.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Garden Salad',
        description: 'Crisp lettuce, cherry tomatoes, cucumbers, and balsamic dressing.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Seasonal Fruit Cup',
        description: 'Fresh-cut seasonal fruits served in individual cups.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1490474418585-ba9bad8fd0ea?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Soft Drinks',
        description: 'Assorted chilled soft drinks and bottled water.',
        foodCategory: 'Beverage',
        image:
          'https://images.unsplash.com/photo-1581636625402-29b2a704ef13?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'annual-conference-catering',
    managerId: 'demo-manager-1',
    categorySlug: 'corporate',
    name: 'Annual Conference Catering',
    description:
      'Reliable full-day conference catering with biryani, vegetable korma, kababs, and tea service.',
    image:
      'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 1200,
    minGuests: 100,
    additionalInfo:
      'Includes morning tea, lunch buffet, afternoon snacks, and uniformed service staff.',
    isFeatured: false,
    menuItems: [
      {
        name: 'Chicken Biryani',
        description: 'Aromatic chicken biryani with tender meat and boiled eggs.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Vegetable Korma',
        description: 'Mixed vegetables in a mild creamy korma sauce.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Fish Kabab',
        description: 'Pan-seared fish kababs with lemon and mint chutney.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1579208030886-b937da0925dc?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Rosogolla',
        description: 'Soft cottage cheese dumplings in light cardamom syrup.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1601303516361-4f2b8a4e1c2a?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Tea & Coffee Service',
        description: 'Freshly brewed tea and filter coffee served during breaks.',
        foodCategory: 'Beverage',
        image:
          'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'kids-birthday-fun-package',
    managerId: 'demo-manager-1',
    categorySlug: 'birthday',
    name: 'Kids Birthday Fun Package',
    description:
      'A playful birthday menu with sliders, mac and cheese, brownies, and colorful mocktails for young guests.',
    image:
      'https://images.unsplash.com/photo-1558636508-e0db3814bd1d?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 650,
    minGuests: 30,
    additionalInfo:
      'Includes themed paper plates, party cups, and kid-friendly serving portions.',
    isFeatured: true,
    menuItems: [
      {
        name: 'Chicken Nuggets & Fries',
        description: 'Crispy chicken nuggets served with golden french fries.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Mini Beef Burgers',
        description: 'Slider-sized beef burgers with cheese and pickles.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Mac & Cheese',
        description: 'Creamy baked macaroni and cheese in small cups.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1543339494-b4cd4f7ba686?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Chocolate Brownie',
        description: 'Fudgy chocolate brownie squares with colorful sprinkles.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1607920591413-4ec007e70023?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Rainbow Mocktail',
        description: 'Fruit mocktail layered with mango, strawberry, and soda.',
        foodCategory: 'Beverage',
        image:
          'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'family-reunion-feast',
    managerId: 'demo-manager-1',
    categorySlug: 'family-gathering',
    name: 'Family Reunion Feast',
    description:
      'Comforting family-style classics including chicken roast, mutton curry, polao, and mishti doi.',
    image:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 850,
    minGuests: 40,
    additionalInfo:
      'Served in sharing platters for a warm family dining experience at home or in a venue.',
    isFeatured: false,
    menuItems: [
      {
        name: 'Chicken Roast',
        description: 'Spiced roasted chicken with a rich gravy.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Mutton Curry',
        description: 'Slow-cooked mutton curry with potatoes and traditional spices.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Polao',
        description: 'Fragrant ghee polao with raisins and cashews.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Beguni & Salad',
        description: 'Crispy eggplant fritters served with fresh salad.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1541529086526-db283c563270?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Mishti Doi',
        description: 'Traditional caramelized sweet yogurt set in earthen cups.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'seaside-outdoor-bbq',
    managerId: 'demo-manager-2',
    categorySlug: 'outdoor',
    name: 'Seaside Outdoor BBQ',
    description:
      'A coastal barbecue spread with grilled sea bass, smoky ribs, seekh kababs, and mint lemonade.',
    image:
      'https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 1100,
    minGuests: 60,
    additionalInfo:
      'Includes live grill stations, outdoor buffet setup, and disposable eco-friendly tableware.',
    isFeatured: true,
    menuItems: [
      {
        name: 'Grilled Sea Bass',
        description: 'Whole sea bass grilled with lemon, garlic, and herbs.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Chicken Seekh Kabab',
        description: 'Charred minced chicken kababs with smoky spices.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Smoked Beef Ribs',
        description: 'Slow-smoked beef ribs glazed with tangy barbecue sauce.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Corn & Vegetable Skewers',
        description: 'Chargrilled corn and vegetable skewers with butter and chili.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Mint Lemonade',
        description: 'Iced lemonade blended with fresh mint leaves.',
        foodCategory: 'Beverage',
        image:
          'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'garden-party-high-tea',
    managerId: 'demo-manager-2',
    categorySlug: 'outdoor',
    name: 'Garden Party High Tea',
    description:
      'An afternoon garden menu of finger sandwiches, savory puffs, cupcakes, mousse, and iced tea.',
    image:
      'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 750,
    minGuests: 35,
    additionalInfo:
      'Includes tiered serving stands, floral table accents, and chilled iced tea dispensers.',
    isFeatured: false,
    menuItems: [
      {
        name: 'Chicken Sandwich',
        description: 'Delicate crustless sandwiches with creamy shredded chicken.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Spinach Puff',
        description: 'Flaky pastry puffs filled with spiced spinach and cheese.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Chocolate Cupcake',
        description: 'Moist chocolate cupcakes with vanilla buttercream.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1576618148400-f54bed99fcfd?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Mango Mousse',
        description: 'Light mango mousse cups topped with fresh mango cubes.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Peach Iced Tea',
        description: 'Chilled black tea infused with peach and citrus.',
        foodCategory: 'Beverage',
        image:
          'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'sweet-sixteen-celebration',
    managerId: 'demo-manager-2',
    categorySlug: 'birthday',
    name: 'Sweet Sixteen Celebration',
    description:
      'A trendy teen celebration menu with pasta, lasagna, garlic bread, red velvet cake, and berry fizz.',
    image:
      'https://images.unsplash.com/photo-1464349095431-e9a21285b5f3?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 900,
    minGuests: 50,
    additionalInfo:
      'Includes a dessert table setup, cake plates, and themed napkins in pastel colors.',
    isFeatured: false,
    menuItems: [
      {
        name: 'Pasta Alfredo',
        description: 'Creamy parmesan pasta with mushrooms and herbs.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Chicken Lasagna',
        description: 'Layered pasta with minced chicken, tomato sauce, and cheese.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1574894709920-11b28e7367e3?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Cheese Garlic Bread',
        description: 'Toasted baguette slices with garlic butter and melted cheese.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1573140247632-f8fd74997d5c?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Red Velvet Cake',
        description: 'Classic red velvet layers with cream cheese frosting.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1586985289688-ca3cf47d3e6e?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Berry Fizz',
        description: 'Sparkling mixed berry mocktail with fresh lime.',
        foodCategory: 'Beverage',
        image:
          'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'luxury-birthday-gala',
    managerId: 'demo-manager-2',
    categorySlug: 'birthday',
    name: 'Luxury Birthday Gala',
    description:
      'An upscale birthday dinner with grilled salmon, herb-crusted chicken, beef tenderloin, and opera cake.',
    image:
      'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 1600,
    minGuests: 100,
    additionalInfo:
      'Includes plated service, elegant table settings, and a dedicated event captain.',
    isFeatured: true,
    menuItems: [
      {
        name: 'Grilled Salmon',
        description: 'Norwegian salmon fillet with lemon butter sauce and asparagus.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Herb-Crusted Chicken',
        description: 'Oven-roasted chicken breast with potato gratin and herb jus.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Beef Tenderloin',
        description: 'Pan-seared beef tenderloin with red wine reduction.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1600891964092-4316c288032e?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Bruschetta Platter',
        description: 'Toasted sourdough topped with tomato, basil, and olive oil.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1572695157366-5e585ab2b69f?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Opera Cake',
        description: 'Layered almond sponge, coffee buttercream, and dark chocolate glaze.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'corporate-product-launch',
    managerId: 'demo-manager-2',
    categorySlug: 'corporate',
    name: 'Corporate Product Launch',
    description:
      'A contemporary launch event menu with Thai green curry, shawarma platters, hummus, and panna cotta.',
    image:
      'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 1400,
    minGuests: 80,
    additionalInfo:
      'Includes branded serving stations, dietary labels, and professional event catering staff.',
    isFeatured: false,
    menuItems: [
      {
        name: 'Thai Green Curry with Rice',
        description: 'Fragrant coconut green curry with vegetables and steamed jasmine rice.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1455619452474-d2be8b1e70cd?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Chicken Shawarma Platter',
        description: 'Spiced chicken shawarma with garlic sauce and pickles.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1529006557810-274b9b2fc783?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Hummus & Pita',
        description: 'Creamy chickpea hummus served with warm pita bread.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1577805947697-89e18249d767?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Panna Cotta',
        description: 'Silky vanilla panna cotta with fresh berry compote.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Fresh Lime Soda',
        description: 'Sparkling lime soda with a hint of mint.',
        foodCategory: 'Beverage',
        image:
          'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
  {
    key: 'traditional-family-dawat',
    managerId: 'demo-manager-2',
    categorySlug: 'family-gathering',
    name: 'Traditional Family Dawat',
    description:
      'A homely dawat spread featuring chicken pulao, beef bhuna, chana pulao, jhalmuri, and patishapta.',
    image:
      'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80',
    pricePerPerson: 780,
    minGuests: 30,
    additionalInfo:
      'Includes generous sharing platters, fresh salad, and traditional clay-pot presentation.',
    isFeatured: false,
    menuItems: [
      {
        name: 'Chicken Pulao',
        description: 'Fragrant chicken pulao cooked with whole spices and ghee.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Beef Bhuna',
        description: 'Rich, slow-cooked beef bhuna with caramelized onions.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Chana Pulao',
        description: 'Spiced chickpea pulao with soft potatoes and aromatic rice.',
        foodCategory: 'Main Course',
        image:
          'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Jhalmuri',
        description: 'Spiced puffed rice snack with cucumber, onion, and mustard oil.',
        foodCategory: 'Appetizer',
        image:
          'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
      },
      {
        name: 'Patishapta',
        description: 'Traditional Bengali crepes filled with coconut and jaggery.',
        foodCategory: 'Dessert',
        image:
          'https://images.unsplash.com/photo-1601303516361-4f2b8a4e1c2a?auto=format&fit=crop&w=600&q=80',
      },
    ],
  },
];

function deterministicObjectId(key: string): ObjectId {
  const hex = createHash('sha256').update(key).digest('hex').slice(0, 24);
  return new ObjectId(hex);
}

async function seedCategories(
  categories: Collection<CategoryDocument>,
): Promise<Map<string, ObjectId>> {
  const now = new Date();

  for (const category of CATEGORIES) {
    await categories.updateOne(
      { slug: category.slug },
      {
        $set: {
          name: category.name,
          slug: category.slug,
          description: category.description,
          image: category.image,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
  }

  const saved = await categories
    .find({ slug: { $in: CATEGORIES.map((category) => category.slug) } })
    .toArray();

  return new Map(saved.map((category) => [category.slug, category._id]));
}

async function seedManagers(managers: Collection<ManagerDocument>): Promise<void> {
  const now = new Date();

  for (const manager of MANAGERS) {
    const { _id, ...fields } = manager;

    await managers.updateOne(
      { _id },
      {
        $set: fields,
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
  }
}

async function seedPackages(
  packages: Collection<PackageDocument>,
  categoryIds: Map<string, ObjectId>,
): Promise<void> {
  const now = new Date();

  for (const pkg of PACKAGES) {
    const categoryId = categoryIds.get(pkg.categorySlug);

    if (!categoryId) {
      throw new Error(`Missing seeded category: ${pkg.categorySlug}`);
    }

    const _id = deterministicObjectId(`package:${pkg.key}`);
    const menuItems: MenuItemDocument[] = pkg.menuItems.map((item, index) => ({
      _id: deterministicObjectId(`package:${pkg.key}:menu:${index}:${item.name}`),
      ...item,
    }));

    const fields = {
      managerId: pkg.managerId,
      name: pkg.name,
      description: pkg.description,
      categoryId,
      image: pkg.image,
      pricePerPerson: pkg.pricePerPerson,
      minGuests: pkg.minGuests,
      additionalInfo: pkg.additionalInfo,
      isActive: true,
      isFeatured: pkg.isFeatured,
      isDeleted: false,
      menuItems,
      updatedAt: now,
    };

    await packages.updateOne(
      { _id },
      {
        $set: fields,
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
  }
}

async function main(): Promise<void> {
  const db = await connectDB();

  try {
    const categories = db.collection<CategoryDocument>('categories');
    const managers = db.collection<ManagerDocument>('managers');
    const packages = db.collection<PackageDocument>('packages');

    const categoryIds = await seedCategories(categories);
    await seedManagers(managers);
    await seedPackages(packages, categoryIds);

    console.log(
      `Seed complete: ${CATEGORIES.length} categories, ${MANAGERS.length} managers, ${PACKAGES.length} packages.`,
    );
  } finally {
    await disconnectDB().catch(() => undefined);
  }
}

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
