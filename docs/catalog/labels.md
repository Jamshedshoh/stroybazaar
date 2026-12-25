# Label catalog (P1–P6)

Every label and its approved values. Suggestions: whether a supplier may type a value the list lacks (it waits for
the catalog team). Subgroups: how many subgroups use the label; Filter in: in how many of them buyers filter by it.

## P1 Product identity

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Product form | `product-form` | single choice | — | Powder, Liquid, Paste, Sheet, Roll, Board, Lump | no | 7 | 7 |  |
| Configuration | `configuration` | single choice | — | Single item, Tool only (no battery), Kit, Set, Replacement part, Accessory | no | 11 | 11 |  |
| Series | `series` | text | — | — | no | 5 | 0 | The maker's product line or series. |
| Model | `model` | text | — | — | no | 6 | 0 | The maker's model designation. |
| Cement type | `cement-type` | single choice | — | CEM I Portland cement, CEM II Portland-composite cement, CEM III Blast-furnace cement, CEM IV Pozzolanic cement, CEM V Composite cement | no | 1 | 1 | Cement type as GOST 31108 and EN 197-1 name it. |
| Cement grade | `cement-grade` | single choice | — | M300, M400, M500, M550, M600 | no | 1 | 1 | Strength grade as GOST 10178 names it. |
| Strength class | `strength-class` | single choice | — | 32.5N, 32.5R, 42.5N, 42.5R, 52.5N, 52.5R | no | 1 | 1 | Cement strength class as GOST 31108 and EN 197-1 name it (N normal, R rapid early strength). |
| Concrete or mortar grade | `concrete-grade` | single choice | — | M50, M75, M100 (B7.5), M150 (B12.5), M200 (B15), M250 (B20), M300 (B22.5), M350 (B25), M400 (B30) | no | 3 | 3 | Strength grade of concrete, mortar or a dry mix, with the matching concrete class where there is one. |
| Rebar class | `rebar-class` | single choice | — | A240 (A-I), A300 (A-II), A400 (A-III), A500, A500C, A600 | no | 1 | 1 | Class as GOST 34028 names it; the old GOST 5781 name in brackets. |
| Structure | `structure` | single choice | — | Solid, Hollow | no | 2 | 2 |  |
| Board type | `gypsum-board-type` | single choice | — | Standard (GKL), Moisture-resistant (GKLV), Fire-resistant (GKLO), Moisture- and fire-resistant (GKLVO) | no | 1 | 1 |  |
| Profile type | `drywall-profile-type` | single choice | — | CD (ceiling), UD (ceiling track), CW (wall stud), UW (wall track) | no | 1 | 1 |  |
| Filler coat | `filler-coat` | single choice | — | Base coat, Finishing coat, Universal | no | 1 | 1 |  |
| Plywood grade | `plywood-grade` | single choice | — | I/II, II/II, II/III, II/IV, III/III, III/IV, IV/IV | no | 1 | 1 | Face and back veneer grades as GOST 3916 names them. |
| OSB class (EN 300) | `osb-class` | single choice | — | OSB/2 (dry conditions), OSB/3 (humid conditions), OSB/4 (heavy-duty humid) | no | 1 | 1 |  |
| Fitting type | `fitting-type` | single choice | — | Elbow 90°, Elbow 45°, Tee, Cross, Coupling, Reducer, Threaded adapter, Union, Cap or plug, Crossover bend | no | 1 | 1 |  |
| Control | `mixer-control` | single choice | — | Single lever, Two handles, Thermostatic, Touch-free (sensor) | no | 1 | 1 |  |
| Stabilizer type | `stabilizer-type` | single choice | — | Relay, Electronic (thyristor), Servo (electromechanical), Inverter (double conversion) | no | 1 | 1 |  |
| Tile shape | `tile-shape` | single choice | — | Square, Rectangle, Hexagon | yes | 1 | 1 |  |
| Cable type | `cable-type` | single choice | — | VVG, VVGng, VVGng-LS, NYM, AVVG, PVS, ShVVP, KG, PuGV, SIP | yes | 1 | 1 |  |
| Power source | `power-source` | single choice | — | Corded (mains), Cordless (battery), Petrol, Pneumatic, Manual | no | 6 | 6 |  |
| Tool class | `tool-class` | single choice | — | Household, Professional | no | 4 | 4 |  |
| Chuck or shank | `chuck-type` | single choice | — | Keyless chuck, Keyed chuck, SDS-plus, SDS-max, Hex, Round (cylindrical) | no | 2 | 2 | How the bit is held: the tool's chuck, or the bit's shank. |
| Rim type | `rim-type` | single choice | — | Segmented, Turbo, Continuous rim | no | 1 | 1 |  |
| Beam colour | `beam-color` | single choice | — | Red, Green | no | 1 | 1 |  |

