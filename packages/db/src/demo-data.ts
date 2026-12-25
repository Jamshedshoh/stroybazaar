// Demo suppliers and products across the whole catalog: two products in every category, one sold to
// Dushanbe and one to Khujand (some suppliers serve both). `pnpm db:demo` adds them on purpose; the
// seed adds them to an empty database. Nothing here is a real business.
import type { City, Language, PrismaClient } from "@prisma/client";
import { checkSpecs, missingRequired, type SubgroupField } from "@stroybazaar/shared";

type T = [en: string, ru: string, tj: string];
type DemoProduct = {
  subgroup: string;
  unit: string;
  name: T;
  attributes: T;
  price: number;
  stock: number;
  specs: Record<string, unknown>;
  tiers?: [minQty: number, pricePerUnit: number][];
};
type DemoSupplier = { name: string; location: T; phone: string; languages: Language[]; cities: City[]; products: DemoProduct[] };

const t = ([en, ru, tj]: T) => ({ en, ru, tj });
const p = (subgroup: string, unit: string, price: number, stock: number, specs: Record<string, unknown>, name: T, attributes: T, tiers?: DemoProduct["tiers"]): DemoProduct =>
  ({ subgroup, unit, price, stock, specs, name, attributes, tiers });

export const DEMO_SUPPLIERS: DemoSupplier[] = [
  {
    name: "Pamir Build Market",
    location: ["Korvon market, Dushanbe", "Рынок Корвон, Душанбе", "Бозори Корвон, Душанбе"],
    phone: "+992 92 555 1001",
    languages: ["ru", "tj"],
    cities: ["dushanbe", "tursunzade"],
    products: [
      p("cements", "bag", 85, 3000, { "packaging-type": "bag", "package-weight": 50, "cement-grade": "m500" },
        ["Portland cement M500, 50 kg bag", "Портландцемент М500, мешок 50 кг", "Семент М500, халтаи 50 кг"], ["M500, 50 kg", "М500, 50 кг", "М500, 50 кг"], [[100, 80], [400, 76]]),
      p("boards-beams", "m3", 3200, 60, { "wood-species": "pine", thickness: 50, width: 150 },
        ["Pine board 50 × 150 mm", "Доска сосновая 50 × 150 мм", "Тахтаи санавбар 50 × 150 мм"], ["Pine, 50 × 150 mm", "Сосна, 50 × 150 мм", "Санавбар, 50 × 150 мм"]),
      p("wall-ceiling-paint", "piece", 320, 140, { "paint-base": "acrylic" },
        ["Interior acrylic wall paint, 10 L", "Краска акриловая интерьерная, 10 л", "Ранги акрилии дохилӣ, 10 л"], ["White, matte, 10 L", "Белая, матовая, 10 л", "Сафед, ғубор, 10 л"]),
      p("laminate", "m2", 120, 900, { "use-class": "32", thickness: 8, "coverage-per-package": 2.13 },
        ["Laminate flooring, class 32, 8 mm", "Ламинат 32 класс, 8 мм", "Ламинат, синфи 32, 8 мм"], ["Oak look, 2.13 m² a pack", "Под дуб, 2,13 м² в упаковке", "Намуди булут, 2,13 м² дар баста"]),
    ],
  },
  {
    name: "Sughd Stroy Centre",
    location: ["Panjshanbe market, Khujand", "Рынок Панчшанбе, Худжанд", "Бозори Панҷшанбе, Хуҷанд"],
    phone: "+992 92 555 1002",
    languages: ["ru", "tj"],
    cities: ["khujand", "istaravshan", "isfara"],
    products: [
      p("concrete-mortar", "m3", 750, 200, { "concrete-grade": "m200" },
        ["Ready-mix concrete M200", "Бетон товарный М200", "Бетони тайёр М200"], ["M200, delivered by mixer truck", "М200, доставка миксером", "М200, бо миксер расонида мешавад"]),
      p("planed-timber", "linear-m", 18, 1500, { "wood-species": "pine", thickness: 20, width: 100 },
        ["Planed pine board 20 × 100 mm", "Доска строганая сосна 20 × 100 мм", "Тахтаи рандашудаи санавбар 20 × 100 мм"], ["Pine, planed, 20 × 100 mm", "Сосна, строганая, 20 × 100 мм", "Санавбар, рандашуда, 20 × 100 мм"]),
      p("grinders-sanders", "piece", 650, 30, { "power-source": "corded", "disc-diameter": 125, power: 900 },
        ["Angle grinder 125 mm, 900 W", "Болгарка 125 мм, 900 Вт", "Болгарка 125 мм, 900 Вт"], ["900 W, 125 mm disc", "900 Вт, диск 125 мм", "900 Вт, диски 125 мм"]),
      p("wiring-devices-all", "piece", 35, 800, { "mounting-type": "flush" },
        ["Flush socket with earth, white", "Розетка встраиваемая с заземлением, белая", "Розеткаи дарунсохт бо заминкунӣ, сафед"], ["16 A, flush", "16 А, скрытая", "16 А, пинҳонӣ"]),
      p("enamels", "piece", 75, 300, { "paint-base": "alkyd" },
        ["Alkyd enamel PF-115, 0.9 kg", "Эмаль ПФ-115, 0,9 кг", "Эмали ПФ-115, 0,9 кг"], ["Glossy, 0.9 kg", "Глянцевая, 0,9 кг", "Ҷилодор, 0,9 кг"]),
      p("ceramic-porcelain", "m2", 95, 700, { length: 600, width: 600, finish: "matte", application: ["floor"], "slip-resistance": "r10" },
        ["Porcelain floor tile 60 × 60 cm", "Керамогранит напольный 60 × 60 см", "Сафоли фарши керамогранит 60 × 60 см"], ["Matte, R10", "Матовый, R10", "Ғубор, R10"]),
    ],
  },
  {
    name: "Varzob Plumbing & Heating",
    location: ["Sakhovat market, Dushanbe", "Рынок Саховат, Душанбе", "Бозори Саховат, Душанбе"],
    phone: "+992 92 555 1003",
    languages: ["ru", "tj"],
    cities: ["dushanbe"],
    products: [
      p("fittings", "piece", 6, 2500, { "fitting-type": "elbow-90" },
        ["PP-R elbow 90°, 25 mm", "Угол PP-R 90°, 25 мм", "Зонуи PP-R 90°, 25 мм"], ["25 mm, for welding", "25 мм, под сварку", "25 мм, барои кафшер"], [[100, 5]]),
      p("boilers", "piece", 9800, 8, { "heat-output": 24 },
        ["Wall-hung gas boiler, 24 kW", "Настенный газовый котёл, 24 кВт", "Дегчаи газии деворӣ, 24 кВт"], ["Two-circuit, 24 kW", "Двухконтурный, 24 кВт", "Дуконтура, 24 кВт"]),
      p("vanities", "piece", 2400, 12, { width: 600 },
        ["Bathroom vanity with basin, 60 cm", "Тумба с раковиной для ванной, 60 см", "Тумбаи ҳаммом бо обшӯяк, 60 см"], ["60 cm, white", "60 см, белая", "60 см, сафед"]),
      p("kitchen-cabinets", "piece", 1350, 20, { width: 600 },
        ["Kitchen base cabinet, 60 cm", "Кухонный напольный шкаф, 60 см", "Ҷевони фаршии ошхона, 60 см"], ["60 cm, white gloss", "60 см, белый глянец", "60 см, сафеди ҷилодор"]),
      p("industrial-hoses-all", "m", 38, 400, { "inside-diameter": 25 },
        ["Rubber pressure hose, 25 mm", "Рукав резиновый напорный, 25 мм", "Шланги резинии фишорӣ, 25 мм"], ["25 mm, 10 bar", "25 мм, 10 бар", "25 мм, 10 бар"]),
      p("process-valves", "piece", 650, 25, { "nominal-diameter": 50, "process-valve-kind": "butterfly-valve" },
        ["Butterfly valve DN50", "Затвор дисковый DN50", "Затвори дискии DN50"], ["DN50, PN16", "DN50, PN16", "DN50, PN16"]),
      p("pressure-gauges", "piece", 85, 120, { "gauge-kind": "pressure-gauge", "scale-range": "0-10" },
        ["Pressure gauge 0–10 bar, 63 mm", "Манометр 0–10 бар, 63 мм", "Манометр 0–10 бар, 63 мм"], ["0–10 bar, G 1/4", "0–10 бар, G 1/4", "0–10 бар, G 1/4"]),
    ],
  },
  {
    name: "Syr Darya Plumbing",
    location: ["Sharq market, Khujand", "Рынок Шарк, Худжанд", "Бозори Шарқ, Хуҷанд"],
    phone: "+992 92 555 1004",
    languages: ["ru", "tj"],
    cities: ["khujand"],
    products: [
      p("drain-pipes", "piece", 95, 300, { "outside-diameter": 110 },
        ["PVC sewer pipe 110 mm, 3 m", "Труба канализационная ПВХ 110 мм, 3 м", "Қубури канализатсияи ПВХ 110 мм, 3 м"], ["110 mm, 3 m", "110 мм, 3 м", "110 мм, 3 м"]),
      p("radiators", "piece", 85, 600, {},
        ["Aluminium radiator section, 500 mm", "Секция алюминиевого радиатора, 500 мм", "Қисми радиатори алюминӣ, 500 мм"], ["Centres 500 mm", "Межосевое 500 мм", "Байни меҳварҳо 500 мм"]),
      p("bathroom-mirrors", "piece", 650, 15, { width: 600, height: 800 },
        ["Bathroom mirror with LED light, 60 × 80 cm", "Зеркало для ванной с подсветкой, 60 × 80 см", "Оинаи ҳаммом бо рӯшноӣ, 60 × 80 см"], ["60 × 80 cm", "60 × 80 см", "60 × 80 см"]),
      p("countertops-all", "piece", 3900, 6, { material: "quartz", length: 3000 },
        ["Quartz kitchen worktop, 3 m", "Кварцевая столешница, 3 м", "Мизи ошхонаи кварсӣ, 3 м"], ["3000 × 600 × 20 mm", "3000 × 600 × 20 мм", "3000 × 600 × 20 мм"]),
      p("hose-fittings-all", "piece", 6, 1500, { "hose-fitting-kind": "hose-clamp" },
        ["Worm-drive hose clamp 20–32 mm", "Хомут червячный 20–32 мм", "Хомути кирмакӣ 20–32 мм"], ["Stainless, 20–32 mm", "Нержавеющий, 20–32 мм", "Зангногир, 20–32 мм"], [[100, 5]]),
    ],
  },
  {
    name: "Volt Electro Trade",
    location: ["Rudaki Avenue, Dushanbe; Kamoli Khujandi Street, Khujand", "Пр. Рудаки, Душанбе; ул. Камоли Худжанди, Худжанд", "Хиёбони Рӯдакӣ, Душанбе; кӯчаи Камоли Хуҷандӣ, Хуҷанд"],
    phone: "+992 92 555 1005",
    languages: ["ru", "tj", "en"],
    cities: ["dushanbe", "khujand"],
    products: [
      p("power-cable", "m", 14, 5000, { conductors: "3", "cross-section": 2.5, "conductor-material": "copper" },
        ["Copper power cable 3 × 2.5 mm²", "Кабель силовой медный 3 × 2,5 мм²", "Кабели қувваи мисӣ 3 × 2,5 мм²"], ["3 × 2.5 mm², copper", "3 × 2,5 мм², медь", "3 × 2,5 мм², мис"], [[100, 13]]),
      p("light-bulbs", "piece", 18, 2000, { "base-type": "e27" },
        ["LED bulb 12 W, E27", "Светодиодная лампа 12 Вт, E27", "Лампаи LED 12 Вт, E27"], ["12 W, warm white, E27", "12 Вт, тёплый белый, E27", "12 Вт, сафеди гарм, E27"]),
      p("ceiling-lights", "piece", 450, 40, {},
        ["LED ceiling light 36 W", "Светодиодный потолочный светильник 36 Вт", "Чароғи шифтии LED 36 Вт"], ["36 W, 50 cm", "36 Вт, 50 см", "36 Вт, 50 см"]),
      p("contactors-starters", "piece", 320, 60, { current: 25, "contactor-kind": "contactor" },
        ["Contactor 25 A, 230 V coil", "Контактор 25 А, катушка 230 В", "Контактор 25 А, ғалтаки 230 В"], ["25 A, 3 poles", "25 А, 3 полюса", "25 А, 3 қутб"]),
      p("relays-timers", "piece", 260, 45, { "relay-kind": "time-relay" },
        ["DIN-rail time relay", "Реле времени на DIN-рейку", "Релеи вақт барои DIN-рейка"], ["0.1 s – 10 days", "0,1 с – 10 суток", "0,1 с – 10 шабонарӯз"]),
    ],
  },
  {
    name: "Hisor Tools & Fasteners",
    location: ["Shohmansur market, Dushanbe", "Рынок Шохмансур, Душанбе", "Бозори Шоҳмансур, Душанбе"],
    phone: "+992 92 555 1006",
    languages: ["ru", "tj"],
    cities: ["dushanbe", "khujand", "kulob"],
    products: [
      p("drills-drivers", "piece", 1450, 25, { "power-source": "cordless", voltage: 18, configuration: "kit" },
        ["Cordless drill driver 18 V, 2 batteries", "Аккумуляторная дрель-шуруповёрт 18 В, 2 АКБ", "Пармаи аккумуляторӣ 18 В, 2 аккумулятор"], ["18 V, kit with 2 × 2 Ah", "18 В, комплект 2 × 2 Ач", "18 В, маҷмӯъ 2 × 2 Ач"]),
      p("door-leaves", "piece", 1450, 18, { width: 800 },
        ["Interior door leaf, 80 cm", "Межкомнатное дверное полотно, 80 см", "Тахтаи дари дохилӣ, 80 см"], ["800 × 2000 mm, white", "800 × 2000 мм, белое", "800 × 2000 мм, сафед"]),
      p("window-units", "piece", 2600, 10, { width: 1200, height: 1400 },
        ["PVC window 1200 × 1400 mm", "Окно ПВХ 1200 × 1400 мм", "Тирезаи ПВХ 1200 × 1400 мм"], ["Tilt and turn, double glazed", "Поворотно-откидное, двухкамерный стеклопакет", "Гардону хамшаванда, шишапакети дукамерагӣ"]),
      p("door-handles", "piece", 180, 90, {},
        ["Door handle set on rose, satin nickel", "Ручка дверная на розетке, матовый никель", "Дастаки дар бо розетка, никели ғубор"], ["Satin nickel", "Матовый никель", "Никели ғубор"]),
      p("door-hinges", "pair", 45, 300, {},
        ["Steel door hinges 100 mm, pair", "Петли дверные стальные 100 мм, пара", "Ошиқ-маъшуқи пӯлодии дар 100 мм, ҷуфт"], ["100 mm, pair", "100 мм, пара", "100 мм, ҷуфт"]),
      p("screws-all", "pack", 120, 400, { diameter: 3.5, length: 35, "screw-kind": "drywall-screw" },
        ["Drywall screws 3.5 × 35 mm, 1000 pcs", "Саморезы по гипсокартону 3,5 × 35 мм, 1000 шт.", "Худпечҳои гипсокартон 3,5 × 35 мм, 1000 дона"], ["3.5 × 35 mm, phosphated", "3,5 × 35 мм, фосфатированные", "3,5 × 35 мм, фосфатонидашуда"], [[20, 110]]),
      p("bolts", "piece", 4, 5000, { "metric-thread": "m10", length: 50, "property-class": "8-8", "bolt-kind": "hex-bolt" },
        ["Hex bolt M10 × 50, class 8.8, zinc", "Болт М10 × 50, класс 8.8, оцинкованный", "Болти М10 × 50, синфи 8.8, руҳандуд"], ["M10 × 50, DIN 933", "М10 × 50, DIN 933", "М10 × 50, DIN 933"], [[500, 3]]),
      p("grinding-wheels-all", "piece", 120, 80, { "grinding-wheel-kind": "bench-wheel", "disc-diameter": 200 },
        ["Bench grinder wheel 200 mm", "Круг для точила 200 мм", "Доираи чархи тезкунӣ 200 мм"], ["200 × 20 × 32 mm", "200 × 20 × 32 мм", "200 × 20 × 32 мм"]),
      p("abrasive-belts-rolls-all", "piece", 35, 250, { "abrasive-belt-kind": "sanding-belt", width: 100 },
        ["Sanding belt 100 × 610 mm", "Шлифовальная лента 100 × 610 мм", "Тасмаи суфтакунӣ 100 × 610 мм"], ["100 × 610 mm, P80", "100 × 610 мм, P80", "100 × 610 мм, P80"]),
      p("hole-saws", "piece", 95, 60, { diameter: 68, material: "bimetal" },
        ["Bimetal hole saw 68 mm", "Коронка биметаллическая 68 мм", "Коронкаи биметаллӣ 68 мм"], ["68 mm, for metal and wood", "68 мм, по металлу и дереву", "68 мм, барои металл ва чӯб"]),
      p("taps-dies", "set", 850, 15, { "tap-die-kind": "tap-die-set" },
        ["Tap and die set M3–M12, 40 pcs", "Набор метчиков и плашек М3–М12, 40 шт.", "Маҷмӯи метчик ва плашка М3–М12, 40 дона"], ["M3–M12, in a case", "М3–М12, в кейсе", "М3–М12, дар қуттӣ"]),
      p("precision-measuring-all", "piece", 380, 35, { "precision-tool-kind": "caliper", "precision-range": 150, readout: "digital" },
        ["Digital caliper 150 mm", "Штангенциркуль цифровой 150 мм", "Штангенсиркули рақамӣ 150 мм"], ["0–150 mm, 0.01 mm", "0–150 мм, 0,01 мм", "0–150 мм, 0,01 мм"]),
      p("test-instruments-all", "piece", 420, 20, { "test-instrument-kind": "ir-thermometer" },
        ["Infrared thermometer −50…550 °C", "Пирометр −50…550 °C", "Пирометр −50…550 °C"], ["−50…550 °C", "−50…550 °C", "−50…550 °C"]),
      p("welding-machines-all", "piece", 2900, 14, { current: 200, "welder-kind": "mma-welder" },
        ["Welding inverter MMA 200 A", "Сварочный инвертор MMA 200 А", "Инвертори кафшеркунии MMA 200 А"], ["200 A, 230 V", "200 А, 230 В", "200 А, 230 В"]),
      p("electrodes", "pack", 145, 120, { diameter: 3, "electrode-kind": "rutile-electrode", "package-weight": 5 },
        ["Rutile electrodes 3 mm, 5 kg", "Электроды рутиловые 3 мм, 5 кг", "Электродҳои рутилӣ 3 мм, 5 кг"], ["3 mm, 5 kg pack", "3 мм, пачка 5 кг", "3 мм, бастаи 5 кг"]),
    ],
  },
  {
    name: "Asht Industrial Supply",
    location: ["Industrial zone, Khujand", "Промзона, Худжанд", "Минтақаи саноатӣ, Хуҷанд"],
    phone: "+992 92 555 1007",
    languages: ["ru", "tj"],
    cities: ["khujand", "isfara"],
    products: [
      p("process-pumps-all", "piece", 2900, 9, { power: 750, "process-pump-kind": "centrifugal-pump" },
        ["Centrifugal pump 0.75 kW", "Центробежный насос 0,75 кВт", "Насоси марказгурез 0,75 кВт"], ["0.75 kW, 230 V", "0,75 кВт, 230 В", "0,75 кВт, 230 В"]),
      p("regulators-all", "piece", 280, 40, { "regulator-kind": "gas-regulator" },
        ["Propane cylinder regulator", "Редуктор пропановый баллонный", "Редуктори баллони пропан"], ["For propane cylinders", "Для пропановых баллонов", "Барои баллонҳои пропан"]),
      p("belts-pulleys", "piece", 60, 200, { "belt-kind": "v-belt", "belt-profile": "a" },
        ["V-belt A-1000", "Ремень клиновой A-1000", "Тасмаи понагии A-1000"], ["Profile A, 1000 mm", "Профиль A, 1000 мм", "Профили A, 1000 мм"]),
      p("metal-bar-rod", "kg", 160, 300, { material: "brass", "bar-kind": "round-bar", diameter: 20 },
        ["Brass round bar 20 mm", "Круг латунный 20 мм", "Чӯбчаи гирди биринҷӣ 20 мм"], ["Ø 20 mm, by weight", "Ø 20 мм, на вес", "Ø 20 мм, бо вазн"]),
      p("oil-seals", "piece", 25, 400, { "inside-diameter": 30, "outside-diameter": 47 },
        ["Oil seal 30 × 47 × 7 mm", "Сальник 30 × 47 × 7 мм", "Салники 30 × 47 × 7 мм"], ["30 × 47 × 7 mm, NBR", "30 × 47 × 7 мм, NBR", "30 × 47 × 7 мм, NBR"]),
      p("greases", "piece", 65, 300, { "package-weight": 0.8, "grease-kind": "lithium-grease" },
        ["Lithium grease (Litol-24), 800 g", "Смазка Литол-24, 800 г", "Молидаи Литол-24, 800 г"], ["800 g tub", "Банка 800 г", "Қуттии 800 г"]),
      p("work-gloves", "pair", 12, 3000, { "glove-kind": "nitrile-coated", "glove-size": "9" },
        ["Nitrile-coated work gloves, size 9", "Перчатки с нитриловым покрытием, размер 9", "Дастпӯшакҳо бо пӯшиши нитрилӣ, андозаи 9"], ["Size 9 (L)", "Размер 9 (L)", "Андозаи 9 (L)"], [[100, 10]]),
      p("pallet-trucks", "piece", 6900, 6, { "load-capacity": 2500, "pallet-truck-kind": "hand-pallet-truck" },
        ["Hand pallet truck 2.5 t", "Гидравлическая тележка 2,5 т", "Аробачаи гидравликӣ 2,5 т"], ["2500 kg, forks 1150 mm", "2500 кг, вилы 1150 мм", "2500 кг, чангакҳо 1150 мм"]),
      p("winches", "piece", 3400, 5, { "load-capacity": 500, "winch-kind": "electric-winch" },
        ["Electric winch 500 kg", "Электрическая лебёдка 500 кг", "Лебёдкаи барқии 500 кг"], ["500 kg, 230 V", "500 кг, 230 В", "500 кг, 230 В"]),
      p("slings", "piece", 210, 80, { "load-capacity": 2000, length: 3000, "sling-kind": "webbing-sling" },
        ["Webbing sling 2 t, 3 m", "Строп текстильный 2 т, 3 м", "Стропи бофтагӣ 2 т, 3 м"], ["2000 kg, 3 m", "2000 кг, 3 м", "2000 кг, 3 м"]),
      p("liquid-filters", "piece", 45, 200, { "liquid-filter-kind": "filter-cartridge", "micron-rating": "5-micron" },
        ["Filter cartridge 10″, 5 µm", "Картридж фильтрующий 10″, 5 мкм", "Картриҷи филтр 10″, 5 мкм"], ["10″, 5 µm", "10″, 5 мкм", "10″, 5 мкм"]),
      p("packing-tapes", "roll", 18, 1200, { "packing-tape-kind": "packing-tape", width: 48 },
        ["Packing tape 48 mm × 66 m", "Скотч упаковочный 48 мм × 66 м", "Скотчи бастабандӣ 48 мм × 66 м"], ["48 mm, clear", "48 мм, прозрачный", "48 мм, шаффоф"], [[36, 16]]),
      p("paper-notebooks", "pack", 65, 500, { "paper-kind": "copy-paper", "paper-size": "a4" },
        ["Copy paper A4, 500 sheets", "Бумага офисная А4, 500 листов", "Қоғази офисии А4, 500 варақ"], ["A4, 80 g/m²", "А4, 80 г/м²", "А4, 80 г/м²"]),
      p("storage-cabinets", "piece", 4900, 4, { "cabinet-kind": "tool-cabinet" },
        ["Metal tool cabinet with drawers", "Шкаф инструментальный металлический с ящиками", "Ҷевони металлии асбоб бо қуттиҳо"], ["1800 mm, 5 drawers", "1800 мм, 5 ящиков", "1800 мм, 5 қуттӣ"]),
      p("traffic-control", "piece", 85, 150, { "traffic-item-kind": "traffic-cone" },
        ["Traffic cone 750 mm", "Конус дорожный 750 мм", "Конуси роҳ 750 мм"], ["750 mm, reflective", "750 мм, светоотражающий", "750 мм, нурбозгардон"]),
    ],
  },
  {
    name: "Kofarnihon Industrial Supply",
    location: ["Industrial Street, Dushanbe", "ул. Промышленная, Душанбе", "кӯчаи Саноат, Душанбе"],
    phone: "+992 92 555 1008",
    languages: ["ru", "tj"],
    cities: ["dushanbe", "tursunzade"],
    products: [
      p("bearings-all", "piece", 45, 500, { "inside-diameter": 25, "outside-diameter": 52, "bearing-kind": "ball-bearing", "bearing-seal": "2rs" },
        ["Ball bearing 6205-2RS", "Подшипник 6205-2RS", "Подшипники 6205-2RS"], ["25 × 52 × 15 mm, sealed", "25 × 52 × 15 мм, закрытый", "25 × 52 × 15 мм, пӯшида"]),
      p("metal-sheet-plate", "sheet", 1250, 40, { material: "aluminium", thickness: 2 },
        ["Aluminium sheet 2 mm, 1250 × 2500", "Лист алюминиевый 2 мм, 1250 × 2500", "Варақи алюминӣ 2 мм, 1250 × 2500"], ["2 mm, 1250 × 2500 mm", "2 мм, 1250 × 2500 мм", "2 мм, 1250 × 2500 мм"]),
      p("o-rings", "set", 220, 30, { "o-ring-kind": "o-ring-kit" },
        ["O-ring kit, 382 pcs", "Набор уплотнительных колец, 382 шт.", "Маҷмӯи ҳалқаҳои зичкунанда, 382 дона"], ["NBR, 30 sizes", "NBR, 30 размеров", "NBR, 30 андоза"]),
      p("oils", "piece", 980, 40, { volume: 20, "oil-kind": "hydraulic-oil", "viscosity-grade": "vg-46" },
        ["Hydraulic oil ISO VG 46, 20 L", "Масло гидравлическое ISO VG 46, 20 л", "Равғани гидравликии ISO VG 46, 20 л"], ["ISO VG 46, 20 L", "ISO VG 46, 20 л", "ISO VG 46, 20 л"]),
      p("hard-hats", "piece", 65, 400, { "hard-hat-kind": "hard-hat", color: "white" },
        ["Safety helmet, white", "Каска строительная, белая", "Каскаи сохтмонӣ, сафед"], ["With ratchet harness", "С храповым креплением", "Бо маҳкамкунаки храповӣ"], [[50, 58]]),
      p("hand-trucks", "piece", 1250, 12, { "load-capacity": 250, "hand-truck-kind": "two-wheel-truck" },
        ["Two-wheel hand truck 250 kg", "Тележка двухколёсная 250 кг", "Аробачаи дучарха 250 кг"], ["250 kg, pneumatic wheels", "250 кг, пневмоколёса", "250 кг, чархҳои пневматикӣ"]),
      p("hoists", "piece", 2600, 6, { "load-capacity": 1000, "hoist-kind": "chain-hoist" },
        ["Manual chain hoist 1 t, 3 m", "Таль ручная цепная 1 т, 3 м", "Тали дастии занҷирӣ 1 т, 3 м"], ["1000 kg, 3 m lift", "1000 кг, подъём 3 м", "1000 кг, бардоштан 3 м"]),
      p("wire-rope", "m", 18, 2000, { diameter: 8 },
        ["Galvanised steel wire rope 8 mm", "Трос стальной оцинкованный 8 мм", "Троси пӯлодии руҳандуд 8 мм"], ["Ø 8 mm", "Ø 8 мм", "Ø 8 мм"]),
      p("hvac-filters", "piece", 160, 60, { "hvac-filter-kind": "panel-filter", "filter-class": "g4" },
        ["Panel air filter G4, 592 × 592 mm", "Фильтр панельный G4, 592 × 592 мм", "Филтри панелии G4, 592 × 592 мм"], ["G4, 592 × 592 × 48 mm", "G4, 592 × 592 × 48 мм", "G4, 592 × 592 × 48 мм"]),
      p("packaging-films", "roll", 95, 300, { "packaging-film-kind": "stretch-film", width: 500 },
        ["Stretch film 500 mm, 20 µm", "Стрейч-плёнка 500 мм, 20 мкм", "Пардаи стрейч 500 мм, 20 мкм"], ["500 mm, 2 kg roll", "500 мм, рулон 2 кг", "500 мм, рулони 2 кг"]),
      p("safety-signs", "piece", 35, 250, { "safety-sign-kind": "warning-sign" },
        ["Sign “Danger: high voltage”", "Знак «Осторожно! Электрическое напряжение»", "Аломати «Эҳтиёт! Шиддати барқ»"], ["200 × 200 mm, PVC", "200 × 200 мм, ПВХ", "200 × 200 мм, ПВХ"]),
      p("shelving-racking-all", "piece", 1650, 15, { "shelving-kind": "metal-shelving", "shelf-count": "5" },
        ["Metal shelving unit, 5 shelves", "Стеллаж металлический, 5 полок", "Рафи металлӣ, 5 раф"], ["2000 × 1000 × 500 mm", "2000 × 1000 × 500 мм", "2000 × 1000 × 500 мм"]),
      p("entrance-mats", "piece", 280, 50, { "entrance-mat-kind": "rubber-mat" },
        ["Rubber entrance mat 80 × 120 cm", "Коврик грязезащитный резиновый 80 × 120 см", "Пойандози резинии зидди лой 80 × 120 см"], ["80 × 120 cm", "80 × 120 см", "80 × 120 см"]),
    ],
  },
  {
    name: "Navruz Home & Garden",
    location: ["Mega market, Dushanbe; Khujand branch", "ТЦ Мега, Душанбе; филиал в Худжанде", "Маркази савдои Мега, Душанбе; филиали Хуҷанд"],
    phone: "+992 92 555 1009",
    languages: ["ru", "tj", "en"],
    cities: ["dushanbe", "khujand", "bokhtar"],
    products: [
      p("refrigerators", "piece", 6900, 10, { "fridge-kind": "fridge-freezer", capacity: 300, "no-frost": true },
        ["Fridge freezer No Frost, 300 L", "Холодильник двухкамерный No Frost, 300 л", "Яхдони дукамерагии No Frost, 300 л"], ["300 L, 185 cm", "300 л, 185 см", "300 л, 185 см"]),
      p("household-cleaners", "piece", 28, 600, { "cleaner-kind": "dish-detergent", volume: 1 },
        ["Dishwashing liquid, 1 L", "Средство для мытья посуды, 1 л", "Воситаи зарфшӯӣ, 1 л"], ["Lemon, 1 L", "Лимон, 1 л", "Лимӯ, 1 л"]),
      p("smart-switches-plugs-all", "piece", 190, 80, { "smart-switch-kind": "smart-plug", "smart-protocol": "wifi" },
        ["Wi-Fi smart plug 16 A", "Умная розетка Wi-Fi 16 А", "Розеткаи ҳушманди Wi-Fi 16 А"], ["16 A, energy metering", "16 А, учёт энергии", "16 А, ҳисоби барқ"]),
      p("storage-boxes-all", "piece", 85, 200, { "storage-box-kind": "plastic-box", capacity: 50 },
        ["Plastic storage box with lid, 50 L", "Контейнер пластиковый с крышкой, 50 л", "Контейнери пластикӣ бо сарпӯш, 50 л"], ["50 L, clear", "50 л, прозрачный", "50 л, шаффоф"]),
      p("living-furniture", "piece", 7900, 4, { "home-furniture-kind": "sofa", width: 2000 },
        ["Three-seater sofa bed", "Диван-кровать трёхместный", "Диван-кати сеҷоя"], ["2000 mm, grey fabric", "2000 мм, серая ткань", "2000 мм, матои хокистарӣ"]),
      p("blinds-all", "piece", 290, 60, { "blind-kind": "roller-blind", width: 1200 },
        ["Roller blind 120 × 170 cm", "Рулонная штора 120 × 170 см", "Пардаи рулонии 120 × 170 см"], ["120 × 170 cm, dim-out", "120 × 170 см, димаут", "120 × 170 см, димаут"]),
      p("artificial-trees", "piece", 850, 30, { "tree-kind": "pvc-tree", "tree-height": 1.8 },
        ["Artificial New Year tree, 1.8 m", "Искусственная ёлка, 1,8 м", "Арчаи сунъии солинавӣ, 1,8 м"], ["1.8 m, with stand", "1,8 м, с подставкой", "1,8 м, бо поя"]),
      p("digging-tools", "piece", 95, 150, { "digging-tool-kind": "shovel" },
        ["Garden spade with handle", "Лопата штыковая с черенком", "Бели боғӣ бо даста"], ["Steel blade, wooden handle", "Стальное полотно, деревянный черенок", "Тиғи пӯлодӣ, дастаи чӯбин"]),
      p("grills", "piece", 650, 20, { "grill-kind": "mangal", "fuel-type": "charcoal" },
        ["Folding steel mangal for 8 skewers", "Мангал складной стальной на 8 шампуров", "Манқали қатшавандаи пӯлодӣ барои 8 сих"], ["3 mm steel", "Сталь 3 мм", "Пӯлоди 3 мм"]),
      p("generators", "piece", 6500, 8, { power: 3000, "generator-kind": "petrol-generator", phase: "single-phase", "fuel-type": "petrol" },
        ["Petrol generator 3 kW", "Бензиновый генератор 3 кВт", "Генератори бензинии 3 кВт"], ["3000 W, 230 V, recoil start", "3000 Вт, 230 В, ручной стартер", "3000 Вт, 230 В, стартери дастӣ"]),
      p("greenhouses", "piece", 4900, 6, { "greenhouse-kind": "arch-greenhouse", length: 6000, material: "polycarbonate" },
        ["Polycarbonate arched greenhouse, 3 × 6 m", "Теплица арочная из поликарбоната, 3 × 6 м", "Гармхонаи камонии поликарбонатӣ, 3 × 6 м"], ["3 × 6 m, 4 mm polycarbonate", "3 × 6 м, поликарбонат 4 мм", "3 × 6 м, поликарбонати 4 мм"]),
      p("snow-tools-all", "piece", 120, 100, { "snow-tool-kind": "snow-shovel" },
        ["Snow shovel with aluminium edge", "Лопата для снега с алюминиевой планкой", "Бели барф бо лаби алюминӣ"], ["500 mm blade", "Ковш 500 мм", "Тиғи 500 мм"]),
    ],
  },
  {
    name: "Istaravshan Home Centre",
    location: ["Central market, Istaravshan", "Центральный рынок, Истаравшан", "Бозори марказӣ, Истаравшан"],
    phone: "+992 92 555 1010",
    languages: ["ru", "tj"],
    cities: ["khujand", "istaravshan"],
    products: [
      p("washing-machines", "piece", 5200, 8, { "washing-machine-kind": "front-loader", "drum-load": 7 },
        ["Front-loading washing machine, 7 kg", "Стиральная машина с фронтальной загрузкой, 7 кг", "Мошини ҷомашӯии пешборкунӣ, 7 кг"], ["7 kg, 1200 rpm", "7 кг, 1200 об/мин", "7 кг, 1200 гардиш/дақ"]),
      p("cleaning-tools-all", "piece", 95, 120, { "cleaning-tool-kind": "mop" },
        ["Flat mop with bucket", "Швабра с ведром", "Швабра бо сатил"], ["Microfibre pad", "Насадка из микрофибры", "Латтаи микрофибра"]),
      p("smart-sensors", "piece", 230, 50, { "smart-sensor-kind": "leak-sensor", "smart-protocol": "zigbee" },
        ["Zigbee water leak sensor", "Датчик протечки Zigbee", "Датчики обравии Zigbee"], ["Zigbee, battery", "Zigbee, от батарейки", "Zigbee, бо батарея"]),
      p("closet-systems", "piece", 320, 40, { "closet-kind": "shoe-rack" },
        ["Shoe rack, 4 tiers", "Обувница, 4 яруса", "Рафи пойафзол, 4 қабат"], ["4 tiers, metal", "4 яруса, металл", "4 қабат, металл"]),
      p("tables-chairs", "piece", 3600, 6, { "table-chair-kind": "dining-table", seats: "seats-6" },
        ["Wooden dining table for six", "Стол обеденный деревянный на 6 персон", "Мизи хӯрокхӯрии чӯбин барои 6 нафар"], ["160 × 90 cm", "160 × 90 см", "160 × 90 см"]),
      p("curtains-all", "piece", 260, 50, { "curtain-kind": "tulle", width: 3000 },
        ["Voile net curtain 300 × 270 cm", "Тюль вуаль 300 × 270 см", "Тюли вуал 300 × 270 см"], ["300 × 270 cm, white", "300 × 270 см, белый", "300 × 270 см, сафед"]),
      p("festive-lights-all", "piece", 140, 200, { "festive-light-kind": "string-lights", "cord-length": 10 },
        ["LED string lights, 10 m", "Гирлянда светодиодная, 10 м", "Гирляндаи LED, 10 м"], ["100 LEDs, warm white", "100 светодиодов, тёплый белый", "100 LED, сафеди гарм"]),
      p("seeds-bulbs", "pack", 8, 1000, { "seed-kind": "vegetable-seeds" },
        ["Tomato seeds, 0.1 g", "Семена томата, 0,1 г", "Тухмии помидор, 0,1 г"], ["Early variety", "Ранний сорт", "Навъи барвақтӣ"], [[50, 6]]),
      p("garden-furniture-all", "set", 3900, 5, { "garden-furniture-kind": "garden-set", seats: "seats-4" },
        ["Rattan garden furniture set for four", "Комплект садовой мебели из ротанга на 4 персоны", "Маҷмӯи мебели боғии ротангӣ барои 4 нафар"], ["Table and 4 chairs", "Стол и 4 кресла", "Миз ва 4 курсӣ"]),
      p("lawn-mowers", "piece", 3200, 7, { "mower-kind": "rotary-mower", "working-width": 420, "power-source": "petrol" },
        ["Petrol lawn mower, 42 cm", "Бензиновая газонокосилка, 42 см", "Майсадарави бензинӣ, 42 см"], ["420 mm cut, grass box", "Ширина 420 мм, травосборник", "Паҳнии 420 мм, ҷамъкунаки алаф"]),
      p("gazebos", "piece", 12500, 2, { "gazebo-kind": "gazebo" },
        ["Wooden garden gazebo 3 × 3 m", "Беседка деревянная 3 × 3 м", "Айвончаи чӯбини 3 × 3 м"], ["3 × 3 m, pine", "3 × 3 м, сосна", "3 × 3 м, санавбар"]),
      p("de-icers", "bag", 45, 400, { "de-icer-kind": "rock-salt", "package-weight": 25 },
        ["Rock salt for roads, 25 kg", "Соль техническая, 25 кг", "Намаки техникӣ, 25 кг"], ["25 kg bag", "Мешок 25 кг", "Халтаи 25 кг"]),
    ],
  },
];