## P2 Material & composition

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Material | `material` | single choice | — | Steel, Stainless steel, Cast iron, Aluminium, Brass, Bronze, PP-R polypropylene, Polypropylene (PP), Polyethylene (PE), PVC, ABS plastic, Rubber, Concrete, Natural stone, Marble, Granite, Travertine, Limestone, Gypsum, Cement, Fibre cement, Ceramic, Porcelain stoneware, Glass, Solid wood, MDF, Stone (mineral) wool, Extruded polystyrene (XPS), Polyurethane, Bitumen, Fibreglass, Polymer, Acrylic, Artificial stone (composite), Zinc alloy (silumin), Paper, Wool, Nylon (polyamide), Polyester, Cork, Foam rubber, Natural bristle | yes | 28 | 26 |  |
| Steel grade | `material-grade` | single choice | — | St3, 25G2S, 35GS, AISI 201, AISI 304, AISI 430 | yes | 4 | 3 |  |
| Composition | `composition` | single choice | — | Unreinforced, Reinforced, Fibreglass-reinforced, Aluminium-reinforced | no | 2 | 1 |  |
| Mineral additives | `cement-additives` | single choice | — | None (D0), Up to 5% (D5), Up to 20% (D20) | no | 1 | 1 | Share of mineral additives as GOST 10178 marks it (D0 is none). |
| Coating | `coating` | single choice | — | Uncoated, Galvanized, Hot-dip galvanized, Polymer-coated, Powder-coated, Painted, Chrome-plated, Nickel-plated, Anodized | no | 10 | 8 |  |
| Finish | `finish` | single choice | — | Matte, Semi-matte, Satin, Semi-gloss, Glossy, Polished, Lappato (semi-polished), Textured, Brushed | no | 9 | 9 |  |
| Colour | `color` | single choice | — | White, Black, Grey, Beige, Brown, Red, Terracotta, Yellow, Orange, Green, Blue, Silver, Gold, Transparent, Natural, Multicolour | yes | 32 | 32 |  |
| Wood species | `wood-species` | single choice | — | Pine, Spruce, Larch, Birch, Oak, Beech, Ash, Poplar, Walnut | yes | 6 | 6 |  |
| Treatment | `wood-treatment` | single choice | — | Untreated, Antiseptic-treated, Fire-retardant treated, Heat-treated (thermowood) | no | 4 | 4 |  |
| Base | `paint-base` | single choice | — | Acrylic (water-based), Latex (water-based), PVA (water-based), Alkyd, Oil, Epoxy, Polyurethane, Silicone, Silicate, Nitrocellulose | no | 5 | 5 |  |

## P3 Application & usage

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Application | `application` | multiple choice | — | General construction, Concrete work, Masonry, Plastering, Floor screed, Foundation, Load-bearing structures, Floor, Wall, Ceiling, Facade, Roofing, Insulation, Waterproofing, Paving, Landscaping, Fencing | no | 16 | 8 |  |
| Where it is used | `installation-location` | single choice | — | Indoor, Outdoor, Indoor and outdoor, Underground | no | 11 | 11 |  |
| Project type | `project-type` | multiple choice | — | Residential, Commercial, Industrial, Public buildings, Infrastructure, Agricultural | no | 1 | 0 |  |
| Conditions of use | `use-environment` | multiple choice | — | General purpose, Wet and humid rooms, High foot traffic | no | 4 | 3 |  |
| Installation method | `installation-method` | multiple choice | — | Adhesive, Mechanical fastening, Click lock, Floating, Nail-down, Torch-applied, Self-adhesive | no | 6 | 3 |  |
| Suitable surfaces | `surface-compatibility` | multiple choice | — | Concrete, Plaster, Drywall, Brick, Wood, Metal, Tile, Glass, Plastic | no | 10 | 8 |  |
| Medium | `fluid-compatibility` | multiple choice | — | Cold water, Hot water, Drinking water, Heating systems, Waste water, Gas, Compressed air | no | 6 | 4 |  |
| Application method | `application-method` | multiple choice | — | Brush, Roller, Spray, Gun, Straw applicator | no | 4 | 1 |  |
| Battery platform | `battery-platform` | text | — | — | no | 5 | 0 | The maker's battery system the tool works with. |

## P4 Performance & properties

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Compressive strength | `compressive-strength` | number | MPa | — | no | 2 | 1 |  |
| Strength grade | `masonry-grade` | single choice | — | M75, M100, M125, M150, M175, M200, M250, M300 | no | 2 | 2 | Brick and block strength grade as GOST 530 names it. |
| Frost resistance grade | `frost-resistance` | single choice | — | F25, F35, F50, F75, F100, F150, F200, F300 | no | 4 | 4 | Freeze-thaw cycles the product withstands (F grade). |
| Frost resistant | `frost-resistant` | yes/no | — | — | no | 2 | 1 | Yes when the maker states the product is frost resistant. |
| Moisture resistant | `moisture-resistant` | yes/no | — | — | no | 3 | 3 |  |
| Workability (slump class) | `slump-class` | single choice | — | P1, P2, P3, P4, P5 | no | 1 | 1 | Workability class of a concrete mix as GOST 7473 names it. |
| Tile adhesive class (EN 12004) | `adhesive-class` | single choice | — | C1, C1T, C1TE, C2, C2T, C2TE, C2TE S1 | no | 1 | 1 |  |
| Grout class (EN 13888) | `grout-class` | single choice | — | CG1, CG2, CG2WA, RG (epoxy) | no | 1 | 1 |  |
| Water absorption | `water-absorption` | number | % | — | no | 2 | 0 |  |
| Density | `density` | number | kg/m³ | — | no | 4 | 2 |  |
| Thermal conductivity | `thermal-conductivity` | number | W/(m·K) | — | no | 2 | 0 |  |
| Initial setting time | `setting-time` | number | min | — | no | 2 | 0 |  |
| Slip resistance | `slip-resistance` | single choice | — | R9, R10, R11, R12, R13 | no | 1 | 1 |  |
| Abrasion resistance (PEI) | `pei-class` | single choice | — | PEI I, PEI II, PEI III, PEI IV, PEI V | no | 1 | 1 |  |
| Wear class (AC) | `wear-class` | single choice | — | AC3, AC4, AC5, AC6 | no | 1 | 1 |  |
| Use class | `use-class` | single choice | — | Class 21, Class 22, Class 23, Class 31, Class 32, Class 33, Class 34 | no | 3 | 3 | Use class of laminate or resilient flooring (EN 13329, ISO 10874): 2x homes, 3x commercial. |
| Wet scrub resistance (EN 13300) | `wet-scrub-class` | single choice | — | Class 1, Class 2, Class 3, Class 4, Class 5 | no | 1 | 1 | Class 1 is the most washable. |
| Formaldehyde emission class | `emission-class` | single choice | — | E0.5, E1, E2 | no | 2 | 2 |  |
| Suits underfloor heating | `underfloor-heating` | yes/no | — | — | no | 3 | 3 |  |
| Coverage | `coverage` | number | m²/L | — | no | 3 | 0 | Area one litre covers in one coat. |
| Drying time | `drying-time` | number | h | — | no | 6 | 0 | Until dry to the touch at 20 °C. |
| Recoat time | `recoat-time` | number | h | — | no | 1 | 0 |  |
| Tintable | `tintable` | yes/no | — | — | no | 1 | 1 |  |
| Lowest application temperature | `min-application-temperature` | number | °C | — | no | 5 | 2 |  |
| Highest operating temperature | `max-temperature` | number | °C | — | no | 8 | 4 |  |
| Ingress protection (IP) | `ip-rating` | single choice | — | IP20, IP44, IP54, IP55, IP65, IP66, IP67, IP68 | no | 3 | 3 |  |
| Breaking capacity | `breaking-capacity` | single choice | — | 4.5 kA, 6 kA, 10 kA | no | 1 | 1 |  |
| Impact energy | `impact-energy` | number | J | — | no | 1 | 1 |  |
| Maximum torque | `torque` | number | N·m | — | no | 1 | 1 |  |
| No-load speed | `speed` | number | rpm | — | no | 3 | 0 |  |
| Maximum head | `head` | number | m | — | no | 1 | 1 |  |
| Accuracy (±) | `accuracy` | number | mm | — | no | 1 | 0 | The error at 10 m for a laser, or across the whole range for a distance meter. |
| Grit | `grit` | single choice | — | P40, P60, P80, P100, P120, P180, P240 | no | 2 | 2 |  |