/** The fields of a subgroup as suppliers see them: its approved values, or all of a label's when it names none. */
async function subgroupFields(prisma: PrismaClient, subgroupId: string): Promise<SubgroupField[]> {
  const rows = await prisma.subgroupLabel.findMany({ where: { subgroupId }, orderBy: [{ sortOrder: "asc" }, { labelId: "asc" }] });
  const labels = await prisma.label.findMany({
    where: { id: { in: rows.map((r) => r.labelId) } },
    include: { values: { where: { status: "approved" }, select: { key: true } } },
  });
  const byId = new Map(labels.map((l) => [l.id, l]));
  return rows.flatMap((row) => {
    const label = byId.get(row.labelId);
    if (!label) return [];
    const values = label.values.map((v) => v.key).filter((key) => !row.values.length || row.values.includes(key));
    return [{
      key: label.id,
      family: label.family,
      fieldType: label.fieldType,
      unit: label.unit,
      requirement: row.requirement,
      condition: row.conditionLabel && row.conditionValue ? { label: row.conditionLabel, value: row.conditionValue } : null,
      values,
      allowSuggestions: label.allowSuggestions,
      filter: row.filter,
      shownOnPage: row.shownOnPage,
      sortOrder: row.sortOrder,
    }];
  });
}

/**
 * Adds each demo supplier missing by name, and each of its products missing by (supplier, English
 * name). A product whose subgroup is not imported (its batch is not approved yet) is skipped and
 * counted; run it again after importing more batches to add those. Throws when a demo product's
 * specs don't fit its subgroup, so a catalog change that breaks the demo is noticed.
 */