## P5 Technical classification & specifications

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Length | `length` | number | mm | — | no | 34 | 20 |  |
| Width | `width` | number | mm | — | no | 34 | 19 |  |
| Height | `height` | number | mm | — | no | 13 | 8 |  |
| Thickness | `thickness` | number | mm | — | no | 23 | 21 |  |
| Diameter | `diameter` | number | mm | — | no | 7 | 7 |  |
| Outside diameter | `outside-diameter` | number | mm | — | no | 7 | 7 |  |
| Nominal diameter (DN) | `nominal-diameter` | number | mm | — | no | 2 | 2 |  |
| Wall thickness | `wall-thickness` | number | mm | — | no | 3 | 2 |  |
| Piece length | `piece-length` | number | m | — | no | 11 | 9 | Length of one bar, pipe, board or profile. |
| Length in roll or coil | `roll-length` | number | m | — | no | 11 | 3 |  |
| Mesh size | `mesh-size` | number | mm | — | no | 1 | 1 | Side of one square opening. |
| Wear layer | `wear-layer` | number | mm | — | no | 1 | 1 |  |
| Bevelled edges | `bevelled-edge` | yes/no | — | — | no | 1 | 1 |  |
| Fraction | `fraction` | single choice | — | 0–2 mm, 0–5 mm, 5–10 mm, 5–20 mm, 10–20 mm, 20–40 mm, 40–70 mm | no | 1 | 1 |  |
| Thread size | `thread-size` | single choice | — | G 1/4", G 3/8", G 1/2", G 3/4", G 1", G 1 1/4", G 1 1/2", G 2" | no | 5 | 5 | Pipe thread size (G series, ISO 228). |
| Connection | `connection-type` | single choice | — | Threaded, Socket fusion (welded), Press fit, Compression, Push fit, Socket with seal, Flanged | no | 2 | 2 |  |
| Nominal pressure (PN) | `pressure-rating` | number | bar | — | no | 4 | 3 |  |
| Maximum flow | `flow-rate` | number | L/min | — | no | 4 | 3 |  |
| Voltage | `voltage` | number | V | — | no | 9 | 5 |  |
| Rated current | `current` | number | A | — | no | 5 | 1 |  |
| Power | `power` | number | W | — | no | 9 | 8 |  |
| Phases | `phase` | single choice | — | Single-phase, Three-phase | no | 4 | 4 |  |
| Conductor cross-section | `cross-section` | number | mm² | — | no | 3 | 2 |  |
| Number of cores | `conductors` | single choice | — | 1, 2, 3, 4, 5 | no | 1 | 1 |  |
| Conductor material | `conductor-material` | single choice | — | Copper, Aluminium, Copper-clad aluminium (CCA) | no | 2 | 2 |  |
| Conductor | `conductor-type` | single choice | — | Solid, Stranded (flexible) | no | 1 | 1 |  |
| Insulation | `insulation-type` | single choice | — | PVC, Cross-linked polyethylene (XLPE), Rubber, Silicone | no | 1 | 1 |  |
| Poles | `poles` | single choice | — | 1P, 1P+N, 2P, 3P, 3P+N, 4P | no | 1 | 1 |  |
| Tripping curve | `trip-curve` | single choice | — | B, C, D | no | 1 | 1 |  |
| Rated residual current | `residual-current` | single choice | — | 10 mA, 30 mA, 100 mA, 300 mA | no | 1 | 1 |  |
| RCD type | `rcd-type` | single choice | — | AC, A, B | no | 1 | 1 |  |
| Number of gangs | `gangs` | single choice | — | 1, 2, 3, 4, 5, 6 | no | 2 | 2 |  |
| Earth contact | `grounding` | yes/no | — | — | no | 2 | 2 |  |
| Mounting | `mounting-type` | single choice | — | Flush (concealed), Surface, DIN rail, Wall-mounted, Floor-standing | no | 9 | 8 |  |
| Outlet | `toilet-outlet` | single choice | — | Horizontal, Oblique, Vertical | no | 1 | 1 |  |
| Number of bowls | `bowls` | single choice | — | 1, 1.5, 2 | no | 1 | 1 |  |
| Cable category | `cable-category` | single choice | — | Cat 5e, Cat 6, Cat 6A | no | 1 | 1 |  |
| DIN modules | `din-modules` | single choice | — | 4, 6, 8, 12, 18, 24, 36, 48 | no | 1 | 1 |  |
| Cord length | `cord-length` | number | m | — | no | 1 | 1 |  |
| Disc or blade diameter | `disc-diameter` | number | mm | — | no | 4 | 4 |  |
| Maximum cutting depth | `cutting-depth` | number | mm | — | no | 1 | 1 |  |
| Measuring range | `measuring-range` | number | m | — | no | 1 | 1 |  |
| Wrench size | `jaw-size` | number | mm | — | no | 1 | 1 |  |
| Maximum load | `load-capacity` | number | kg | — | no | 1 | 1 |  |
| Number of steps | `steps` | single choice | — | 3, 4, 5, 6, 7, 8, 10, 12 | no | 1 | 1 |  |
| Battery capacity | `battery-capacity` | number | Ah | — | no | 6 | 1 |  |
| Weight | `unit-weight` | number | kg | — | no | 10 | 2 | Weight of one item. |
| Package weight | `package-weight` | number | kg | — | no | 12 | 8 |  |
| Volume | `volume` | number | L | — | no | 9 | 7 | Volume of the contents. |
| Capacity | `capacity` | number | L | — | no | 6 | 5 | How much a tank or container holds. |
| Area per package | `coverage-per-package` | number | m² | — | no | 10 | 2 |  |
| Moisture content | `moisture-content` | number | % | — | no | 3 | 3 |  |
| Packaging | `packaging-type` | single choice | — | Bag, Big bag, Bulk, Pallet, Bundle, Coil, Bucket, Can, Cartridge | no | 12 | 3 |  |
| Lumber grade | `lumber-grade` | single choice | — | Select, Grade 1, Grade 2, Grade 3, Grade 4 | no | 3 | 2 | Grade as GOST 8486 names it. |

## P6 Standards & certification

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Standard | `standard` | multiple choice | — | GOST 31108 (common cements), GOST 10178 (Portland cement), EN 197-1 (cement), GOST 26633 (concrete), GOST 7473 (ready-mixed concrete), GOST 34028 (rebar), GOST 5781 (rebar), GOST 530 (ceramic bricks and blocks), GOST 379 (sand-lime bricks and blocks), GOST 31360 (autoclaved aerated concrete blocks), GOST 32614 (gypsum boards), GOST 9573 (mineral wool boards), GOST 15588 (polystyrene boards), GOST 965 (white Portland cement), GOST 22266 (sulfate-resisting cement), GOST 125 (gypsum binders), GOST 9179 (building lime), GOST 28013 (mortars), GOST 24211 (concrete admixtures), GOST 17608 (concrete paving slabs), GOST 6665 (kerb stones), GOST 13579 (foundation blocks), GOST 9561 (hollow-core floor slabs), GOST 8020 (concrete well rings), GOST 390 (fireclay refractories), GOST 6133 (concrete wall blocks), GOST 6428 (gypsum partition blocks), GOST 31938 (composite rebar), GOST 3282 (low-carbon steel wire), GOST 30136 (wire rod), GOST 23279 (welded reinforcing mesh), GOST 5336 (woven steel mesh), GOST 8509 (steel angles), GOST 8240 (steel channels), GOST 8239 (steel I-beams), GOST 30245 (steel hollow sections), GOST 19903 (hot-rolled steel sheet), GOST 31377 (gypsum plasters), GOST 31357 (cement-based dry mixes), GOST 31358 (floor dry mixes), EN 12004 (tile adhesives), EN 13888 (tile grouts), EN 13162 (mineral wool), EN 13163 (expanded polystyrene), EN 13164 (extruded polystyrene), GOST 24045 (profiled steel sheet), GOST 30340 (corrugated fibre-cement sheets), GOST 32806 (bitumen shingles), GOST 30547 (roll roofing and waterproofing), GOST 30693 (roofing and waterproofing mastics), GOST 8736 (building sand), GOST 8267 (crushed stone and gravel), GOST 23735 (sand and gravel mixes), GOST 32496 (porous aggregates), ISO 13006 (ceramic tiles), EN 14411 (ceramic tiles), EN 13329 (laminate flooring), GOST 28196 (water-dispersion paints), GOST 6465 (PF-115 enamels), GOST 8486 (softwood lumber), GOST 3916 (plywood), EN 300 (OSB), GOST 25129 (GF-021 primer), GOST 10632 (chipboard), GOST 32274 (MDF), GOST 4598 (hardboard), GOST 26816 (cement-bonded particle board), GOST 32415 (plastic pressure pipes), ISO 15874 (polypropylene hot and cold water pipes), GOST 18599 (polyethylene pressure pipes), GOST 3262 (steel water and gas pipes), GOST 31996 (power cables), IEC 60227 (PVC-insulated cables), IEC 60898-1 (circuit breakers), IEC 61008-1 (RCDs), IEC 61009-1 (RCBOs), IEC 61643-11 (surge protective devices), IEC 60884-1 (plugs and sockets), IEC 60669-1 (switches), IEC 62841 (power tool safety) | yes | 31 | 0 | The standards the maker states the product complies with. Not a certification. |
| Flammability group | `flammability` | single choice | — | Non-combustible (NG), G1 (low combustibility), G2 (moderately combustible), G3 (normally combustible), G4 (highly combustible) | no | 4 | 3 | Combustibility group as GOST 30244 names it. |