export async function addDemoData(prisma: PrismaClient): Promise<{ suppliers: number; products: number; skipped: number }> {
  const result = { suppliers: 0, products: 0, skipped: 0 };
  const subgroups = await prisma.catalogNode.findMany({ where: { level: "subgroup", linkToId: null }, select: { id: true } });
  const imported = new Set(subgroups.map((s) => s.id));
  const fields = new Map<string, SubgroupField[]>();

  for (const demo of DEMO_SUPPLIERS) {
    let supplier = await prisma.supplier.findFirst({ where: { name: demo.name } });
    if (!supplier) {
      supplier = await prisma.supplier.create({
        data: { name: demo.name, status: "verified", location: t(demo.location), phones: [demo.phone], languages: demo.languages, cities: demo.cities },
      });
      result.suppliers++;
    }
    for (const product of demo.products) {
      if (!imported.has(product.subgroup)) {
        result.skipped++;
        continue;
      }
      const existing = await prisma.product.findFirst({
        where: { supplierId: supplier.id, name: { path: ["en"], equals: product.name[0] } },
        select: { id: true },
      });
      if (existing) continue;

      if (!fields.has(product.subgroup)) fields.set(product.subgroup, await subgroupFields(prisma, product.subgroup));
      const labels = fields.get(product.subgroup)!;
      const checked = checkSpecs(labels, product.specs);
      if (checked.problems.length) {
        throw new Error(`Demo product "${product.name[0]}" (${product.subgroup}): ${JSON.stringify(checked.problems)}`);
      }
      const incomplete = missingRequired(labels, checked.specs).length > 0;
      await prisma.product.create({
        data: {
          supplierId: supplier.id,
          subgroupId: product.subgroup,
          unitId: product.unit,
          specs: checked.specs,
          incomplete,
          active: !incomplete,
          name: t(product.name),
          attributes: t(product.attributes),
          price: product.price,
          stock: product.stock,
          ...(product.tiers && { wholesaleTiers: { create: product.tiers.map(([minQty, pricePerUnit]) => ({ minQty, pricePerUnit })) } }),
        },
      });
      result.products++;
    }
  }
  return result;
}
